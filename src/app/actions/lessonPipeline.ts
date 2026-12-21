'use server';

/**
 * Lesson review pipeline: the server actions behind the trainer's course page, the lesson
 * review queue and the YouTube video queue. Every move:
 *   1. checks who may make it (the course's trainer, or an admin permission),
 *   2. checks the move against LESSON_TRANSITIONS,
 *   3. changes the lesson with one conditional update keyed on the from-state, so two clicks
 *      or two admins can't apply the same move twice,
 *   4. writes one append-only audit entry (in the same transaction where Mongo allows it).
 * Nothing here touches enrollment, payments or the paid-course flow.
 */

import { Types, type ClientSession } from 'mongoose';
import { clerkClient } from '@clerk/nextjs/server';
import { assertPermission, assertRole, type Viewer } from '@/lib/viewer';
import { TRAINER_ROLES } from '@/lib/roles';
import { hasPermission } from '@/lib/permissions';
import { connectDB } from '@/lib/db';
import Course, { VideoType } from '@/models/Course';
import {
    findLessonTransition,
    readLessonStatus,
    readSubmissionPath,
    storedLessonValues,
    type LessonStatus,
    type SubmissionPath,
} from '@/lib/lessonStatus';
import { parseDriveFileId, driveFileUrl, parseYoutubeVideoId, youtubeWatchUrl, normalizeHttpsUrl } from '@/lib/videoLinks';
import { recordTransition, withOptionalTransaction } from '@/lib/audit';
import {
    sendEmail,
    getLessonNeedsEditEmailTemplate,
    getYoutubeLinkReadyEmailTemplate,
} from '@/lib/mail';

type Result<T = Record<string, unknown>> =
    | { success: true; data: T }
    | { success: false; error: { message: string; code: string } };

const REASON_MIN = 3;
const REASON_MAX = 1000;
const UPLOAD_ACCOUNTS = ['channel_owner', 'channel_manager'] as const;
type UploadAccount = (typeof UPLOAD_ACCOUNTS)[number];

function siteUrl(path: string): string {
    const base = (process.env.NEXTAUTH_URL || 'https://inno-access1.vercel.app').replace(/\/+$/, '');
    return `${base}${path}`;
}

function fail(err: unknown, code: string): { success: false; error: { message: string; code: string } } {
    const message = err instanceof Error ? err.message : 'Something went wrong';
    console.error(`❌ lessonPipeline ${code}:`, err);
    return { success: false, error: { message, code } };
}

function cleanReason(raw: unknown): string {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text.length < REASON_MIN) throw new Error('A reason is required');
    if (text.length > REASON_MAX) throw new Error(`The reason cannot be longer than ${REASON_MAX} characters`);
    return text;
}

function objectId(raw: string, what: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(raw)) throw new Error(`Invalid ${what}`);
    return new Types.ObjectId(raw);
}

type LessonSnapshot = {
    courseId: string;
    courseTitle: string;
    isFree: boolean;
    trainerId: string;
    lesson: Record<string, any> & { _id: Types.ObjectId };
    status: LessonStatus;
    path: SubmissionPath;
};

/** Reads one lesson (embedded in its course's modules) by its _id. */
async function loadLesson(courseId: string, videoId: string): Promise<LessonSnapshot> {
    const cid = objectId(courseId, 'course id');
    const vid = objectId(videoId, 'lesson id');
    const course = (await Course.findOne({ _id: cid, 'modules.videos._id': vid })
        .select('title isFree trainerId modules.videos')
        .lean()) as any;
    if (!course) throw new Error('Lesson not found');
    const lesson = (course.modules || [])
        .flatMap((m: any) => m.videos || [])
        .find((v: any) => String(v._id) === String(vid));
    if (!lesson) throw new Error('Lesson not found');
    return {
        courseId: String(course._id),
        courseTitle: course.title,
        isFree: !!course.isFree,
        trainerId: String(course.trainerId),
        lesson,
        status: readLessonStatus(lesson.status),
        path: readSubmissionPath(lesson.submissionPath),
    };
}

/** The course's own trainer (or a full admin acting on their behalf). */
async function assertLessonOwner(snap: LessonSnapshot): Promise<Viewer> {
    const viewer = await assertRole(TRAINER_ROLES, 'Only trainers can change lessons');
    const isOwner = snap.trainerId === viewer.userId;
    if (!isOwner && viewer.role !== 'admin') throw new Error('You can only change lessons in your own courses');
    return viewer;
}

/**
 * Moves one lesson from `from` to `to` with a single conditional update, then audits it.
 * Returns false when the lesson was no longer in `from` (someone else moved it first).
 */
async function moveLesson(
    snap: LessonSnapshot,
    from: LessonStatus,
    to: LessonStatus,
    actor: Viewer | 'system',
    extra: { set?: Record<string, unknown>; unset?: string[]; reason?: string; uploadAccount?: string; meta?: Record<string, unknown> },
    session?: ClientSession
): Promise<boolean> {
    const vid = snap.lesson._id;
    const fromValues = storedLessonValues(from);
    const set: Record<string, unknown> = {
        'modules.$[].videos.$[v].status': to,
        'modules.$[].videos.$[v].statusChangedAt': new Date(),
        'modules.$[].videos.$[v].statusChangedBy': actor === 'system' ? 'system' : actor.userId,
    };
    for (const [k, v] of Object.entries(extra.set ?? {})) set[`modules.$[].videos.$[v].${k}`] = v;
    const update: Record<string, unknown> = { $set: set };
    if (extra.unset?.length) {
        update.$unset = Object.fromEntries(extra.unset.map((k) => [`modules.$[].videos.$[v].${k}`, '']));
    }
    const res = await Course.updateOne(
        { _id: new Types.ObjectId(snap.courseId), 'modules.videos': { $elemMatch: { _id: vid, status: { $in: fromValues } } } },
        update,
        { arrayFilters: [{ 'v._id': vid, 'v.status': { $in: fromValues } }], session }
    );
    if (res.modifiedCount !== 1) return false;
    await recordTransition(
        {
            entityType: 'lesson',
            entityId: String(vid),
            courseId: snap.courseId,
            actor,
            from,
            to,
            reason: extra.reason,
            uploadAccount: extra.uploadAccount,
            meta: { path: snap.path, ...(extra.meta ?? {}) },
        },
        session
    );
    return true;
}

/** Checks the move against the transition table for this lesson's path and actor kind. */
function assertMove(snap: LessonSnapshot, to: LessonStatus, by: 'trainer' | 'admin', allowedFrom?: LessonStatus[]) {
    if (allowedFrom && !allowedFrom.includes(snap.status)) {
        throw new Error(`This lesson is ${snap.status.replace(/_/g, ' ')}, so this step isn't available`);
    }
    const t = findLessonTransition(snap.path, snap.status, to, by);
    if (!t) {
        throw new Error(`A lesson can't go from ${snap.status.replace(/_/g, ' ')} to ${to.replace(/_/g, ' ')}`);
    }
    return t;
}

/** Same lesson, same target, already done: answer success instead of an error. */
async function afterLostRace(courseId: string, videoId: string, to: LessonStatus): Promise<Result> {
    const now = await loadLesson(courseId, videoId);
    if (now.status === to) return { success: true, data: { status: to, alreadyDone: true, message: 'Someone already did this.' } };
    return { success: false, error: { message: `The lesson changed meanwhile (now ${now.status.replace(/_/g, ' ')}). Reload and try again.`, code: 'CONFLICT' } };
}

/** The trainer's name and email from Clerk; null when the account no longer exists. */
async function trainerContact(trainerId: string): Promise<{ name: string; email: string } | null> {
    if (!trainerId.startsWith('user_')) return null;
    try {
        const client = await clerkClient();
        const u = await client.users.getUser(trainerId);
        const email = u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress ?? u.emailAddresses[0]?.emailAddress;
        if (!email) return null;
        return { name: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'there', email };
    } catch {
        return null;
    }
}

async function notifyTrainer(trainerId: string, title: string, message: string, link: string) {
    try {
        const { createNotification } = await import('@/lib/notifications');
        const { NotificationType } = await import('@/models/Notification');
        await createNotification({ userId: trainerId, type: NotificationType.COURSE_UPDATE, title, message, link });
    } catch (err) {
        console.error('❌ Lesson notification failed:', err);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Trainer actions
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Path B: the trainer asks Inno Access to publish the lesson on YouTube. Same lesson fields as
 * path A plus a required Google Drive link to the raw video. Goes to the admin video queue.
 */
export async function submitYoutubeRequest(data: {
    courseId: string;
    moduleIndex: number;
    title: string;
    transcript: string;
    order: number;
    isFreePreview?: boolean;
    driveLink: string;
}): Promise<Result<{ videoId: string; status: LessonStatus }>> {
    try {
        const viewer = await assertRole(TRAINER_ROLES, 'Only trainers can add lessons');
        await connectDB();
        const cid = objectId(data.courseId, 'course id');
        const course = (await Course.findById(cid).select('trainerId isFree modules.title').lean()) as any;
        if (!course) throw new Error('Course not found');
        if (String(course.trainerId) !== viewer.userId && viewer.role !== 'admin') {
            throw new Error('You can only add lessons to your own courses');
        }
        if (!course.isFree) throw new Error('Publishing on YouTube is only for free courses');
        if (!Number.isInteger(data.moduleIndex) || !course.modules?.[data.moduleIndex]) throw new Error('Module not found');
        const title = (data.title ?? '').trim();
        const transcript = (data.transcript ?? '').trim();
        if (!title) throw new Error('Lesson title is required');
        if (!transcript) throw new Error('Transcript is required for accessibility');
        const fileId = parseDriveFileId(data.driveLink);
        if (!fileId) throw new Error('Enter a Google Drive link to the video file (drive.google.com/file/d/...)');

        const videoId = new Types.ObjectId();
        const lesson = {
            _id: videoId,
            title,
            videoType: VideoType.YOUTUBE,
            bunnyVideoId: '',
            transcript,
            duration: 0,
            order: Number(data.order) || 0,
            status: 'submitted' as LessonStatus,
            uploadedBy: viewer.userId,
            uploadedAt: new Date(),
            isFreePreview: !!data.isFreePreview,
            submissionPath: 'youtube' as const,
            driveLink: driveFileUrl(fileId),
            storage: 'youtube_unlisted' as const,
            statusChangedAt: new Date(),
            statusChangedBy: viewer.userId,
        };

        await withOptionalTransaction(async (session) => {
            const res = await Course.updateOne(
                { _id: cid, trainerId: course.trainerId },
                { $push: { [`modules.${data.moduleIndex}.videos`]: lesson } },
                { session }
            );
            if (res.modifiedCount !== 1) throw new Error('Could not add the lesson. Reload and try again.');
            await recordTransition(
                { entityType: 'lesson', entityId: String(videoId), courseId: String(cid), actor: viewer, from: null, to: 'submitted', meta: { path: 'youtube' } },
                session
            );
        });
        return { success: true, data: { videoId: String(videoId), status: 'submitted' } };
    } catch (err) {
        return fail(err, 'SUBMIT_YOUTUBE_REQUEST');
    }
}

/**
 * Path B: send a new Drive link. From needs_edit (the reviewer asked for changes) or from
 * published (the trainer is replacing the video: the lesson is hidden until it's live again).
 */
export async function resubmitDriveLink(data: { courseId: string; videoId: string; driveLink: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertLessonOwner(snap);
        if (snap.path !== 'youtube') throw new Error('This lesson is not published through Inno Access YouTube');
        const from = snap.status;
        assertMove(snap, 'submitted', 'trainer', ['needs_edit', 'published']);
        const fileId = parseDriveFileId(data.driveLink);
        if (!fileId) throw new Error('Enter a Google Drive link to the video file (drive.google.com/file/d/...)');
        const moved = await withOptionalTransaction((session) =>
            moveLesson(
                snap,
                from,
                'submitted',
                viewer,
                {
                    set: { driveLink: driveFileUrl(fileId) },
                    // The old YouTube video no longer matches; the admin records the new one.
                    unset: ['youtubeVideoId', 'youtubeUrl', 'editedVideoUrl', 'uploadedByAccount', 'rejectionReason'],
                    meta: from === 'published' ? { replacedAfterPublish: true } : undefined,
                },
                session
            )
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'submitted');
        return { success: true, data: { status: 'submitted' } };
    } catch (err) {
        return fail(err, 'RESUBMIT_DRIVE_LINK');
    }
}

/**
 * Path B: the trainer pastes the YouTube link the admin sent. It must be the same video the
 * admin recorded, so the lesson can't be pointed at some other video by mistake.
 */
export async function pasteYoutubeLink(data: { courseId: string; videoId: string; youtubeUrl: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertLessonOwner(snap);
        if (snap.path !== 'youtube') throw new Error('This lesson is not published through Inno Access YouTube');
        assertMove(snap, 'published', 'trainer', ['awaiting_trainer_link']);
        const pasted = parseYoutubeVideoId(data.youtubeUrl);
        if (!pasted) throw new Error('That is not a YouTube video link');
        if (!snap.lesson.youtubeVideoId || pasted !== snap.lesson.youtubeVideoId) {
            throw new Error('This is not the link we sent you. Paste the link from the email, or ask us to send it again.');
        }
        const moved = await withOptionalTransaction((session) =>
            moveLesson(
                snap,
                'awaiting_trainer_link',
                'published',
                viewer,
                { set: { youtubeUrl: youtubeWatchUrl(pasted), videoType: VideoType.YOUTUBE, publishedAt: new Date() } },
                session
            )
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'published');
        return { success: true, data: { status: 'published' } };
    } catch (err) {
        return fail(err, 'PASTE_YOUTUBE_LINK');
    }
}

/**
 * Path A: replace the video of a lesson that needs changes, or of a published lesson. The
 * lesson goes back to review and is hidden from students until it is published again.
 */
export async function resubmitPlatformVideo(data: {
    courseId: string;
    videoId: string;
    bunnyVideoId?: string;
    youtubeUrl?: string;
}): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertLessonOwner(snap);
        if (snap.path !== 'platform') throw new Error('Use the Drive link step for lessons published on YouTube');
        const from = snap.status;
        assertMove(snap, 'submitted', 'trainer', ['needs_edit', 'published']);
        const set: Record<string, unknown> = {};
        const unset = ['rejectionReason'];
        if (data.youtubeUrl) {
            const id = parseYoutubeVideoId(data.youtubeUrl);
            if (!id) throw new Error('That is not a YouTube video link');
            Object.assign(set, { videoType: VideoType.YOUTUBE, youtubeVideoId: id, youtubeUrl: youtubeWatchUrl(id), storage: 'youtube_unlisted', bunnyVideoId: '' });
        } else if (data.bunnyVideoId && /^[A-Za-z0-9-]{8,64}$/.test(data.bunnyVideoId)) {
            const cdnHostname = process.env.BUNNY_CDN_HOSTNAME;
            Object.assign(set, {
                videoType: VideoType.UPLOAD,
                bunnyVideoId: data.bunnyVideoId,
                url: cdnHostname ? `https://${cdnHostname}/${data.bunnyVideoId}/playlist.m3u8` : undefined,
                storage: 'bunny',
            });
            unset.push('youtubeVideoId', 'youtubeUrl');
        } else {
            throw new Error('Upload a new video or paste a YouTube link');
        }
        const moved = await withOptionalTransaction((session) =>
            moveLesson(snap, from, 'submitted', viewer, { set, unset, meta: from === 'published' ? { replacedAfterPublish: true } : undefined }, session)
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'submitted');
        return { success: true, data: { status: 'submitted' } };
    } catch (err) {
        return fail(err, 'RESUBMIT_PLATFORM_VIDEO');
    }
}

/**
 * Edits a lesson's text (title, transcript, free preview). The status does not change, so a
 * published lesson stays published; the edit is still recorded in the approval trail.
 */
export async function editLessonDetails(data: {
    courseId: string;
    videoId: string;
    title?: string;
    transcript?: string;
    isFreePreview?: boolean;
}): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertLessonOwner(snap);
        const set: Record<string, unknown> = {};
        const changed: string[] = [];
        if (typeof data.title === 'string') {
            const t = data.title.trim();
            if (!t) throw new Error('Lesson title is required');
            if (t !== snap.lesson.title) { set['modules.$[].videos.$[v].title'] = t; changed.push('title'); }
        }
        if (typeof data.transcript === 'string') {
            const t = data.transcript.trim();
            if (!t) throw new Error('Transcript is required for accessibility');
            if (t !== snap.lesson.transcript) { set['modules.$[].videos.$[v].transcript'] = t; changed.push('transcript'); }
        }
        if (typeof data.isFreePreview === 'boolean' && data.isFreePreview !== !!snap.lesson.isFreePreview) {
            set['modules.$[].videos.$[v].isFreePreview'] = data.isFreePreview;
            changed.push('isFreePreview');
        }
        if (!changed.length) return { success: true, data: { status: snap.status, unchanged: true } };
        const vid = snap.lesson._id;
        await withOptionalTransaction(async (session) => {
            await Course.updateOne({ _id: new Types.ObjectId(snap.courseId) }, { $set: set }, { arrayFilters: [{ 'v._id': vid }], session });
            await recordTransition(
                {
                    entityType: 'lesson',
                    entityId: String(vid),
                    courseId: snap.courseId,
                    action: 'edited',
                    actor: viewer,
                    from: snap.status,
                    to: snap.status,
                    meta: { fields: changed, path: snap.path },
                },
                session
            );
        });
        return { success: true, data: { status: snap.status } };
    } catch (err) {
        return fail(err, 'EDIT_LESSON');
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Admin actions
// ─────────────────────────────────────────────────────────────────────────────

/** Paid-course lessons stay with full admins, like paid-course approval. */
function assertCourseScope(viewer: Viewer, snap: LessonSnapshot) {
    if (!snap.isFree && !hasPermission(viewer.permissions, 'courses.review_paid')) {
        throw new Error('Only a full admin can review lessons of paid courses');
    }
}

/** Submitted → in review, on either path. */
export async function startLessonReview(data: { courseId: string; videoId: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertPermission(
            snap.path === 'youtube' ? 'lessons.youtube_upload' : 'lessons.review',
            'Your admin role cannot review lessons'
        );
        assertCourseScope(viewer, snap);
        if (snap.status === 'in_review') return { success: true, data: { status: 'in_review', alreadyDone: true, message: 'Already in review.' } };
        assertMove(snap, 'in_review', 'admin');
        const moved = await withOptionalTransaction((session) =>
            moveLesson(snap, 'submitted', 'in_review', viewer, { set: { reviewedBy: viewer.userId } }, session)
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'in_review');
        return { success: true, data: { status: 'in_review' } };
    } catch (err) {
        return fail(err, 'START_LESSON_REVIEW');
    }
}

/** In review → needs edit, with a required reason that is emailed to the trainer. */
export async function requestLessonEdit(data: { courseId: string; videoId: string; reason: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertPermission(
            snap.path === 'youtube' ? 'lessons.youtube_upload' : 'lessons.review',
            'Your admin role cannot review lessons'
        );
        assertCourseScope(viewer, snap);
        const reason = cleanReason(data.reason);
        if (snap.status === 'needs_edit') return { success: true, data: { status: 'needs_edit', alreadyDone: true, message: 'Already sent back to the trainer.' } };
        assertMove(snap, 'needs_edit', 'admin');
        const moved = await withOptionalTransaction((session) =>
            moveLesson(snap, 'in_review', 'needs_edit', viewer, { set: { rejectionReason: reason }, reason }, session)
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'needs_edit');

        const trainer = await trainerContact(snap.trainerId);
        if (trainer) {
            await sendEmail({
                to: trainer.email,
                subject: `A lesson needs changes: ${snap.lesson.title}`,
                html: getLessonNeedsEditEmailTemplate(trainer.name, snap.lesson.title, reason),
            }).catch((e) => console.error('❌ needs-edit email failed:', e));
            await notifyTrainer(snap.trainerId, 'A lesson needs changes', `"${snap.lesson.title}": ${reason}`, `/trainer/courses/${snap.courseId}/manage`);
        }
        return { success: true, data: { status: 'needs_edit', trainerNotified: !!trainer } };
    } catch (err) {
        return fail(err, 'REQUEST_LESSON_EDIT');
    }
}

/** Path A: in review → published. */
export async function publishLesson(data: { courseId: string; videoId: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertPermission('lessons.review', 'Your admin role cannot publish lessons');
        assertCourseScope(viewer, snap);
        if (snap.path !== 'platform') throw new Error('YouTube lessons go live when the trainer pastes the link');
        if (snap.status === 'published') return { success: true, data: { status: 'published', alreadyDone: true, message: 'Already published.' } };
        assertMove(snap, 'published', 'admin');
        const moved = await withOptionalTransaction((session) =>
            moveLesson(snap, 'in_review', 'published', viewer, { set: { publishedAt: new Date() }, unset: ['rejectionReason'] }, session)
        );
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'published');
        return { success: true, data: { status: 'published' } };
    } catch (err) {
        return fail(err, 'PUBLISH_LESSON');
    }
}

/**
 * Path B: the admin uploaded the edited video to the Inno Access channel as unlisted. Records
 * the link and which account uploaded it, then hands the link to the trainer
 * (in review → uploaded → awaiting trainer link).
 */
export async function recordYoutubeUpload(data: {
    courseId: string;
    videoId: string;
    youtubeUrl: string;
    uploadAccount: UploadAccount;
    editedVideoUrl?: string;
}): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertPermission('lessons.youtube_upload', 'Your admin role cannot upload lesson videos');
        assertCourseScope(viewer, snap);
        if (snap.path !== 'youtube') throw new Error('This lesson is not in the YouTube queue');
        if (!UPLOAD_ACCOUNTS.includes(data.uploadAccount)) throw new Error('Choose which account uploaded the video');
        const ytId = parseYoutubeVideoId(data.youtubeUrl);
        if (!ytId) throw new Error('That is not a YouTube video link');
        const edited = data.editedVideoUrl ? normalizeHttpsUrl(data.editedVideoUrl) : null;
        if (data.editedVideoUrl && !edited) throw new Error('The edited video link must be an https link');
        assertMove(snap, 'uploaded', 'admin');

        const moved = await withOptionalTransaction(async (session) => {
            const first = await moveLesson(
                snap,
                'in_review',
                'uploaded',
                viewer,
                {
                    set: {
                        youtubeVideoId: ytId,
                        uploadedByAccount: data.uploadAccount,
                        storage: 'youtube_unlisted',
                        ...(edited ? { editedVideoUrl: edited } : {}),
                    },
                    uploadAccount: data.uploadAccount,
                    meta: { youtubeVideoId: ytId },
                },
                session
            );
            if (!first) return false;
            // The system hands the link over in the same step.
            const second = await moveLesson({ ...snap, status: 'uploaded' }, 'uploaded', 'awaiting_trainer_link', 'system', {}, session);
            if (!second) throw new Error('Could not hand the link to the trainer. Try again.');
            return true;
        });
        if (!moved) return afterLostRace(data.courseId, data.videoId, 'awaiting_trainer_link');

        const sent = await sendYoutubeLink(snap, ytId);
        return { success: true, data: { status: 'awaiting_trainer_link', trainerNotified: sent } };
    } catch (err) {
        return fail(err, 'RECORD_YOUTUBE_UPLOAD');
    }
}

async function sendYoutubeLink(snap: LessonSnapshot, ytId: string): Promise<boolean> {
    const trainer = await trainerContact(snap.trainerId);
    if (!trainer) return false;
    const manage = siteUrl(`/trainer/courses/${snap.courseId}/manage`);
    try {
        await sendEmail({
            to: trainer.email,
            subject: `Your lesson video is ready: ${snap.lesson.title}`,
            html: getYoutubeLinkReadyEmailTemplate(trainer.name, snap.lesson.title, youtubeWatchUrl(ytId), manage),
        });
    } catch (e) {
        console.error('❌ YouTube link email failed:', e);
    }
    await notifyTrainer(
        snap.trainerId,
        'Your lesson video is ready',
        `Paste the YouTube link into "${snap.lesson.title}" to publish it under your name.`,
        `/trainer/courses/${snap.courseId}/manage`
    );
    return true;
}

/** Path B: email the YouTube link to the trainer again. Status does not change. */
export async function resendYoutubeLink(data: { courseId: string; videoId: string }): Promise<Result> {
    try {
        await connectDB();
        const snap = await loadLesson(data.courseId, data.videoId);
        const viewer = await assertPermission('lessons.youtube_upload', 'Your admin role cannot send lesson links');
        if (snap.path !== 'youtube' || !['uploaded', 'awaiting_trainer_link'].includes(snap.status) || !snap.lesson.youtubeVideoId) {
            throw new Error('There is no link to send for this lesson');
        }
        const sent = await sendYoutubeLink(snap, snap.lesson.youtubeVideoId);
        if (!sent) throw new Error("The trainer's account no longer exists, so there is no one to send the link to");
        await recordTransition({
            entityType: 'lesson',
            entityId: String(snap.lesson._id),
            courseId: snap.courseId,
            action: 'link_resent',
            actor: viewer,
            from: snap.status,
            to: snap.status,
        });
        return { success: true, data: { status: snap.status } };
    } catch (err) {
        return fail(err, 'RESEND_YOUTUBE_LINK');
    }
}
