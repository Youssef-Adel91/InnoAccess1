import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@/lib/db';
import Job, { JobType, JobStatus } from '@/models/Job';
import '@/models/User';
import { parsePagination, invalidPaginationResponse } from '@/lib/pagination';
import { requireRole, resolveMongoUser } from '@/lib/viewer';
import { COMPANY_ROLES } from '@/lib/roles';

/**
 * Job Creation Schema
 */
const createJobSchema = z.object({
    title: z.string().min(5).max(200),
    description: z.string().min(50).max(5000),
    requirements: z.array(z.string()).min(1),
    salary: z.object({
        min: z.number().min(0),
        max: z.number().min(0),
        currency: z.string().default('EGP'),
    }),
    location: z.string().min(1),
    type: z.enum(['remote', 'onsite', 'hybrid']),
    accessibilityFeatures: z.array(z.string()).optional().default([]),
    expiresAt: z.string().optional(),
});

/**
 * GET /api/jobs
 * Get all jobs with optional filters
 */
// access: public: published job list
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const pagination = parsePagination(searchParams, 10);
        if (!pagination) return invalidPaginationResponse();
        const { page, limit, skip } = pagination;

        await connectDB();

        const search = searchParams.get('search');
        const location = searchParams.get('location');
        const type = searchParams.get('type');

        // Build query - only show published jobs to public
        const query: any = { status: JobStatus.PUBLISHED };

        if (search) {
            query.$or = [
                { title: { $regex: search, $options: 'i' } },
                { description: { $regex: search, $options: 'i' } },
            ];
        }

        if (location && location !== 'all') {
            query.location = { $regex: location, $options: 'i' };
        }

        if (type && type !== 'all') {
            query.type = type;
        }

        // Get jobs with pagination
        // Public listing: no applicants, no __v, and only the company's public
        // name and logo (never the account email or private profile fields).
        const jobs = await Job.find(query)
            .select('-applicants -__v')
            .populate('companyId', '_id name profile.companyName profile.companyLogo')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const total = await Job.countDocuments(query);

        return NextResponse.json({
            success: true,
            data: {
                jobs,
                pagination: {
                    currentPage: page,
                    totalPages: Math.ceil(total / limit),
                    totalJobs: total,
                    limit,
                },
            },
        });
    } catch (error: any) {
        console.error('Get jobs error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to fetch jobs',
                    code: 'FETCH_ERROR',
                },
            },
            { status: 500 }
        );
    }
}

/**
 * POST /api/jobs
 * Create a new job (Company only)
 */
export async function POST(request: NextRequest) {
    try {
        const { viewer, errorResponse } = await requireRole(COMPANY_ROLES);
        if (errorResponse) return errorResponse;

        await connectDB();
        const mongoUser = await resolveMongoUser(viewer);
        if (!mongoUser || (viewer.role === 'company' && !mongoUser.isApproved)) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Your company account is pending approval',
                        code: 'PENDING_APPROVAL',
                    },
                },
                { status: 403 }
            );
        }

        // Parse and validate request body
        const body = await request.json();
        const validationResult = createJobSchema.safeParse(body);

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

        const jobData = validationResult.data;

        // Create job
        const job = await Job.create({
            ...jobData,
            companyId: mongoUser._id,
            status: JobStatus.PUBLISHED,
        });

        // Populate company info
        await job.populate('companyId', 'name email profile');

        return NextResponse.json(
            {
                success: true,
                data: {
                    job,
                    message: 'Job posted successfully!',
                },
            },
            { status: 201 }
        );
    } catch (error: any) {
        console.error('Create job error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: error.message || 'Failed to create job',
                    code: 'CREATE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
