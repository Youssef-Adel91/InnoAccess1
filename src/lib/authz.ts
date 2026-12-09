import { currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { redirect } from 'next/navigation';
import { normalizeRole, authorize, roleHomePath, type Role } from '@/lib/roles';

/**
 * The signed-in viewer, as Clerk knows them.
 *
 * The role comes from publicMetadata only. publicMetadata can be written by the
 * server alone; unsafeMetadata can be written by the user from the browser and
 * must never be trusted for authorization.
 */
export type Viewer = {
    userId: string;
    email: string | null;
    /** Clerk role: student, trainer, pending_trainer, volunteer, company, admin. */
    role: Role | null;
};

export async function getViewer(): Promise<Viewer | null> {
    const user = await currentUser();
    if (!user) return null;
    const role = normalizeRole(user.publicMetadata?.role);
    // Only a verified address may link the Clerk account to its MongoDB records.
    const primary =
        user.emailAddresses?.find((e) => e.id === user.primaryEmailAddressId) ?? user.emailAddresses?.[0];
    const email =
        primary && primary.verification?.status === 'verified'
            ? primary.emailAddress.toLowerCase().trim()
            : null;
    return { userId: user.id, email, role };
}

/**
 * The Course.allowedRoles vocabulary (UserRole in models/User) for a viewer.
 * Anonymous visitors, students and trainers-in-review count as "user".
 */
export function courseAudienceRole(viewer: Viewer | null): string {
    const role = viewer?.role;
    if (role === 'admin' || role === 'trainer' || role === 'company' || role === 'volunteer') return role;
    return 'user';
}

/**
 * Route guard: returns the viewer when their Clerk publicMetadata.role is one
 * of `roles`, or null. Routes answer 401 when there is no viewer and 403 when
 * the role does not match.
 */
export async function getViewerWithRole(
    roles: readonly Role[]
): Promise<{ viewer: Viewer | null; allowed: boolean }> {
    const viewer = await getViewer();
    return { viewer, allowed: !authorize(!!viewer, viewer?.role ?? null, roles) };
}

export { roleHomePath };

/**
 * API route guard: requires a signed-in Clerk user (401 otherwise).
 */
export async function requireViewer(): Promise<
    { viewer: Viewer; errorResponse: null } | { viewer: null; errorResponse: NextResponse }
> {
    const viewer = await getViewer();
    if (!viewer) {
        return {
            viewer: null,
            errorResponse: NextResponse.json(
                { success: false, error: { message: 'Authentication required', code: 'UNAUTHORIZED' } },
                { status: 401 }
            ),
        };
    }
    return { viewer, errorResponse: null };
}

/**
 * API route guard: requires a signed-in Clerk user whose publicMetadata.role
 * is in `roles` (401 if not signed in, 403 if wrong role).
 */
export async function requireRole(
    roles: readonly Role[]
): Promise<
    { viewer: Viewer; errorResponse: null } | { viewer: null; errorResponse: NextResponse }
> {
    const viewer = await getViewer();
    const fail = authorize(!!viewer, viewer?.role ?? null, roles);
    if (fail || !viewer) {
        const f = fail ?? authorize(false, null, roles)!;
        return {
            viewer: null,
            errorResponse: NextResponse.json(
                { success: false, error: { message: f.message, code: f.code } },
                { status: f.status }
            ),
        };
    }
    return { viewer, errorResponse: null };
}

/**
 * Server Component / Layout guard: redirects unauthenticated visitors to login,
 * role-less users to onboarding, and wrong-role users to their own home.
 */
export async function requirePageRole(
    roles: readonly Role[],
    locale: string
): Promise<Viewer> {
    const viewer = await getViewer();
    if (!viewer) {
        redirect(`/${locale}/auth/login`);
    }
    if (!viewer.role) {
        redirect(`/${locale}/onboarding`);
    }
    if (authorize(true, viewer.role, roles)) {
        redirect(roleHomePath(viewer.role, locale));
    }
    return viewer;
}

/**
 * Server Action guard: returns the viewer or throws. Actions have no HTTP
 * status, so the thrown message is the whole contract ("Unauthorized" when
 * signed out, `forbiddenMessage` when the role is not allowed).
 */
export async function assertRole(
    roles: readonly Role[],
    forbiddenMessage = 'Forbidden'
): Promise<Viewer> {
    const viewer = await getViewer();
    const fail = authorize(!!viewer, viewer?.role ?? null, roles);
    if (fail || !viewer) {
        throw new Error(fail?.status === 403 ? forbiddenMessage : 'Unauthorized');
    }
    return viewer;
}

