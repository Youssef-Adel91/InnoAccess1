import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/lib/db';
import Notification from '@/models/Notification';
import { requireViewer, resolveMongoUser, queryOwnerId } from '@/lib/viewer';

/**
 * PATCH /api/notifications/[id]/read
 * Mark a specific notification as read
 */
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { viewer, errorResponse } = await requireViewer();
        if (errorResponse) return errorResponse;

        await connectDB();
        const mongoUser = await resolveMongoUser(viewer);
        const targetUserId = queryOwnerId(mongoUser);

        const { id: notificationId } = await params;

        // Find the notification and verify ownership
        const notification = await Notification.findById(notificationId);

        if (!notification) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'Notification not found',
                        code: 'NOT_FOUND',
                    },
                },
                { status: 404 }
            );
        }

        // Verify that the notification belongs to the current user
        if (notification.userId.toString() !== targetUserId) {
            return NextResponse.json(
                {
                    success: false,
                    error: {
                        message: 'You do not have permission to modify this notification',
                        code: 'FORBIDDEN',
                    },
                },
                { status: 403 }
            );
        }

        // Mark as read
        notification.isRead = true;
        await notification.save();

        return NextResponse.json({
            success: true,
            data: {
                message: 'Notification marked as read',
                notification: {
                    id: notification._id,
                    isRead: notification.isRead,
                },
            },
        });
    } catch (error: any) {
        console.error('Mark notification as read error:', error);
        return NextResponse.json(
            {
                success: false,
                error: {
                    message: 'Failed to mark notification as read',
                    code: 'UPDATE_ERROR',
                },
            },
            { status: 500 }
        );
    }
}
