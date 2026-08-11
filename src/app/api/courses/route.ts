import { clerkClient } from '@clerk/nextjs/server';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import '@/models/Category';
import '@/models/User';
import { authOptions } from '@/lib/auth';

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
    let lastError: any;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            // Retry connection with exponential backoff
            if (attempt > 1) {
                const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000);
                console.log(`🔄 Retry attempt ${attempt}/${maxRetries} after ${delay}ms`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }

            await connectDB();

            const { searchParams } = new URL(request.url);
            const search = searchParams.get('search');
            const category = searchParams.get('category');
            const page = parseInt(searchParams.get('page') || '1');
            const limit = parseInt(searchParams.get('limit') || '12');

            const session = await getServerSession(authOptions);
            const userRole = session?.user?.role || 'user';

            // ── Base query ────────────────────────────────────────────────────
            // After the sync-course-status migration both fields are always in
            // sync, but we keep isPublished as a defensive double-lock.
            const query: any = {
                status:      'PUBLISHED',
                isPublished: true,
                // Defensive guard: never surface soft-deleted courses.
                // Legacy courses that predate this field will have it undefined,
                // which correctly evaluates to "not equal to true".
                isDeleted: { $ne: true },
            };

            const andClauses: any[] = [];

            // ── Role filter ───────────────────────────────────────────────────
            // Courses are visible if:
            //   a) allowedRoles does not exist on the document (legacy course, open to all), OR
            //   b) allowedRoles is an empty array (explicitly open to all), OR
            //   c) allowedRoles explicitly contains the current user's role.
            //
            // NOTE: { $size: 0 } does NOT match a missing field — that case is
            // handled separately by { $exists: false }. Both are needed.
            if (userRole !== 'admin') {
                andClauses.push({
                    $or: [
                        { allowedRoles: { $exists: false } },  // field absent → open to all
                        { allowedRoles: { $size: 0 } },        // empty array  → open to all
                        { allowedRoles: userRole },             // role explicitly allowed
                    ],
                });
            }

            if (search) {
                andClauses.push({
                    $or: [
                        { title:       { $regex: search, $options: 'i' } },
                        { description: { $regex: search, $options: 'i' } },
                    ],
                });
            }

            // Only attach $and when there are real clauses to avoid a MongoDB
            // error on an empty $and array.
            if (andClauses.length > 0) {
                query.$and = andClauses;
            }

            // Special handling for Zoom Meetings category (shows all LIVE courses)
            if (category && category !== 'all') {
                // Check if this is the Zoom Meetings category by ID
                const Category = (await import('@/models/Category')).default;
                const zoomCategory = await Category.findOne({ slug: 'zoom-meetings' });

                if (zoomCategory && category === zoomCategory._id.toString()) {
                    // Filter by courseType instead of categoryId
                    query.courseType = 'LIVE';
                } else {
                    // Normal category filter
                    query.categoryId = category;
                }
            }

            // Get courses with pagination
            const courses = await Course.find(query)
                .populate('categoryId', 'name slug')
                
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean();

            
            const client = await clerkClient();
            const trainerIds = Array.from(new Set(courses.map((c: any) => c.trainerId).filter(Boolean)));
            const users = trainerIds.length > 0 ? await client.users.getUserList({ userId: trainerIds as string[] }) : { data: [] };
            const userMap = new Map(users.data.map(u => [u.id, { _id: u.id, name: (u.firstName && u.lastName) ? `${u.firstName} ${u.lastName}` : (u.firstName || 'Unknown Trainer'), email: u.emailAddresses[0]?.emailAddress || '' }]));
            
            courses.forEach((c: any) => {
                if (c.trainerId && typeof c.trainerId === 'string') {
                    c.trainerId = userMap.get(c.trainerId) || { _id: c.trainerId, name: 'Unknown Trainer', email: '' };
                }
            });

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
            lastError = error;
            console.error(`❌ Attempt ${attempt}/${maxRetries} failed:`, error.message);

            // If this is not the last attempt, continue to retry
            if (attempt < maxRetries) {
                continue;
            }

            // Last attempt failed, return error
            console.error('❌ All retry attempts failed:', error);
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Failed to fetch courses. Please try again.',
                        code: 'FETCH_ERROR',
                        details: process.env.NODE_ENV === 'development' ? error.message : undefined,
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
