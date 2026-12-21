/**
 * One-off: bring lessons and trainer applications saved before the pipeline onto the new fields.
 *
 *   npm run migrate:pipeline            # dry run: prints what would change, writes nothing
 *   npm run migrate:pipeline -- --apply # writes
 *
 * The app already reads old lessons correctly (pending -> submitted, approved -> published,
 * rejected -> needs_edit, no submissionPath -> platform), so this is tidy-up, not a fix.
 * Per lesson it sets, only where missing or old:
 *   status          pending/approved/rejected -> submitted/published/needs_edit
 *   submissionPath  platform
 *   storage         youtube_unlisted for YouTube lessons, bunny for uploads
 *   youtubeVideoId  parsed from youtubeUrl when it parses
 * Trainer applications: pending -> new, approved -> accepted.
 * Every status it changes gets an audit entry (actor "system", reason "migration").
 * Safe to run twice: a second run finds nothing to change.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

import mongoose from 'mongoose';
import { parseYoutubeVideoId } from '../src/lib/videoLinks';

const LEGACY: Record<string, string> = { pending: 'submitted', approved: 'published', rejected: 'needs_edit' };

async function main() {
    const apply = process.argv.includes('--apply');
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is not set (.env.local or the environment).');

    await mongoose.connect(uri);
    const db = mongoose.connection.db!;
    const courses = db.collection('courses');
    const audit = db.collection('audit_logs');

    let lessonsChanged = 0;
    let statusChanges = 0;
    const cursor = courses.find({ 'modules.videos.0': { $exists: true } }, { projection: { title: 1, modules: 1 } });

    for await (const course of cursor) {
        for (const mod of course.modules ?? []) {
            for (const v of mod.videos ?? []) {
                if (!v._id) continue;
                const set: Record<string, unknown> = {};
                const newStatus = LEGACY[v.status];
                if (newStatus) set['modules.$[].videos.$[v].status'] = newStatus;
                if (!v.submissionPath) set['modules.$[].videos.$[v].submissionPath'] = 'platform';
                const isYoutube = v.videoType === 'youtube';
                if (!v.storage) set['modules.$[].videos.$[v].storage'] = isYoutube ? 'youtube_unlisted' : 'bunny';
                if (isYoutube && !v.youtubeVideoId) {
                    const id = parseYoutubeVideoId(v.youtubeUrl || v.url || '');
                    if (id) set['modules.$[].videos.$[v].youtubeVideoId'] = id;
                }
                if (Object.keys(set).length === 0) continue;

                lessonsChanged++;
                const fields = Object.keys(set).map((k) => k.split('.').pop()).join(', ');
                console.log(`${apply ? 'update' : 'would update'}: "${course.title}" / "${v.title}" -> ${fields}${newStatus ? ` (${v.status} -> ${newStatus})` : ''}`);
                if (!apply) continue;

                // Only touch the lesson if it still holds the value we read.
                const res = await courses.updateOne(
                    { _id: course._id },
                    { $set: set },
                    { arrayFilters: [{ 'v._id': v._id, 'v.status': v.status ?? null }] }
                );
                if (newStatus && res.modifiedCount === 1) {
                    statusChanges++;
                    await audit.insertOne({
                        entityType: 'lesson',
                        entityId: String(v._id),
                        courseId: String(course._id),
                        action: 'transition',
                        actorId: 'system',
                        actorRole: 'system',
                        from: v.status,
                        to: newStatus,
                        reason: 'migration',
                        at: new Date(),
                    });
                }
            }
        }
    }

    // Trainer applications
    const profiles = db.collection('trainerprofiles');
    let appsChanged = 0;
    for (const [oldValue, newValue] of [['pending', 'new'], ['approved', 'accepted']] as const) {
        const rows = await profiles.find({ status: oldValue }, { projection: { _id: 1 } }).toArray();
        for (const row of rows) {
            appsChanged++;
            if (!apply) continue;
            const res = await profiles.updateOne({ _id: row._id, status: oldValue }, { $set: { status: newValue } });
            if (res.modifiedCount === 1) {
                await audit.insertOne({
                    entityType: 'application',
                    entityId: String(row._id),
                    action: 'transition',
                    actorId: 'system',
                    actorRole: 'system',
                    from: oldValue,
                    to: newValue,
                    reason: 'migration',
                    at: new Date(),
                });
            }
        }
        if (rows.length) console.log(`${apply ? 'update' : 'would update'}: ${rows.length} applications ${oldValue} -> ${newValue}`);
    }

    console.log(
        apply
            ? `Done. ${lessonsChanged} lessons and ${appsChanged} applications updated (${statusChanges} lesson status changes recorded in the audit trail).`
            : `Dry run. ${lessonsChanged} lessons and ${appsChanged} applications would change. Run again with --apply to write.`
    );
    await mongoose.disconnect();
}

main().catch(async (err) => {
    console.error('✖', err instanceof Error ? err.message : err);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
});
