import { NextResponse } from 'next/server';
import { currentUser } from '@clerk/nextjs/server';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import User from '@/models/User';

/**
 * GET /api/admin/pending-videos
 * Fetch all pending videos across all courses for admin review
 */
export async function GET() {
    try {
        const user = await currentUser();
        if (!user) {
            return NextResponse.json(
                { success: false, error: { message: 'Unauthorized - authentication required', code: 'UNAUTHORIZED' } },
                { status: 401 }
            );
        }

        let userRole = (user.publicMetadata?.role || user.unsafeMetadata?.role) as string | undefined;

        await connectDB();

        if (userRole !== 'admin') {
            const dbUser = await User.findOne({
                $or: [
                    { clerkId: user.id },
                    { email: user.emailAddresses[0]?.emailAddress?.toLowerCase() }
                ]
            }).lean();
            if (dbUser?.role === 'admin') {
                userRole = 'admin';
            }
        }

        if (userRole !== 'admin') {
            return NextResponse.json(
                { success: false, error: { message: 'Unauthorized - admin access required', code: 'UNAUTHORIZED' } },
                { status: 403 }
            );
        }

        // Fetch all courses with their modules and videos
        const courses = await Course.find({ isDeleted: false })
            .lean() as any[];

        const { clerkClient } = await import('@clerk/nextjs/server');
        const client = await clerkClient();
        const trainerIds = Array.from(new Set(courses.map((c: any) => c.trainerId).filter(Boolean)));
        const users = trainerIds.length > 0 ? await client.users.getUserList({ userId: trainerIds as string[] }) : { data: [] };
        const userMap = new Map(users.data.map(u => [u.id, { _id: u.id, name: (u.firstName && u.lastName) ? `${u.firstName} ${u.lastName}` : (u.firstName || 'Unknown Trainer'), email: u.emailAddresses[0]?.emailAddress || '' }]));
        courses.forEach((c: any) => {
            if (c.trainerId && typeof c.trainerId === 'string') {
                c.trainerId = userMap.get(c.trainerId) || { _id: c.trainerId, name: 'Unknown Trainer', email: '' };
            }
        });

        // Extract all pending videos
        const pendingVideos: any[] = [];

        courses.forEach((course) => {
            course.modules.forEach((module: any, moduleIndex: number) => {
                module.videos.forEach((video: any, videoIndex: number) => {
                    if (video.status === 'pending') {
                        pendingVideos.push({
                            courseId: course._id,
                            courseTitle: course.title,
                            moduleIndex,
                            moduleTitle: module.title,
                            videoIndex,
                            videoId: video._id,
                            videoType: video.videoType,
                            bunnyVideoId: video.bunnyVideoId,
                            url: video.url,
                            youtubeUrl: video.youtubeUrl,
                            title: video.title,
                            duration: video.duration,
                            transcript: video.transcript,
                            uploadedBy: video.uploadedBy,
                            uploadedAt: video.uploadedAt,
                            trainerId: course.trainerId._id,
                            trainerName: (course.trainerId as any).name,
                            trainerEmail: (course.trainerId as any).email,
                        });
                    }
                });
            });
        });

        // Sort by upload date (newest first)
        pendingVideos.sort((a, b) =>
            new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        );

        console.log(`✅ Found ${pendingVideos.length} pending videos`);

        return NextResponse.json({
            success: true,
            data: {
                videos: pendingVideos,
                count: pendingVideos.length,
                bunnyLibraryId: process.env.BUNNY_LIBRARY_ID || '581413',
            },
        });
    } catch (error: any) {
        console.error('❌ Fetch pending videos error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to fetch pending videos',
                    code: 'SERVER_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
