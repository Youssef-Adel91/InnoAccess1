/**
 * Trainer application states. Pure: no DB, no Clerk.
 *
 * Applications saved before this pipeline used pending / approved / rejected;
 * readApplicationStatus maps them (pending -> new, approved -> accepted), and
 * scripts/migrate-pipeline-statuses.ts can rewrite them for good.
 */

export const APPLICATION_STATUSES = ['new', 'in_review', 'accepted', 'rejected', 'needs_info'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Hours an applicant waits after a rejection before applying again (existing rule). */
export const REAPPLY_AFTER_HOURS = 24;

export type ApplicationActorKind = 'applicant' | 'admin';

export type ApplicationTransition = {
    from: ApplicationStatus | null;
    to: ApplicationStatus;
    by: ApplicationActorKind;
    requiresReason?: boolean;
};

export const APPLICATION_TRANSITIONS: readonly ApplicationTransition[] = [
    { from: null, to: 'new', by: 'applicant' },
    { from: 'new', to: 'in_review', by: 'admin' },
    { from: 'new', to: 'accepted', by: 'admin' },
    { from: 'in_review', to: 'accepted', by: 'admin' },
    { from: 'new', to: 'rejected', by: 'admin', requiresReason: true },
    { from: 'in_review', to: 'rejected', by: 'admin', requiresReason: true },
    { from: 'new', to: 'needs_info', by: 'admin', requiresReason: true },
    { from: 'in_review', to: 'needs_info', by: 'admin', requiresReason: true },
    { from: 'needs_info', to: 'new', by: 'applicant' },
    { from: 'rejected', to: 'new', by: 'applicant' },
];

export function findApplicationTransition(
    from: ApplicationStatus | null,
    to: ApplicationStatus,
    by: ApplicationActorKind
): ApplicationTransition | null {
    return APPLICATION_TRANSITIONS.find((t) => t.from === from && t.to === to && t.by === by) ?? null;
}

/** The states an admin decision (accept / reject / needs_info) may start from. */
export function decidableFrom(to: ApplicationStatus): ApplicationStatus[] {
    return APPLICATION_TRANSITIONS.filter((t) => t.to === to && t.by === 'admin' && t.from).map(
        (t) => t.from as ApplicationStatus
    );
}

/** Stored values, old and new, for each state (used in queries). */
export const STORED_VALUES: Record<ApplicationStatus, readonly string[]> = {
    new: ['new', 'pending'],
    in_review: ['in_review'],
    accepted: ['accepted', 'approved'],
    rejected: ['rejected'],
    needs_info: ['needs_info'],
};

export function readApplicationStatus(raw: unknown): ApplicationStatus {
    if (raw === 'pending') return 'new';
    if (raw === 'approved') return 'accepted';
    return typeof raw === 'string' && (APPLICATION_STATUSES as readonly string[]).includes(raw)
        ? (raw as ApplicationStatus)
        : 'new';
}

/** True when a rejected applicant may apply again at `now`. */
export function canReapply(rejectedAt: Date | string | null | undefined, now: Date = new Date()): boolean {
    if (!rejectedAt) return true;
    const t = new Date(rejectedAt).getTime();
    return now.getTime() - t >= REAPPLY_AFTER_HOURS * 60 * 60 * 1000;
}

/** Next action for the admin, as an i18n key under `TrainerApplications.adminNext`. */
export function applicationAdminNext(status: ApplicationStatus): string {
    switch (status) {
        case 'new':
            return 'startReview';
        case 'in_review':
            return 'decide';
        case 'needs_info':
            return 'waitForApplicant';
        case 'accepted':
            return 'nothing';
        case 'rejected':
            return 'nothing';
    }
}

/** Next action for the applicant, as an i18n key under `TrainerApplications.applicantNext`. */
export function applicationApplicantNext(status: ApplicationStatus): string {
    switch (status) {
        case 'new':
        case 'in_review':
            return 'underReview';
        case 'needs_info':
            return 'completeInfo';
        case 'rejected':
            return 'reapplyLater';
        case 'accepted':
            return 'startFirstCourse';
    }
}
