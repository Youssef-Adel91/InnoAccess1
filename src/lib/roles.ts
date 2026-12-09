/**
 * Pure role rules. No Clerk, no DB: importable from tests and from client code.
 *
 * Source of truth for a user's role is Clerk publicMetadata.role. Every reader
 * goes through normalizeRole() exactly once; nothing downstream compares raw
 * strings. The Mongo User.role field is a derived mirror and is never used for
 * an authorization decision.
 */

export const ROLES = ['student', 'trainer', 'pending_trainer', 'volunteer', 'company', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** The only place the legacy alias `user` is mapped to `student`. */
export function normalizeRole(raw: unknown): Role | null {
    if (typeof raw !== 'string') return null;
    const r = raw.trim().toLowerCase();
    if (r === 'user') return 'student';
    return (ROLES as readonly string[]).includes(r) ? (r as Role) : null;
}

/** Shared allowlists so a page and its API cannot disagree. */
export const JOB_APPLICANT_ROLES: readonly Role[] = ['student'];
export const COMPANY_ROLES: readonly Role[] = ['company', 'admin'];
export const TRAINER_ROLES: readonly Role[] = ['trainer', 'admin'];
export const STUDENT_ROLES: readonly Role[] = ['student', 'admin'];
export const ADMIN_ONLY: readonly Role[] = ['admin'];
export const TRAINER_APPLICANT_ROLES: readonly Role[] = ['student', 'pending_trainer'];
export const TRAINER_OR_COMPANY_ROLES: readonly Role[] = ['trainer', 'company', 'admin'];
export const VOLUNTEER_ROLES: readonly Role[] = ['volunteer', 'admin'];

export type AuthzFailure = { status: 401 | 403; code: 'UNAUTHORIZED' | 'FORBIDDEN'; message: string };

/** Decide access from an already-normalized role. null role = anonymous or role-less. */
export function authorize(
    signedIn: boolean,
    role: Role | null,
    allowed: readonly Role[]
): AuthzFailure | null {
    if (!signedIn) return { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required' };
    if (!role || !allowed.includes(role)) return { status: 403, code: 'FORBIDDEN', message: 'Forbidden' };
    return null;
}

/** i18n key (under the `roles` namespace) for a role label. */
export function roleLabelKey(role: Role | null): string {
    return role === 'pending_trainer' ? 'pendingTrainer' : role ?? 'student';
}

/** Canonical home path for a role within a locale (pure, edge-safe: also used by middleware). */
export function roleHomePath(role: Role | null | undefined, locale: string): string {
    switch (role) {
        case 'admin':
            return `/${locale}/admin`;
        case 'trainer':
            return `/${locale}/trainer`;
        case 'pending_trainer':
            return `/${locale}/trainer/apply`;
        case 'company':
            return `/${locale}/company`;
        case 'volunteer':
            return `/${locale}/volunteer`;
        case 'student':
            return `/${locale}/dashboard`;
        default:
            return `/${locale}/onboarding`;
    }
}
