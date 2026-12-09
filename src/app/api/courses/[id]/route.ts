import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import Enrollment from '@/models/Enrollment';
import { authOptions } from '@/lib/auth';
import { Types } from 'mongoose';
import { getViewer, courseAudienceRole } from '@/lib/viewer';
import {
    PUBLISHED_COURSE_FILTER,
    PUBLIC_COURSE_DETAIL_PROJECTION,
    PUBLIC_CATEGORY_SELECT,
    allowedRolesClause,
    attachPublicTrainers,
} from '@/lib/publicCourse';

/**
 * GET /api/courses/[id]
 * Public course page data: an explicit allowlist of outline fields.
 *
 * Lesson sources (video ids, links, transcripts), live-session links and all
 * commercial data are never part of this response. Enrolled students, the
 * owner and admins get playable content from GET /api/courses/[id]/content.
 */
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;

        if (!Types.ObjectId.isValid(id)) {
            return notFound();
        }

        await connectDB();

        const viewer = await getViewer();
        const audience = courseAudienceRole(viewer);
        const courseId = new Types.ObjectId(id);

        // Published, not deleted, and open to this viewer's role: all in the query.
        const publicMatch: any = { _id: courseId, ...PUBLISHED_COURSE_FILTER };
        if (audience !== 'admin') {
            Object.assign(publicMatch, allowedRolesClause(audience));
        }

        let [row] = await Course.aggregate([
            { $match: publicMatch },
            { $project: PUBLIC_COURSE_DETAIL_PROJECTION },
        ]);

        // The owner and admins may preview their own unpublished course,
        // still through the same public projection.
        if (!row && viewer) {
            const previewMatch: any = { _id: courseId, isDeleted: { $ne: true } };
            if (audience !== 'admin') previewMatch.trainerId = viewer.userId;
            [row] = await Course.aggregate([
                { $match: previewMatch },
                { $project: PUBLIC_COURSE_DETAIL_PROJECTION },
            ]);
        }

        if (!row) {
            return notFound();
        }

        await Course.populate(row, { path: 'categoryId', select: PUBLIC_CATEGORY_SELECT, options: { lean: true } });
        const [course] = await attachPublicTrainers([row]);

        return NextResponse.json({
            success: true,
            data: { course },
        });
    } catch (error: any) {
        console.error('Get course error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to fetch course',
                    code: 'FETCH_ERROR',
                },
            },
            { status: 500 }
        );
    }
}

function notFound() {
    return NextResponse.json(
        {
            success: false,
            error: {
                message: 'Course not found',
                code: 'NOT_FOUND',
            },
        },
        { status: 404 }
    );
}

/**
 * DELETE /api/courses/[id]
 * Permanently delete a course (Trainer or Company who owns it, or Admin)
 */
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);

        if (!session || !['trainer', 'company', 'admin'].includes(session.user.role)) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Unauthorized - must be a trainer, company, or admin',
                        code: 'UNAUTHORIZED',
                    },
                },
                { status: 403 }
            );
        }

        await connectDB();

        const { id } = await params;

        // Find the course
        const course = await Course.findById(id);

        if (!course) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Course not found',
                        code: 'NOT_FOUND',
                    },
                },
                { status: 404 }
            );
        }

        // Verify ownership
        if (course.trainerId.toString() !== session.user.id) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'You can only delete your own courses',
                        code: 'FORBIDDEN',
                    },
                },
                { status: 403 }
            );
        }

        // Check for active enrollments
        const enrollmentCount = await Enrollment.countDocuments({ courseId: id });

        if (enrollmentCount > 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: `Cannot delete course with ${enrollmentCount} enrolled student(s). Please unpublish instead.`,
                        code: 'HAS_ENROLLMENTS',
                    },
                },
                { status: 400 }
            );
        }

        // Delete the course
        await Course.findByIdAndDelete(id);

        console.log(`✅ Course deleted: ${course.title} (${id})`);

        return NextResponse.json({
            success: true,
            data: {
                message: 'Course deleted successfully',
            },
        });
    } catch (error: any) {
        console.error('Delete course error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: error.message || 'Failed to delete course',
                    code: 'DELETE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
