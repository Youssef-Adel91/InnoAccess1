/**
 * Migration: user-reference fields ObjectId -> String.
 *
 * Why: User._id is a String (the Clerk user id for Clerk accounts), but these seven
 * reference fields were typed ObjectId, so any query keyed by a Clerk id threw a CastError.
 * The models now declare them as String; this converts the values already stored.
 *
 * What it does: for each field, every value stored as a BSON ObjectId is rewritten to its
 * 24-char hex string. Values that are already strings, null or missing are not touched, so it
 * is idempotent. It does NOT re-key users: a legacy user keeps their hex id, a Clerk user is
 * already keyed by the Clerk id. Mapping legacy hex ids to Clerk ids needs a lookup in the
 * production Clerk instance by email and is a separate step.
 *
 * Usage (from the project root, DB read from .env.local):
 *   node --env-file=.env.local scripts/migrate-user-refs-to-string.cjs --group=orders-ledger           # dry run
 *   BACKUP_CONFIRMED=1 node --env-file=.env.local scripts/migrate-user-refs-to-string.cjs --group=orders-ledger --apply
 *
 * Take a backup first. The script refuses to --apply unless BACKUP_CONFIRMED=1 is set.
 */
const mongoose = require('mongoose');

// One group per run, each with its own backup. Groups are independent and idempotent.
const GROUPS = {
    // done 2026-12-10
    'core-refs': [
        ['enrollments', 'userId'],
        ['notifications', 'userId'],
        ['trainerprofiles', 'userId'],
        ['applications', 'userId'],
        ['jobs', 'companyId'],
        ['commissions', 'volunteerId'],
        ['resumes', 'userId'],
    ],
    // orders, payments, ledger
    'orders-ledger': [
        ['orders', 'userId'],
        ['orders', 'reviewedBy'],
        ['commissions', 'buyerId'],
        ['ledgerentries', 'userId'],
        ['wallets', 'userId'],
        ['wallets', 'volunteerId'],
    ],
    // payout/expense user refs (all collections were empty at 2026-12-10; rerun after deploy if old code wrote rows)
    'payouts-expenses': [
        ['payouts', 'volunteerId'],
        ['payouts', 'processedBy'],
        ['trainerpayouts', 'trainerId'],
        ['trainerpayouts', 'processedBy'],
        ['expenses', 'addedBy'],
    ],
};
const groupName = (process.argv.find((a) => a.startsWith('--group=')) || '').slice(8);
const TARGETS = GROUPS[groupName];
if (!TARGETS) {
    console.error('Pass --group=<' + Object.keys(GROUPS).join('|') + '>');
    process.exit(1);
}

async function census(db) {
    const out = {};
    for (const [coll, field] of TARGETS) {
        const total = await db.collection(coll).countDocuments();
        const byType = await db
            .collection(coll)
            .aggregate([{ $group: { _id: { $type: `$${field}` }, n: { $sum: 1 } } }])
            .toArray();
        out[`${coll}.${field}`] = { total, types: Object.fromEntries(byType.map((t) => [t._id, t.n])) };
    }
    return out;
}

(async () => {
    const apply = process.argv.includes('--apply');
    if (apply && process.env.BACKUP_CONFIRMED !== '1') {
        console.error('Refusing to --apply without BACKUP_CONFIRMED=1 (take a backup first).');
        process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const db = mongoose.connection.db;
    console.log(`DB: ${db.databaseName}  group: ${groupName}  mode: ${apply ? 'APPLY' : 'DRY RUN'}`);

    const before = await census(db);
    console.log('BEFORE', JSON.stringify(before, null, 1));

    if (apply) {
        for (const [coll, field] of TARGETS) {
            const res = await db
                .collection(coll)
                .updateMany({ [field]: { $type: 'objectId' } }, [{ $set: { [field]: { $toString: `$${field}` } } }]);
            console.log(`${coll}.${field}: matched ${res.matchedCount}, modified ${res.modifiedCount}`);
        }
        const after = await census(db);
        console.log('AFTER', JSON.stringify(after, null, 1));

        let ok = true;
        for (const key of Object.keys(before)) {
            if (before[key].total !== after[key].total) { ok = false; console.error('ROW COUNT CHANGED', key); }
            if (after[key].types.objectId) { ok = false; console.error('OBJECTID LEFT', key); }
            const was = before[key].types.objectId || 0;
            const now = after[key].types.string || 0;
            if (now < was) { ok = false; console.error('STRING COUNT LOWER THAN CONVERTED', key); }
        }
        console.log(ok ? 'VERIFY: OK (row counts equal, no ObjectId left)' : 'VERIFY: FAILED');
        await mongoose.disconnect();
        process.exit(ok ? 0 : 2);
    }
    await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
