import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/viewer';
import { ADMIN_ONLY } from '@/lib/roles';
import { connectDB } from '@/lib/db';
import Order, { OrderStatus } from '@/models/Order';
import User from '@/models/User';

/**
 * GET /api/admin/orders/revert-status
 *
 * Temporary one-time-use admin route to revert specific completed orders
 * back to PENDING status so they can be re-approved via the new commission system.
 */
export async function GET(req: NextRequest) {
    try {
        const { viewer, errorResponse } = await requireRole(ADMIN_ONLY);
        if (errorResponse) return errorResponse;
        await connectDB();

        const targetIds = [
            '6a6bd20bd7e79ffef95e9cb0',
            '6a6bc3d19d666d88d56abee8',
        ];

        const updateResult = await Order.updateMany(
            { _id: { $in: targetIds } },
            { $set: { status: OrderStatus.PENDING } }
        );

        return NextResponse.json({
            success: true,
            message: `Reverted ${updateResult.modifiedCount} order(s) back to PENDING status.`,
            modifiedCount: updateResult.modifiedCount,
            targetIds,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Failed to revert order status';
        console.error('❌ Error reverting orders:', error);
        return NextResponse.json(
            { success: false, error: { message, code: 'REVERT_ERROR' } },
            { status: 500 }
        );
    }
}
