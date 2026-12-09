import { Types } from 'mongoose';
import Enrollment from '@/models/Enrollment';
import Order, { OrderStatus } from '@/models/Order';

/**
 * Does one of these user keys hold an ACTIVE enrollment in the course?
 *
 * - Free course: any enrollment counts.
 * - Paid course: the enrollment must point at an order for this course that is
 *   COMPLETED (approved or paid). An enrollment whose order was reverted or
 *   rejected, or that has no order at all, gives no access to paid lessons.
 *
 * `userKeys` are the ids an enrollment may be stored under (Mongo User _id,
 * Clerk id). Enrollment.userId is a string.
 */
export async function hasActiveEnrollment(
    userKeys: string[],
    course: { _id: unknown; isFree?: boolean }
): Promise<boolean> {
    const keys = userKeys.filter(Boolean).map(String);
    if (keys.length === 0) return false;

    const enrollment = (await Enrollment.findOne({ userId: { $in: keys }, courseId: course._id })
        .select('orderId')
        .lean()) as { orderId?: Types.ObjectId } | null;
    if (!enrollment) return false;
    if (course.isFree) return true;
    if (!enrollment.orderId) return false;

    return !!(await Order.exists({
        _id: enrollment.orderId,
        courseId: course._id,
        status: OrderStatus.COMPLETED,
    }));
}
