import { createHash } from 'crypto';
import { isLessonPublished } from '@/lib/lessonStatus';
import { parseYoutubeVideoId } from '@/lib/videoLinks';
import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import User from '@/models/User';
import { hasActiveEnrollment } from '@/lib/courseAccess';
import { getViewer } from '@/lib/viewer';

export const dynamic = 'force-dynamic';

/** How long a signed Bunny embed link stays valid. */
const EMBED_TOKEN_TTL_SECONDS = 2 * 60 * 60;

/**
 * GET /api/courses/[id]/content
 * Playable lesson content for one course.
 *
 * Auth: an admin, the course's own trainer, or a student with an active enrollment
 * (paid courses: enrollment backed by a COMPLETED order). Everyone else gets
 * 401 (not signed in) or 403 (signed in, no access) and no lesson data at all.
 *
 * Bunny videos are returned as a ready embed link. When BUNNY_EMBED_TOKEN_KEY is
 * set (Bunny Stream > Security > Embed view token authentication), the link is
 * signed and expires after EMBED_TOKEN_TTL_SECONDS.
 */
// access: self: signed-in AND (enrolled OR course trainer OR admin), checked in handler
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const viewer = await getViewer();
        if (!viewer) {
            return error(401, 'Sign in to watch this course.', 'UNAUTHORIZED');
        }

        const { id } = await params;
        if (!Types.ObjectId.isValid(id)) {
            return error(404, 'Course not found', 'NOT_FOUND');
        }

        await connectDB();

        const course = (await Course.findOne({ _id: id, isDeleted: { $ne: true } })
            .select(
                '_id title courseType trainerId isPublished isFree ' +
                    'liveSession.startDate liveSession.durationMinutes liveSession.zoomMeetingLink ' +
                    'liveSession.zoomRecordingLink liveSession.isRecordingAvailable liveSession.instructions ' +
                    'modules._id modules.title modules.order ' +
                    'modules.videos._id modules.videos.title modules.videos.order modules.videos.duration ' +
                    'modules.videos.isFreePreview modules.videos.status modules.videos.videoType ' +
                    'modules.videos.bunnyVideoId modules.videos.youtubeUrl modules.videos.url modules.videos.transcript ' +
                    'modules.videos.youtubeVideoId'
            )
            .lean()) as any;

        if (!course) {
            return error(404, 'Course not found', 'NOT_FOUND');
        }

        const isAdmin = viewer.role === 'admin';
        const isOwner = String(course.trainerId) === viewer.userId;

        // Admin, the course's own trainer, or a student with an ACTIVE enrollment
        // (paid courses need a completed order). Signed in alone is never enough.
        let entitled = isAdmin || isOwner;
        if (!entitled && course.isPublished) {
            const mongoUser = viewer.email
                ? ((await User.findOne({ email: viewer.email }).select('_id').lean()) as any)
                : null;
            entitled = await hasActiveEnrollment([viewer.userId, mongoUser ? String(mongoUser._id) : ''], course);
        }

        if (!entitled) {
            return error(403, 'You are not enrolled in this course.', 'NOT_ENROLLED');
        }

        const libraryId = process.env.BUNNY_LIBRARY_ID;
        const tokenKey = process.env.BUNNY_EMBED_TOKEN_KEY;
        if (!libraryId) {
            console.error('BUNNY_LIBRARY_ID is not set; Bunny lessons cannot be embedded.');
        }

        const embedUrlFor = (videoId: string): string | null => {
            if (!libraryId || !videoId) return null;
            const url = new URL(`https://iframe.mediadelivery.net/embed/${libraryId}/${videoId}`);
            url.searchParams.set('autoplay', 'false');
            url.searchParams.set('preload', 'true');
            if (tokenKey) {
                const expires = Math.floor(Date.now() / 1000) + EMBED_TOKEN_TTL_SECONDS;
                const token = createHash('sha256').update(tokenKey + videoId + expires).digest('hex');
                url.searchParams.set('token', token);
                url.searchParams.set('expires', String(expires));
            }
            return url.toString();
        };

        const modules = (course.modules || []).map((m: any) => ({
            _id: m._id,
            title: m.title,
            order: m.order,
            videos: (m.videos || [])
                // Only published lessons, on both submission paths; anything else renders nothing.
                .filter((v: any) => isLessonPublished(v))
                .map((v: any) => {
                    const isYoutube = v.videoType === 'youtube';
                    return {
                        _id: v._id,
                        title: v.title,
                        order: v.order,
                        duration: v.duration,
                        isFreePreview: v.isFreePreview,
                        videoType: isYoutube ? 'youtube' : 'upload',
                        youtubeUrl: isYoutube ? v.youtubeUrl || v.url || null : null,
                        youtubeVideoId: isYoutube ? v.youtubeVideoId || parseYoutubeVideoId(v.youtubeUrl || v.url || '') : null,
                        embedUrl: isYoutube ? null : embedUrlFor(v.bunnyVideoId),
                        transcript: v.transcript,
                    };
                }),
        }));

        return NextResponse.json(
            {
                success: true,
                data: {
                    course: {
                        _id: course._id,
                        title: course.title,
                        courseType: course.courseType,
                        liveSession: course.liveSession ?? null,
                        modules,
                    },
                },
            },
            { headers: { 'Cache-Control': 'private, no-store' } }
        );
    } catch (e: any) {
        console.error('Get course content error:', e);
        return error(500, 'Failed to load course content', 'FETCH_ERROR');
    }
}

function error(status: number, message: string, code: string) {
    return NextResponse.json({ success: false, error: { message, code } }, { status });
}
