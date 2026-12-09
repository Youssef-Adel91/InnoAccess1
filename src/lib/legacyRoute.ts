import { NextResponse } from 'next/server';
import { requireViewer } from '@/lib/viewer';

/**
 * Quarantine for NextAuth-era routes that wrote the Mongo User.role from the
 * request. Roles are now written only by lib/roleWriter (Clerk first), so these
 * routes are switched off, not migrated. Original code is in git history.
 *
 * Quarantined: POST /api/auth/register, PUT /api/users/onboarding.
 *
 * Callers without a Clerk session get 401 (when `needsSession`), everyone else 404.
 */
export async function legacyRouteGone(needsSession: boolean): Promise<NextResponse> {
    if (needsSession) {
        const { errorResponse } = await requireViewer();
        if (errorResponse) return errorResponse;
    }
    return NextResponse.json(
        { success: false, error: { message: 'Not found', code: 'NOT_FOUND' } },
        { status: 404 }
    );
}
