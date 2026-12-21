import mongoose, { type ClientSession } from 'mongoose';
import AuditLog, { type AuditAction, type AuditEntityType } from '@/models/AuditLog';
import type { Viewer } from '@/lib/authz';

export type AuditInput = {
    entityType: AuditEntityType;
    entityId: string;
    courseId?: string;
    action?: AuditAction;
    /** The signed-in actor, or 'system' for moves the app makes by itself. */
    actor: Pick<Viewer, 'userId' | 'role'> | 'system';
    from: string | null;
    to: string | null;
    reason?: string;
    uploadAccount?: string;
    meta?: Record<string, unknown>;
};

/** Append one audit entry. Never edits or deletes. */
export async function recordTransition(input: AuditInput, session?: ClientSession): Promise<void> {
    const actorId = input.actor === 'system' ? 'system' : input.actor.userId;
    const actorRole = input.actor === 'system' ? 'system' : input.actor.role ?? 'unknown';
    await AuditLog.create(
        [
            {
                entityType: input.entityType,
                entityId: input.entityId,
                courseId: input.courseId,
                action: input.action ?? 'transition',
                actorId,
                actorRole,
                from: input.from,
                to: input.to,
                reason: input.reason,
                uploadAccount: input.uploadAccount,
                meta: input.meta,
                at: new Date(),
            },
        ],
        session ? { session } : undefined
    );
}

/** Mongo answers this when transactions are not available (a standalone server). */
function transactionsUnsupported(err: unknown): boolean {
    const e = err as { code?: number; codeName?: string; message?: string } | null;
    return (
        e?.code === 20 ||
        e?.codeName === 'IllegalOperation' ||
        /Transaction numbers are only allowed on a replica set/i.test(e?.message ?? '')
    );
}

/**
 * Run `fn` in a transaction when the database supports one (Atlas is a replica set), so a
 * state change and its audit entry are written together or not at all. On a standalone
 * server `fn` runs without a session: the state change is still a conditional atomic
 * update, and the audit entry follows it.
 */
export async function withOptionalTransaction<T>(fn: (session?: ClientSession) => Promise<T>): Promise<T> {
    let session: ClientSession | null = null;
    try {
        session = await mongoose.startSession();
    } catch {
        return fn(undefined);
    }
    try {
        let result!: T;
        await session.withTransaction(async () => {
            result = await fn(session!);
        });
        return result;
    } catch (err) {
        if (transactionsUnsupported(err)) return fn(undefined);
        throw err;
    } finally {
        await session.endSession().catch(() => undefined);
    }
}
