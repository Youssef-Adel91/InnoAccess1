import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import Category from '@/models/Category';
import '@/models/User';
import { authOptions } from '@/lib/auth';
import { parsePagination, invalidPaginationResponse } from '@/lib/pagination';
import { getViewer, courseAudienceRole } from '@/lib/viewer';
import {
    PUBLISHED_COURSE_FILTER,
    PUBLIC_COURSE_LIST_PROJECTION,
    PUBLIC_CATEGORY_SELECT,
    allowedRolesClause,
    attachPublicTrainers,
} from '@/lib/publicCourse';

/**
 * Course Creation Schema
 */
const createCourseSchema = z.object({
    title: z.string().min(5).max(200),
    description: z.string().min(50).max(3000),
    category: z.string().min(1),
    price: z.number().min(0),
    thumbnail: z.string().url().optional(),
    modules: z.array(
        z.object({
            title: z.string(),
            description: z.string().optional(),
            videos: z.array(
                z.object({
                    title: z.string(),
                    url: z.string().url(),
                    transcript: z.string(),
                    duration: z.number(),
                    order: z.number(),
                })
            ),
            resources: z.array(z.string()).optional(),
            order: z.number(),
        })
    ).min(1),
});

/**
 * Force dynamic rendering — never serve a stale cached response.
 * This ensures every request hits MongoDB directly, which is critical
 * after data migrations (e.g. the sync-course-status endpoint).
 */
export const dynamic = 'force-dynamic';

/**
 * GET /api/courses
 * Get all published courses with filters
 * 
 * Includes retry logic for MongoDB cold starts in serverless environment
 */
export async function GET(request: NextRequest) {
    const maxRetries = 3;

    // ── Parse and bound the query string ─────────────────────────────────
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, 12);
    if (!pagination) return invalidPaginationResponse();
    const { page, limit, skip } = pagination;
    const search = searchParams.get('search')?.trim().slice(0, 100) || '';
    const category = searchParams.get('category');

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            // Retry connection with exponential backoff
            if (attempt > 1) {
                const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
                console.log(`🔄 Retry attempt ${attempt}/${maxRetries} after ${delay}ms`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }

            await connectDB();

            const viewer = await getViewer();
            const audience = courseAudienceRole(viewer);

            // ── Base query: published and not soft-deleted, enforced here ─────
            const query: any = { ...PUBLISHED_COURSE_FILTER };
            const andClauses: any[] = [];

            // Role filter (admins see every published course)
            if (audience !== 'admin') {
                andClauses.push(allowedRolesClause(audience));
            }

            if (search) {
                // Escape user input so it is matched literally, never as a pattern.
                const pattern = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                andClauses.push({
                    $or: [
                        { title:       { $regex: pattern, $options: 'i' } },
                        { description: { $regex: pattern, $options: 'i' } },
                    ],
                });
            }

            if (andClauses.length > 0) {
                query.$and = andClauses;
            }

            // Special handling for Zoom Meetings category (shows all LIVE courses)
            if (category && category !== 'all') {
                if (!Types.ObjectId.isValid(category)) {
                    return NextResponse.json({
                        success: true,
                        data: { courses: [], pagination: { currentPage: page, totalPages: 0, totalCourses: 0, limit } },
                    });
                }
                const zoomCategory = await Category.findOne({ slug: 'zoom-meetings' }).select('_id').lean();

                if (zoomCategory && category === String(zoomCategory._id)) {
                    query.courseType = 'LIVE';
                } else {
                    query.categoryId = new Types.ObjectId(category);
                }
            }

            // ── Explicit projection: only public fields leave the database ──
            const rows = await Course.aggregate([
                { $match: query },
                { $sort: { createdAt: -1 } },
                { $skip: skip },
                { $limit: limit },
                { $project: PUBLIC_COURSE_LIST_PROJECTION },
            ]);

            await Course.populate(rows, { path: 'categoryId', select: PUBLIC_CATEGORY_SELECT, options: { lean: true } });
            const courses = await attachPublicTrainers(rows);

            const total = await Course.countDocuments(query);

            return NextResponse.json({
                success: true,
                data: {
                    courses,
                    pagination: {
                        currentPage: page,
                        totalPages: Math.ceil(total / limit),
                        totalCourses: total,
                        limit,
                    },
                },
            });
        } catch (error: any) {
            console.error(`❌ Attempt ${attempt}/${maxRetries} failed:`, error.message);

            if (attempt < maxRetries) {
                continue;
            }

            console.error('❌ All retry attempts failed:', error);
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Failed to fetch courses. Please try again.',
                        code: 'FETCH_ERROR',
                    },
                },
                { status: 500 }
            );
        }
    }

    // Fallback (should never reach here)
    return NextResponse.json(
        {
            success: false,
            error: {
                message: 'Failed to fetch courses',
                code: 'FETCH_ERROR',
            },
        },
        { status: 500 }
    );
}

/**
 * POST /api/courses
 * Create a new course (Trainer only)
 */
export async function POST(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);

        if (!session) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Authentication required',
                        code: 'UNAUTHORIZED',
                    },
                },
                { status: 401 }
            );
        }

        if (session.user.role !== 'trainer' && session.user.role !== 'company') {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Only trainers and companies can create courses',
                        code: 'FORBIDDEN',
                    },
                },
                { status: 403 }
            );
        }

        const body = await request.json();
        const validationResult = createCourseSchema.safeParse(body);

        if (!validationResult.success) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: validationResult.error.errors[0].message,
                        code: 'VALIDATION_ERROR',
                    },
                },
                { status: 400 }
            );
        }

        await connectDB();

        const course = await Course.create({
            ...validationResult.data,
            trainerId: session.user.id,
            isPublished: false, // Draft by default
        });

        await course;

        return NextResponse.json(
            {
                success: true,
                data: {
                    course,
                    message: 'Course created successfully!',
                },
            },
            { status: 201 }
        );
    } catch (error: any) {
        console.error('Create course error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: error.message || 'Failed to create course',
                    code: 'CREATE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
