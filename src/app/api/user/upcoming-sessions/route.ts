import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import Enrollment from '@/models/Enrollment';
import Course from '@/models/Course';
import { requireRole, resolveMongoUser, queryOwnerId } from '@/lib/viewer';
import { STUDENT_ROLES } from '@/lib/roles';

/**
 * GET /api/user/upcoming-sessions
 * Get user's upcoming live workshop sessions (within next 24 hours)
 */
export async function GET(request: NextRequest) {
    try {
        const { viewer, errorResponse } = await requireRole(STUDENT_ROLES);
        if (errorResponse) return errorResponse;

        await connectDB();
        const mongoUser = await resolveMongoUser(viewer);
        const targetUserId = queryOwnerId(mongoUser);

        // Get user's enrollments
        const enrollments = await Enrollment.find({ userId: targetUserId })
            .populate('courseId')
            .lean();

        // Filter for LIVE courses with sessions in the next 24 hours (and not ended)
        const now = new Date();
        const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

        const upcomingSessions = enrollments
            .map((enrollment: any) => enrollment.courseId)
            .filter((course: any) => {
                if (!course || course.courseType !== 'LIVE') return false;
                if (!course.liveSession?.startDate) return false;

                const sessionStart = new Date(course.liveSession.startDate);
                const sessionEnd = new Date(
                    sessionStart.getTime() + course.liveSession.durationMinutes * 60000
                );

                // Session must not be ended and must start within 24 hours
                return sessionEnd > now && sessionStart <= in24Hours;
            })
            .sort((a: any, b: any) => {
                // Sort by start date (soonest first)
                return new Date(a.liveSession.startDate).getTime() - new Date(b.liveSession.startDate).getTime();
            });

        return NextResponse.json({
            success: true,
            data: {
                sessions: upcomingSessions,
                count: upcomingSessions.length,
            },
        });
    } catch (error: any) {
        console.error('Get upcoming sessions error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to fetch upcoming sessions',
                    code: 'FETCH_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
