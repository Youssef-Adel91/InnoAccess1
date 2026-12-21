import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { connectDB } from '@/lib/db';
import Course, { CourseStatus, ICourseContract, getPublishBlocker } from '@/models/Course';
import { Types } from 'mongoose';

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { viewer, errorResponse } = await requirePermission('courses.review');
        if (errorResponse) return errorResponse;

        const { id } = await params;
        if (!Types.ObjectId.isValid(id)) {
            return NextResponse.json({ error: 'Invalid course ID' }, { status: 400 });
        }

        const body = await request.json();
        const { paymentType, commissionRate, durationMonths } = body;

        if (!['COMMISSION', 'CASH'].includes(paymentType)) {
            return NextResponse.json({ error: 'Invalid payment type' }, { status: 400 });
        }

        await connectDB();

        const course = await Course.findById(id);
        if (!course) {
            return NextResponse.json({ error: 'Course not found' }, { status: 404 });
        }

        // Paid courses carry a payment contract: full admins only.
        if (!course.isFree && !hasPermission(viewer.permissions, 'courses.review_paid')) {
            return NextResponse.json({ error: 'Only a full admin can review paid courses' }, { status: 403 });
        }

        if (course.status !== CourseStatus.PENDING_APPROVAL) {
            return NextResponse.json({ error: 'Course is not pending approval' }, { status: 400 });
        }

        const blocker = getPublishBlocker(course, { requireApproved: true });
        if (blocker) {
            return NextResponse.json({ error: blocker }, { status: 400 });
        }

        const now = new Date();
        const contract: ICourseContract = {
            paymentType,
        };

        if (paymentType === 'COMMISSION') {
            if (typeof commissionRate !== 'number' || commissionRate < 0 || commissionRate > 1) {
                return NextResponse.json({ error: 'Invalid commission rate (must be 0–1)' }, { status: 400 });
            }

            contract.commissionRate = commissionRate;
            contract.startDate      = now;

            if (durationMonths === null) {
                // Lifetime contract — no expiry date
                contract.durationMonths = undefined;
                contract.endDate        = undefined;
            } else {
                if (typeof durationMonths !== 'number' || durationMonths <= 0) {
                    return NextResponse.json({ error: 'Invalid duration months (must be > 0 or null for lifetime)' }, { status: 400 });
                }
                contract.durationMonths = durationMonths;
                const endDate = new Date(now);
                endDate.setMonth(endDate.getMonth() + durationMonths);
                contract.endDate = endDate;
            }
        } else if (paymentType === 'CASH') {
            contract.commissionRate = 0;
            contract.startDate      = now;
            contract.durationMonths = undefined;
            contract.endDate        = undefined;
        }

        course.status = CourseStatus.PUBLISHED;
        course.isPublished = true;
        course.contract = contract;

        await course.save();

        return NextResponse.json({ success: true, course });
    } catch (error: any) {
        console.error('Course approval error:', error);
        return NextResponse.json(
            { error: error.message || 'Internal server error' },
            { status: 500 }
        );
    }
}
