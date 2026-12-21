import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { connectDB } from '@/lib/db';
import { loadLessonQueue } from '@/lib/lessonQueue';
import type { LessonStatus } from '@/lib/lessonStatus';

const OPEN: LessonStatus[] = ['submitted', 'in_review', 'uploaded', 'awaiting_trainer_link', 'needs_edit'];

/**
 * GET /api/admin/video-queue?status=...
 * Path B (Inno Access YouTube) lessons. Default: everything not yet published.
 */
export async function GET(request: NextRequest) {
    try {
        const { viewer, errorResponse } = await requirePermission('lessons.youtube_upload');
        if (errorResponse) return errorResponse;
        await connectDB();

        const asked = request.nextUrl.searchParams.get('status') as LessonStatus | null;
        const statuses = asked && [...OPEN, 'published'].includes(asked) ? [asked] : OPEN;

        const lessons = await loadLessonQueue({ path: 'youtube', statuses, viewerPermissions: viewer.permissions });
        const counts: Record<string, number> = {};
        for (const l of lessons) counts[l.status] = (counts[l.status] ?? 0) + 1;

        return NextResponse.json({ success: true, data: { lessons, count: lessons.length, counts } });
    } catch (error: any) {
        console.error('❌ Fetch video queue error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Failed to fetch the video queue', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
