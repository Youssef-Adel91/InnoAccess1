import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { connectDB } from '@/lib/db';
import { loadLessonQueue } from '@/lib/lessonQueue';

/**
 * GET /api/admin/pending-videos
 * Path A (platform) lessons waiting for review: submitted or in review.
 */
export async function GET() {
    try {
        const { viewer, errorResponse } = await requirePermission('lessons.review');
        if (errorResponse) return errorResponse;
        await connectDB();

        const videos = await loadLessonQueue({
            path: 'platform',
            statuses: ['submitted', 'in_review'],
            viewerPermissions: viewer.permissions,
        });

        return NextResponse.json({
            success: true,
            data: {
                videos,
                count: videos.length,
                bunnyLibraryId: process.env.BUNNY_LIBRARY_ID || '581413',
            },
        });
    } catch (error: any) {
        console.error('❌ Fetch pending videos error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Failed to fetch pending videos', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
