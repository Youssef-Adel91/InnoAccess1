/**
 * Named admin permissions. Pure: no Clerk, no DB, safe in middleware, tests and client code.
 *
 * A user's access comes from two fields in Clerk publicMetadata:
 *   - role: the primary role (see lib/roles)
 *   - permissions: the array written next to it by writeRole()
 *
 * The permissions that count are always the role's own set, narrowed by the stored array
 * when one is present. Editing the array by hand in the Clerk dashboard can only take
 * permissions away, never add any the role does not have.
 *
 * `admin` is the superset: it holds every permission whatever is stored, so no existing
 * admin account breaks, with or without a permissions array.
 */
import type { Role } from '@/lib/roles';

export const PERMISSIONS = [
    /** Open the admin area at all. */
    'admin.access',
    /** Platform counters on the admin home (no revenue). */
    'dashboard.view',
    /** Course lists and course detail pages. */
    'courses.read',
    /** Approve or reject a FREE course. */
    'courses.review',
    /** Approve a PAID course (sets the trainer's commission contract). */
    'courses.review_paid',
    /** Review platform (Bunny) lessons: path A. */
    'lessons.review',
    /** Work the YouTube queue: path B. */
    'lessons.youtube_upload',
    /** See trainer applications. */
    'trainer_apps.read',
    /** Accept, reject or ask for more info on a trainer application. */
    'trainer_apps.decide',
    /** List of approved trainers. */
    'trainers.read',
    /** Read-only user list. */
    'users.read',
    /** Read-only enrollments (who is enrolled where, with emails). */
    'enrollments.read',
    /** Read-only orders view, refunded and rejected included. */
    'orders.read',
    /** Audit trail entries for lessons. */
    'audit.read_lessons',
    /** Audit trail entries for trainer applications. */
    'audit.read_applications',
    /**
     * Everything that was admin-only before and stays admin-only: companies, volunteers,
     * broadcast, user management, analytics with revenue, maintenance routes.
     */
    'platform.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Roles that can enter /admin. `admin` stays the superset. */
export const ADMIN_ROLES = ['admin', 'content_admin', 'trainer_admin', 'support_admin'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** The narrower admin roles: the only ones the external-account script may assign. */
export const NARROW_ADMIN_ROLES = ['content_admin', 'trainer_admin', 'support_admin'] as const;
export type NarrowAdminRole = (typeof NARROW_ADMIN_ROLES)[number];

export function isAdminRole(role: Role | null | undefined): role is AdminRole {
    return !!role && (ADMIN_ROLES as readonly string[]).includes(role);
}

export function isNarrowAdminRole(role: unknown): role is NarrowAdminRole {
    return typeof role === 'string' && (NARROW_ADMIN_ROLES as readonly string[]).includes(role);
}

/** The permission matrix. One table, read by the server helpers and by the tests. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
    admin: PERMISSIONS,
    content_admin: [
        'admin.access',
        'dashboard.view',
        'courses.read',
        'courses.review',
        'lessons.review',
        'lessons.youtube_upload',
        'audit.read_lessons',
    ],
    trainer_admin: [
        'admin.access',
        'dashboard.view',
        'trainer_apps.read',
        'trainer_apps.decide',
        'trainers.read',
        'audit.read_applications',
    ],
    support_admin: [
        'admin.access',
        'dashboard.view',
        'courses.read',
        'trainers.read',
        'users.read',
        'enrollments.read',
        'orders.read',
    ],
    student: [],
    trainer: [],
    pending_trainer: [],
    volunteer: [],
    company: [],
};

/**
 * The permissions that count for a role and the array stored beside it.
 * admin: everything. Others: the role's set, narrowed by `stored` when it is an array.
 */
export function effectivePermissions(role: Role | null | undefined, stored?: unknown): Permission[] {
    if (!role) return [];
    const own = ROLE_PERMISSIONS[role] ?? [];
    if (role === 'admin') return [...own];
    if (!Array.isArray(stored)) return [...own];
    const wanted = new Set(stored.filter((p): p is string => typeof p === 'string'));
    return own.filter((p) => wanted.has(p));
}

/** True when `perms` holds every permission in `required` (a single one or a list). */
export function hasPermission(perms: readonly Permission[], required: Permission | readonly Permission[]): boolean {
    const list = typeof required === 'string' ? [required] : required;
    return list.every((p) => perms.includes(p));
}

/** True when `perms` holds at least one of `options`. */
export function hasAnyPermission(perms: readonly Permission[], options: readonly Permission[]): boolean {
    return options.some((p) => perms.includes(p));
}

/** What writeRole() stores in publicMetadata.permissions for a role. */
export function permissionsForRole(role: Role): Permission[] {
    return [...(ROLE_PERMISSIONS[role] ?? [])];
}
