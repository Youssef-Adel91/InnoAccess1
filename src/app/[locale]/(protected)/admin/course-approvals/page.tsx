import { checkPagePermission } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { NoPermission } from '@/components/admin/NoPermission';
import React from 'react';
import { connectDB } from '@/lib/db';
import Course, { CourseStatus } from '@/models/Course';
import CourseApprovalClient from './CourseApprovalClient';

/** Never cache — always show the real-time pending queue */
export const dynamic = 'force-dynamic';

export default async function AdminCourseApprovalsPage({ params }: { params: Promise<{ locale: string }> }) {
    // Layouts don't stop a page from rendering, so the page checks too.
    const { viewer, allowed } = await checkPagePermission('courses.review', (await params).locale);
    if (!allowed) return <NoPermission />;
    // Paid courses carry a payment contract: only full admins see them here.
    const paidToo = hasPermission(viewer.permissions, 'courses.review_paid');

    await connectDB();

    // Fetch courses pending approval — status is the canonical field, no isPublished filter
    const coursesDoc = await Course.find({ status: CourseStatus.PENDING_APPROVAL, ...(paidToo ? {} : { isFree: true }) })
        .sort({ createdAt: 1 })
        .lean();

    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    const trainerIds = Array.from(new Set(coursesDoc.map((c: any) => c.trainerId).filter(Boolean)));
    const users = trainerIds.length > 0 ? await client.users.getUserList({ userId: trainerIds }) : { data: [] };
    const userMap = new Map(users.data.map(u => [u.id, u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : (u.firstName || 'Unknown Trainer')]));

    const courses = coursesDoc.map((course: any) => ({
        _id:         course._id.toString(),
        title:       course.title,
        trainerName: course.trainerId ? userMap.get(course.trainerId) || 'Unknown Trainer' : 'Unknown Trainer',
        createdAt:   course.createdAt.toISOString(),
    }));

    return (
        <div className="min-h-screen bg-gray-50 py-8">
            <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
                <div className="mb-8">
                    <h1 className="text-3xl font-bold text-gray-900">Course Approvals</h1>
                    <p className="mt-2 text-gray-600">
                        موافقات الكورسات — Review and publish trainer-submitted courses.
                    </p>
                </div>
                <CourseApprovalClient courses={courses} />
            </div>
        </div>
    );
}
