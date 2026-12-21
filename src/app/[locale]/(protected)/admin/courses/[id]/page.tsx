import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';
import { getTranslations } from 'next-intl/server';
import { connectDB } from '@/lib/db';
import Course from '@/models/Course';
import Enrollment from '@/models/Enrollment';
import { UserRole } from '@/models/User';
import { Link, redirect } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { currentUser } from '@clerk/nextjs/server';
import { ChevronLeft, Users, Calendar, Mail, GraduationCap } from 'lucide-react';
import { Types } from 'mongoose';

export const dynamic = 'force-dynamic';

export default async function AdminCourseAnalyticsPage({ params }: { params: { id: string, locale: string } }) {
    // Layouts don't stop a page from rendering, so the page checks too (a trainer admin lands here).
    const { allowed } = await checkPagePermission('courses.read', (await params).locale);
    if (!allowed) return <NoPermission />;
    const t = await getTranslations('AdminCourseDetails');
    const user = await currentUser();


    if (!Types.ObjectId.isValid(params.id)) {
        notFound();
    }

    await connectDB();

    // 1. Fetch Course with Trainer details
    const course = await Course.findById(params.id)
        .lean() as any;

    if (!course) {
        notFound();
    }

    // 2. Fetch Enrollments with User details
    const enrollments = await Enrollment.find({ courseId: course._id })
        .sort({ enrolledAt: -1 })
        .lean() as any[];

    // 3. Fetch users from Clerk
    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    
    // Collect all user IDs (trainer + students)
    const allUserIds = new Set<string>();
    if (course.trainerId && typeof course.trainerId === 'string') allUserIds.add(course.trainerId);
    enrollments.forEach(e => {
        if (e.userId && typeof e.userId === 'string') allUserIds.add(e.userId);
    });
    
    const userIdsArray = Array.from(allUserIds);
    const users = userIdsArray.length > 0 ? await client.users.getUserList({ userId: userIdsArray }) : { data: [] };
    const userMap = new Map(users.data.map(u => [u.id, { _id: u.id, name: (u.firstName && u.lastName) ? `${u.firstName} ${u.lastName}` : (u.firstName || 'Unknown User'), email: u.emailAddresses[0]?.emailAddress || '' }]));
    
    if (course.trainerId && typeof course.trainerId === 'string') {
        course.trainerId = userMap.get(course.trainerId) || { _id: course.trainerId, name: 'Unknown Trainer', email: '' };
    }
    
    enrollments.forEach(e => {
        if (e.userId && typeof e.userId === 'string') {
            e.userId = userMap.get(e.userId) || { _id: e.userId, name: 'Unknown User', email: '' };
        }
    });

    return (
        <main className="min-h-screen bg-gray-50 py-8">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
                
                {/* Header Navigation */}
                <Link
                    href="/admin/courses"
                    className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 transition-colors"
                >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    {t('backToCourses')}
                </Link>

                {/* Course Overview Header */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 lg:p-8 flex flex-col md:flex-row md:items-start md:justify-between gap-6">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 mb-2">{course.title}</h1>
                        <div className="flex items-center gap-3 text-sm text-gray-600 mb-4">
                            <span className="flex items-center gap-1">
                                <GraduationCap className="h-4 w-4 text-blue-600" />
                                {t('trainer')}: <span className="font-medium text-gray-900">{course.trainerId?.name || t('unknownTrainer')}</span>
                            </span>
                            <span className="text-gray-300">•</span>
                            {/* 4-state status badge — canonical status enum with isPublished fallback */}
                            {(() => {
                                type S = 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED' | 'REJECTED';
                                const s: S = course.status ?? (course.isPublished ? 'PUBLISHED' : 'DRAFT');
                                const cfg: Record<S, { label: string; cls: string }> = {
                                    PUBLISHED:        { label: t('statusPublished'),    cls: 'bg-green-50 text-green-700 border-green-200' },
                                    PENDING_APPROVAL: { label: 'Pending Approval',      cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                                    DRAFT:            { label: t('statusDraft'),        cls: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
                                    REJECTED:         { label: 'Rejected',              cls: 'bg-red-50 text-red-700 border-red-200' },
                                };
                                const { label, cls } = cfg[s] ?? cfg.DRAFT;
                                return (
                                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
                                        {label}
                                    </span>
                                );
                            })()}
                        </div>
                    </div>

                    {/* Stats Card */}
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-6 min-w-[240px] flex items-center justify-between">
                        <div>
                            <p className="text-sm font-medium text-blue-800 mb-1">{t('totalEnrolled')}</p>
                            <p className="text-3xl font-bold text-blue-900">{course.enrollmentCount}</p>
                        </div>
                        <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600">
                            <Users className="h-6 w-6" />
                        </div>
                    </div>
                </div>

                {/* Trainees List Table */}
                <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
                    <div className="px-6 py-5 border-b border-gray-200 bg-gray-50/50">
                        <h3 className="text-lg font-semibold text-gray-900">{t('traineesList')}</h3>
                    </div>

                    {enrollments.length === 0 ? (
                        <div className="text-center py-16">
                            <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                            <p className="text-gray-500">{t('noTrainees')}</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50 border-b border-gray-200 text-sm text-gray-500">
                                        <th className="px-6 py-4 font-medium">{t('name')}</th>
                                        <th className="px-6 py-4 font-medium">{t('email')}</th>
                                        <th className="px-6 py-4 font-medium text-right">{t('enrolledDate')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-sm">
                                    {enrollments.map((enrollment) => (
                                        <tr key={enrollment._id.toString()} className="hover:bg-gray-50 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="font-medium text-gray-900">{enrollment.userId?.name || t('unknownUser')}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center text-gray-600 gap-1.5">
                                                    <Mail className="h-3.5 w-3.5 text-gray-400" />
                                                    {enrollment.userId?.email || 'N/A'}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex items-center justify-end text-gray-500 gap-1.5">
                                                    <Calendar className="h-3.5 w-3.5" />
                                                    {new Date(enrollment.enrolledAt).toLocaleDateString()}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </main>
    );
}
