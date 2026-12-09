import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import Job, { JobStatus } from '@/models/Job';
import { Types } from 'mongoose';
import { requireRole, resolveMongoUser } from '@/lib/viewer';
import { COMPANY_ROLES } from '@/lib/roles';

/**
 * GET /api/jobs/[id]
 * Get a single job by ID
 */
// access: public: published job detail
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await connectDB();

        const { id } = await params;

        // SECURITY: Do NOT populate applicants in public endpoint
        // Applicant data contains sensitive PII (emails, CVs, cover letters)
        // Only job owner should access via /api/jobs/[id]/applicants
        if (!Types.ObjectId.isValid(id)) {
            return NextResponse.json(
                { success: false, error: { message: 'Job not found', code: 'NOT_FOUND' } },
                { status: 404 }
            );
        }

        // Only published jobs are public.
        const job = await Job.findOne({ _id: id, status: JobStatus.PUBLISHED })
            .populate('companyId', '_id name profile.companyName profile.companyLogo')
            .select('-applicants -__v') // Explicitly exclude applicants array
            .lean();

        if (!job) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Job not found',
                        code: 'NOT_FOUND',
                    },
                },
                { status: 404 }
            );
        }

        return NextResponse.json({
            success: true,
            data: { job },
        });
    } catch (error: any) {
        console.error('Get job error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to fetch job',
                    code: 'FETCH_ERROR',
                },
            },
            { status: 500 }
        );
    }
}

/**
 * PATCH /api/jobs/[id]
 * Update a job (Company owner only)
 */
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { viewer, errorResponse } = await requireRole(COMPANY_ROLES);
        if (errorResponse) return errorResponse;

        await connectDB();
        const mongoUser = await resolveMongoUser(viewer);

        const { id } = await params;

        const job = await Job.findById(id);

        if (!job) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Job not found',
                        code: 'NOT_FOUND',
                    },
                },
                { status: 404 }
            );
        }

        // Check ownership
        const ownerId = (mongoUser?._id ?? viewer.userId).toString();
        if (viewer.role !== 'admin' && job.companyId.toString() !== ownerId) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'You can only edit your own jobs',
                        code: 'FORBIDDEN',
                    },
                },
                { status: 403 }
            );
        }

        const body = await request.json();
        const updatedJob = await Job.findByIdAndUpdate(id, body, {
            new: true,
            runValidators: true,
        }).populate('companyId', 'name email profile');

        return NextResponse.json({
            success: true,
            data: { job: updatedJob },
        });
    } catch (error: any) {
        console.error('Update job error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to update job',
                    code: 'UPDATE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}

/**
 * DELETE /api/jobs/[id]
 * Delete a job (Company owner or Admin only)
 */
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { viewer, errorResponse } = await requireRole(COMPANY_ROLES);
        if (errorResponse) return errorResponse;

        await connectDB();
        const mongoUser = await resolveMongoUser(viewer);

        const { id } = await params;

        const job = await Job.findById(id);

        if (!job) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Job not found',
                        code: 'NOT_FOUND',
                    },
                },
                { status: 404 }
            );
        }

        // Check ownership or admin
        const ownerId = (mongoUser?._id ?? viewer.userId).toString();
        if (
            viewer.role !== 'admin' &&
            job.companyId.toString() !== ownerId
        ) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'You can only delete your own jobs',
                        code: 'FORBIDDEN',
                    },
                },
                { status: 403 }
            );
        }

        await Job.findByIdAndDelete(id);

        return NextResponse.json({
            success: true,
            data: { message: 'Job deleted successfully' },
        });
    } catch (error: any) {
        console.error('Delete job error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to delete job',
                    code: 'DELETE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
