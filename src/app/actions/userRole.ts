'use server';

import { auth, clerkClient } from '@clerk/nextjs/server';

export type UserRole = 'student' | 'trainer' | 'pending_trainer' | 'volunteer' | 'company';

/**
 * Roles a user may pick for themselves during onboarding.
 * "trainer" is granted only by an admin after review (users pick pending_trainer),
 * and "admin" is never self-assigned.
 */
const SELF_ASSIGNABLE_ROLES: readonly UserRole[] = ['student', 'pending_trainer', 'volunteer', 'company'];

export async function setUserRole(role: UserRole) {
    const { userId } = await auth();

    if (!userId) {
        throw new Error('Unauthorized');
    }

    // Server actions can be called with any value, so check it at runtime.
    if (!SELF_ASSIGNABLE_ROLES.includes(role)) {
        throw new Error('This role cannot be selected');
    }

    const client = await clerkClient();

    // Onboarding sets the first role only; an existing role is never changed here.
    const existing = (await client.users.getUser(userId)).publicMetadata?.role;
    if (existing === role) {
        return { success: true, role };
    }
    if (existing) {
        throw new Error('Your account already has a role');
    }

    await client.users.updateUserMetadata(userId, {
        publicMetadata: {
            role: role,
        },
    });

    return { success: true, role };
}
