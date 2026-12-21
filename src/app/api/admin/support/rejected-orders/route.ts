import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { connectDB } from '@/lib/db';
import Order, { OrderStatus } from '@/models/Order';
import User from '@/models/User';
import '@/models/Course';

/**
 * GET /api/admin/support/rejected-orders
 * Read-only: the 50 most recent rejected orders, for refund questions.
 * Needs users.read, enrollments.read and orders.read (support_admin or admin).
 */
export async function GET() {
    try {
        const { errorResponse } = await requirePermission(['users.read', 'enrollments.read', 'orders.read']);
        if (errorResponse) return errorResponse;
        await connectDB();

        const orders = await Order.find({ status: OrderStatus.REJECTED })
            .select('userId courseId amount currency paymentMethod rejectionReason reviewedAt createdAt')
            .populate('courseId', 'title')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();

        const users = await User.find({ _id: { $in: [...new Set(orders.map((o: any) => o.userId))] } })
            .select('name email')
            .lean();
        const byId = new Map(users.map((u: any) => [String(u._id), u]));

        return NextResponse.json({
            success: true,
            data: {
                orders: orders.map((o: any) => ({
                    id: String(o._id),
                    user: byId.get(o.userId)?.name ?? 'Deleted account',
                    email: byId.get(o.userId)?.email ?? null,
                    course: o.courseId?.title ?? 'Deleted course',
                    amount: o.amount,
                    currency: o.currency,
                    paymentMethod: o.paymentMethod,
                    rejectionReason: o.rejectionReason ?? null,
                    createdAt: o.createdAt,
                })),
            },
        });
    } catch (error) {
        console.error('❌ Rejected orders error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Failed to load rejected orders', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
