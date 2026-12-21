/**
 * Lesson review pipeline. Pure: no DB, no Clerk. Read by the server actions, the admin
 * queues, the trainer's course page, the student content route and the tests.
 *
 * Two submission paths:
 *   platform: the trainer uploads to Bunny (or links their own YouTube video); an admin
 *             reviews and publishes.
 *   youtube:  the trainer sends a Google Drive link to the raw video; an admin edits it,
 *             uploads it unlisted to the Inno Access channel and records the link; the
 *             trainer pastes that link into the lesson, which publishes it under their name.
 *
 * A lesson is visible to students only when its status is `published`, on both paths.
 * Lessons saved before this pipeline keep their old status strings; readLessonStatus
 * reads them (approved counts as published), so no data migration is needed.
 */

export const LESSON_STATUSES = [
    'submitted',
    'in_review',
    'needs_edit',
    'uploaded',
    'awaiting_trainer_link',
    'published',
] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/** Status strings written before the pipeline existed. */
export const LEGACY_LESSON_STATUSES = ['pending', 'approved', 'rejected'] as const;

export const SUBMISSION_PATHS = ['platform', 'youtube'] as const;
export type SubmissionPath = (typeof SUBMISSION_PATHS)[number];

/** Where the playable video lives. Kept so a lesson can move to Bunny later without a migration. */
export const LESSON_STORAGE = ['bunny', 'youtube_unlisted'] as const;
export type LessonStorage = (typeof LESSON_STORAGE)[number];

/** Who may make a move: the course's trainer, an admin with the path's permission, or the system. */
export type LessonActorKind = 'trainer' | 'admin' | 'system';

export type LessonTransition = {
    path: SubmissionPath;
    from: LessonStatus | null;
    to: LessonStatus;
    by: LessonActorKind;
    /** A reason the actor must give (needs_edit). */
    requiresReason?: boolean;
};

export const LESSON_TRANSITIONS: readonly LessonTransition[] = [
    // Path A: platform
    { path: 'platform', from: null, to: 'submitted', by: 'trainer' },
    { path: 'platform', from: 'submitted', to: 'in_review', by: 'admin' },
    { path: 'platform', from: 'in_review', to: 'published', by: 'admin' },
    { path: 'platform', from: 'in_review', to: 'needs_edit', by: 'admin', requiresReason: true },
    { path: 'platform', from: 'needs_edit', to: 'submitted', by: 'trainer' },
    // The video itself changed after publication: hidden again until reviewed.
    { path: 'platform', from: 'published', to: 'submitted', by: 'trainer' },

    // Path B: YouTube
    { path: 'youtube', from: null, to: 'submitted', by: 'trainer' },
    { path: 'youtube', from: 'submitted', to: 'in_review', by: 'admin' },
    { path: 'youtube', from: 'in_review', to: 'needs_edit', by: 'admin', requiresReason: true },
    { path: 'youtube', from: 'needs_edit', to: 'submitted', by: 'trainer' },
    { path: 'youtube', from: 'in_review', to: 'uploaded', by: 'admin' },
    { path: 'youtube', from: 'uploaded', to: 'awaiting_trainer_link', by: 'system' },
    { path: 'youtube', from: 'awaiting_trainer_link', to: 'published', by: 'trainer' },
    { path: 'youtube', from: 'published', to: 'submitted', by: 'trainer' },
];

export function findLessonTransition(
    path: SubmissionPath,
    from: LessonStatus | null,
    to: LessonStatus,
    by: LessonActorKind
): LessonTransition | null {
    return LESSON_TRANSITIONS.find((t) => t.path === path && t.from === from && t.to === to && t.by === by) ?? null;
}

export function canTransitionLesson(
    path: SubmissionPath,
    from: LessonStatus | null,
    to: LessonStatus,
    by: LessonActorKind
): boolean {
    return findLessonTransition(path, from, to, by) !== null;
}

/** Read any stored status string, old or new. Unknown values are treated as submitted (hidden). */
export function readLessonStatus(raw: unknown): LessonStatus {
    if (typeof raw !== 'string') return 'submitted';
    switch (raw) {
        case 'approved':
            return 'published';
        case 'pending':
            return 'submitted';
        case 'rejected':
            return 'needs_edit';
        default:
            return (LESSON_STATUSES as readonly string[]).includes(raw) ? (raw as LessonStatus) : 'submitted';
    }
}

/** Stored values (old and new) that mean "visible to students". */
export const PUBLISHED_STATUS_VALUES: readonly string[] = ['published', 'approved'];

/** The one visibility rule, on both paths. */
export function isLessonPublished(lesson: { status?: unknown } | null | undefined): boolean {
    return !!lesson && typeof lesson.status === 'string' && PUBLISHED_STATUS_VALUES.includes(lesson.status);
}

/** Stored values (old and new) waiting for platform review. */
export const AWAITING_REVIEW_VALUES: readonly string[] = ['submitted', 'in_review', 'pending'];

export function readSubmissionPath(raw: unknown): SubmissionPath {
    return raw === 'youtube' ? 'youtube' : 'platform';
}

/** Next action for the trainer: exactly one, as an i18n key under `LessonPipeline.trainerNext`. */
export function trainerNextAction(path: SubmissionPath, status: LessonStatus): string {
    switch (status) {
        case 'submitted':
        case 'in_review':
            return 'waitForReview';
        case 'needs_edit':
            return path === 'youtube' ? 'sendNewDriveLink' : 'uploadNewVideo';
        case 'uploaded':
            return 'linkOnItsWay';
        case 'awaiting_trainer_link':
            return 'pasteYoutubeLink';
        case 'published':
            return 'liveForStudents';
    }
}

/** Next action for the admin: exactly one, as an i18n key under `LessonPipeline.adminNext`. */
export function adminNextAction(path: SubmissionPath, status: LessonStatus): string {
    switch (status) {
        case 'submitted':
            return 'startReview';
        case 'in_review':
            return path === 'youtube' ? 'editUploadAndPaste' : 'publishOrRequestEdit';
        case 'needs_edit':
            return 'waitForTrainerFix';
        case 'uploaded':
            return 'resendLink';
        case 'awaiting_trainer_link':
            return 'waitForTrainerLink';
        case 'published':
            return 'nothing';
    }
}

/** Every stored string that reads as `status`, legacy values included (for atomic updates). */
export function storedLessonValues(status: LessonStatus): string[] {
    switch (status) {
        case 'submitted':
            return ['submitted', 'pending'];
        case 'published':
            return ['published', 'approved'];
        case 'needs_edit':
            return ['needs_edit', 'rejected'];
        default:
            return [status];
    }
}
