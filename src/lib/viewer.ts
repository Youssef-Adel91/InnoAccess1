import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import User, { IUser } from '@/models/User';
import { requireRole, getViewer, type Viewer } from '@/lib/authz';
import type { Role } from '@/lib/roles';
import { ensureMongoUser } from '@/lib/roleWriter';

// Auth guards live in lib/authz (edge-safe: no Mongo). This module adds the Mongo
// lookups, which are only ever used to KEY data, never to decide access.
export * from '@/lib/authz';

// Matches no document. Used to key queries for a viewer with no Mongo row yet, so they
// get an empty result / 404 instead of a CastError (a Clerk id is not an ObjectId).
export const NO_OWNER_ID = '000000000000000000000000';

/**
 * Resolve the MongoDB User document for a Clerk viewer by _id or verified email.
 */
export async function resolveMongoUser(viewer: Viewer): Promise<IUser | null> {
    await connectDB();
    const byId = await User.findById(viewer.userId);
    if (byId) return byId;
    const byEmail = viewer.email ? await User.findOne({ email: viewer.email }) : null;
    if (byEmail) return byEmail;
    // First sight of this Clerk user: create the Mongo row (Clerk -> Mongo sync).
    return ensureMongoUser(viewer.userId, viewer.role);
}

/**
 * Owner key for ownership queries. User refs are plain strings (the User._id), so this is
 * just the Mongo user's id; a viewer with no Mongo row gets an id that matches nothing.
 */
export function queryOwnerId(mongoUser: IUser | null): string {
    return mongoUser?._id ? String(mongoUser._id) : NO_OWNER_ID;
}

/**
 * requireRole + the viewer's Mongo record, for routes whose data is keyed by
 * the Mongo user id. The Mongo record is only used to key data, never to decide
 * access (that already happened in requireRole).
 */
export async function requireRoleWithMongoUser(roles: readonly Role[]) {
    const { viewer, errorResponse } = await requireRole(roles);
    if (errorResponse) return { viewer: null, mongoUser: null, errorResponse };
    const mongoUser = await resolveMongoUser(viewer);
    if (!mongoUser) {
        return {
            viewer: null,
            mongoUser: null,
            errorResponse: NextResponse.json(
                { success: false, error: { message: 'User profile not found', code: 'NOT_FOUND' } },
                { status: 404 }
            ),
        };
    }
    return { viewer, mongoUser, errorResponse: null };
}
