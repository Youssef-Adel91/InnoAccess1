import mongoose, { Schema, Model, Document } from 'mongoose';

/**
 * Approval trail: one append-only collection for every state change on trainer
 * applications and lessons.
 *
 * The app only ever inserts. Every update, replace and delete path on this model throws,
 * and so does saving an existing document. For protection outside the app, give the app's
 * database user insert-only rights on `audit_logs` (a database setting, not code).
 */

export type AuditEntityType = 'application' | 'lesson';

export type AuditAction =
    /** A status change: from -> to. */
    | 'transition'
    /** A published lesson's text changed (title, transcript, preview flag); status unchanged. */
    | 'edited'
    /** An admin sent the YouTube link to the trainer again; status unchanged. */
    | 'link_resent'
    /** A role change that failed after the application was accepted, and was rolled back. */
    | 'rollback';

export interface IAuditLog extends Document {
    entityType: AuditEntityType;
    entityId: string;
    /** For lessons: the course the lesson lives in. */
    courseId?: string;
    action: AuditAction;
    actorId: string;
    actorRole: string;
    from: string | null;
    to: string | null;
    reason?: string;
    /** Path B: which account uploaded to YouTube (channel_owner / channel_manager). */
    uploadAccount?: string;
    /** Small, non-sensitive extras (old Drive link, video id). */
    meta?: Record<string, unknown>;
    at: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
    {
        entityType: { type: String, enum: ['application', 'lesson'], required: true, immutable: true },
        entityId: { type: String, required: true, immutable: true },
        courseId: { type: String, immutable: true },
        action: {
            type: String,
            enum: ['transition', 'edited', 'link_resent', 'rollback'],
            required: true,
            immutable: true,
        },
        actorId: { type: String, required: true, immutable: true },
        actorRole: { type: String, required: true, immutable: true },
        from: { type: String, default: null, immutable: true },
        to: { type: String, default: null, immutable: true },
        reason: { type: String, maxlength: 2000, immutable: true },
        uploadAccount: { type: String, immutable: true },
        meta: { type: Schema.Types.Mixed, immutable: true },
        at: { type: Date, default: Date.now, required: true, immutable: true },
    },
    { collection: 'audit_logs', versionKey: false }
);

AuditLogSchema.index({ entityType: 1, entityId: 1, at: -1 });
AuditLogSchema.index({ at: -1 });

function appendOnly(): never {
    throw new Error('audit_logs is append-only: entries cannot be changed or deleted');
}

AuditLogSchema.pre('save', function (next) {
    if (!this.isNew) return next(new Error('audit_logs is append-only: entries cannot be changed or deleted'));
    next();
});

for (const op of [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'replaceOne',
    'findOneAndReplace',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
] as const) {
    AuditLogSchema.pre(op, appendOnly);
}
AuditLogSchema.pre('deleteOne', { document: true, query: false }, appendOnly);
AuditLogSchema.pre('bulkWrite', appendOnly);

const AuditLog: Model<IAuditLog> =
    mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);

export default AuditLog;
