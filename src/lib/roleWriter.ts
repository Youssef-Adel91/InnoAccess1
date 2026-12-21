import { clerkClient, currentUser } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import type { Role } from '@/lib/roles';
import { permissionsForRole } from '@/lib/permissions';

/** Mongo User.role vocabulary (UserRole enum) for each Clerk role. */
const MONGO_MIRROR: Record<Role, string> = {
    student: 'user',
    pending_trainer: 'user',
    trainer: 'trainer',
    company: 'company',
    volunteer: 'volunteer',
    admin: 'admin',
    content_admin: 'content_admin',
    trainer_admin: 'trainer_admin',
    support_admin: 'support_admin',
};

/**
 * The ONLY place that changes a user's role.
 *
 * 1. Clerk publicMetadata.role is written first, together with
 *    publicMetadata.permissions from the matrix in lib/permissions. It is the source of truth; if
 *    this throws, nothing else changes and the caller sees the failure.
 * 2. Mongo User.role is then updated as a derived mirror (for admin lists and
 *    reporting). A mirror failure is logged and never rolls back Clerk, and no
 *    authorization decision reads the mirror, so it cannot grant access.
 */
export async function writeRole(clerkUserId: string, role: Role): Promise<void> {
    const client = await clerkClient();
    await client.users.updateUserMetadata(clerkUserId, {
        publicMetadata: { role, permissions: permissionsForRole(role) },
    });

    try {
        const clerkUser = await client.users.getUser(clerkUserId);
        const emails = clerkUser.emailAddresses.map((e) => e.emailAddress.toLowerCase().trim());
        await connectDB();
        await User.updateOne(
            { $or: [{ _id: clerkUserId }, { email: { $in: emails } }] },
            { $set: { role: MONGO_MIRROR[role] } }
        );
    } catch (err) {
        console.error('[roleWriter] Mongo mirror update failed (Clerk role already set):', err);
    }
}

/**
 * Clerk -> Mongo sync: create the Mongo User row for a Clerk user the first time we need it.
 * The row's _id IS the Clerk user id (User._id is a String), so there is no separate clerkId.
 * An existing row is never modified, and the role written is just the
 * mirror of the Clerk role (nothing reads it to authorize). Returns null if the Clerk user
 * has no verified email or the insert collides with an existing row.
 */
export async function ensureMongoUser(clerkUserId: string, role: Role | null) {
    const clerkUser = await currentUser();
    if (!clerkUser || clerkUser.id !== clerkUserId) return null;
    const primary = clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId);
    if (primary?.verification?.status !== 'verified') return null;
    const email = primary.emailAddress.toLowerCase().trim();
    const name =
        [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ').trim() || email.split('@')[0];
    try {
        await connectDB();
        // create(), not updateOne+upsert: the schema's isApproved default reads `this.role`,
        // which is null in an update context.
        const existing = await User.findById(clerkUserId);
        if (existing) return existing;
        return await User.create({
            _id: clerkUserId,
            name,
            email,
            authProvider: 'google', // Clerk-managed: no local password
            role: role ? MONGO_MIRROR[role] : 'user',
            isVerified: true,
            isActive: true,
            needsOnboarding: false,
        });
    } catch (err) {
        console.error('[ensureMongoUser] upsert failed:', err);
        return null;
    }
}
