import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { connectDB } from '@/lib/db';
import User from '@/models/User';
import Enrollment from '@/models/Enrollment';
import Order from '@/models/Order';
import '@/models/Course';

/**
 * GET /api/admin/support/lookup?email=...
 * Read-only support view of one account: the account, its enrollments and its orders.
 * Needs users.read, enrollments.read and orders.read (support_admin or admin).
 * Nothing here writes, and payment references (transfer numbers, Paymob ids) are left out.
 */
export async function GET(request: NextRequest) {
    try {
        const { errorResponse } = await requirePermission(['users.read', 'enrollments.read', 'orders.read']);
        if (errorResponse) return errorResponse;

        const email = (request.nextUrl.searchParams.get('email') ?? '').trim().toLowerCase();
        if (!email || email.length > 254 || !email.includes('@')) {
            return NextResponse.json(
                { success: false, error: { message: 'Enter an email address', code: 'BAD_REQUEST' } },
                { status: 400 }
            );
        }

        await connectDB();
        const user: any = await User.findOne({ email }).select('name email role isActive createdAt').lean();
        if (!user) return NextResponse.json({ success: true, data: { user: null, enrollments: [], orders: [] } });

        const userId = String(user._id);
        const [enrollments, orders] = await Promise.all([
            Enrollment.find({ userId })
                .select('courseId paymentStatus enrolledAt progress')
                .populate('courseId', 'title isFree')
                .sort({ enrolledAt: -1 })
                .limit(100)
                .lean(),
            Order.find({ userId })
                .select('courseId amount currency status paymentMethod rejectionReason reviewedAt createdAt')
                .populate('courseId', 'title')
                .sort({ createdAt: -1 })
                .limit(100)
                .lean(),
        ]);

        return NextResponse.json({
            success: true,
            data: {
                user: {
                    id: userId,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    isActive: user.isActive !== false,
                    createdAt: user.createdAt,
                },
                enrollments: enrollments.map((e: any) => ({
                    id: String(e._id),
                    course: e.courseId?.title ?? 'Deleted course',
                    paymentStatus: e.paymentStatus,
                    enrolledAt: e.enrolledAt,
                    lessonsWatched: Array.isArray(e.progress) ? e.progress.length : 0,
                })),
                orders: orders.map((o: any) => ({
                    id: String(o._id),
                    course: o.courseId?.title ?? 'Deleted course',
                    amount: o.amount,
                    currency: o.currency,
                    status: o.status,
                    paymentMethod: o.paymentMethod,
                    rejectionReason: o.rejectionReason ?? null,
                    reviewedAt: o.reviewedAt ?? null,
                    createdAt: o.createdAt,
                })),
            },
        });
    } catch (error) {
        console.error('❌ Support lookup error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Lookup failed', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
