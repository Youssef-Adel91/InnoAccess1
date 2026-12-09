import { currentUser } from '@clerk/nextjs/server';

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
    role: string | null;
};

export async function getViewer(): Promise<Viewer | null> {
    const user = await currentUser();
    if (!user) return null;
    const role = typeof user.publicMetadata?.role === 'string' ? user.publicMetadata.role : null;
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
    roles: readonly string[]
): Promise<{ viewer: Viewer | null; allowed: boolean }> {
    const viewer = await getViewer();
    return { viewer, allowed: !!viewer && !!viewer.role && roles.includes(viewer.role) };
}
