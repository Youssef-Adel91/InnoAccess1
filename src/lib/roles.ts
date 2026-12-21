/**
 * Pure role rules. No Clerk, no DB: importable from tests and from client code.
 *
 * Source of truth for a user's role is Clerk publicMetadata.role. Every reader
 * goes through normalizeRole() exactly once; nothing downstream compares raw
 * strings. The Mongo User.role field is a derived mirror and is never used for
 * an authorization decision.
 */

export const ROLES = [
    'student',
    'trainer',
    'pending_trainer',
    'volunteer',
    'company',
    'admin',
    // Narrower admin roles. `admin` stays the superset; see lib/permissions.
    'content_admin',
    'trainer_admin',
    'support_admin',
] as const;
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
/** Every role that may enter /admin. Which pages and routes each one reaches is lib/permissions. */
export const ADMIN_AREA_ROLES: readonly Role[] = ['admin', 'content_admin', 'trainer_admin', 'support_admin'];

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
    switch (role) {
        case 'pending_trainer':
            return 'pendingTrainer';
        case 'content_admin':
            return 'contentAdmin';
        case 'trainer_admin':
            return 'trainerAdmin';
        case 'support_admin':
            return 'supportAdmin';
        default:
            return role ?? 'student';
    }
}

/** Canonical home path for a role within a locale (pure, edge-safe: also used by middleware). */
export function roleHomePath(role: Role | null | undefined, locale: string): string {
    switch (role) {
        case 'admin':
        case 'content_admin':
        case 'trainer_admin':
        case 'support_admin':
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
