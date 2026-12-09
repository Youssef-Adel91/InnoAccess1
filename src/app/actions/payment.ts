'use server';

import { currentUser } from '@clerk/nextjs/server';
import { assertRole } from '@/lib/viewer';
import { ADMIN_ONLY } from '@/lib/roles';
import User from '@/models/User';
import { connectDB } from '@/lib/db';

async function getAuthenticatedUser() {
    const clerkUser = await currentUser();
    if (!clerkUser) return null;
    await connectDB();
    const email = clerkUser.emailAddresses[0]?.emailAddress?.toLowerCase().trim();
    if (!email) return null;
    const mongoUser = await User.findOne({ email });
    return mongoUser;
}
import Order, { OrderStatus, PaymentMethod } from '@/models/Order';
import Course from '@/models/Course';
import Enrollment from '@/models/Enrollment';
import { put } from '@vercel/blob';
import { Types } from 'mongoose';
import { initiateCardPayment, initiateWalletPayment, BillingData } from '@/lib/paymob';
import { CURRENCY } from '@/lib/payment-constants';
import { sendEmail } from '@/lib/mail';
import { cookies } from 'next/headers';
import { createNotification } from '@/lib/notifications';
import { NotificationType } from '@/models/Notification';
import { attributeAffiliateCommission } from '@/lib/affiliateUtils';
import { executeRevenueSplit } from '@/lib/revenueSplitEngine';

/**
 * Submit manual payment with receipt screenshot
 */
export async function submitManualPayment(courseId: string, formData: FormData) {
    try {
        const user = await getAuthenticatedUser();

        if (!user) {
            throw new Error('You must be logged in');
        }

        await connectDB();

        // Get course
        const course = await Course.findById(courseId);
        if (!course) {
            throw new Error('Course not found');
        }

        if (course.isFree) {
            throw new Error('This course is free, no payment required');
        }

        // Check if already enrolled
        const existingEnrollment = await Enrollment.findOne({
            userId: user._id,
            courseId: courseId,
        });

        if (existingEnrollment) {
            throw new Error('You are already enrolled in this course');
        }

        // Check for pending order
        const pendingOrder = await Order.findOne({
            userId: user._id,
            courseId: courseId,
            status: OrderStatus.PENDING,
        });

        if (pendingOrder) {
            throw new Error('You already have a pending payment for this course');
        }

        // Get receipt file
        const receiptFile = formData.get('receipt') as File;
        if (!receiptFile) {
            throw new Error('Receipt screenshot is required');
        }

        // Validate file
        if (!receiptFile.type.startsWith('image/')) {
            throw new Error('Receipt must be an image file');
        }

        const maxSize = 5 * 1024 * 1024; // 5MB
        if (receiptFile.size > maxSize) {
            throw new Error('Receipt file size must be less than 5MB');
        }

        // Upload to Vercel Blob
        const blob = await put(
            `receipts/${user._id}/${courseId}-${Date.now()}.${receiptFile.name.split('.').pop()}`,
            receiptFile,
            {
                access: 'public',
                addRandomSuffix: false,
            }
        );

        // Get phone number and method from form
        const phoneNumber = formData.get('phoneNumber') as string;
        const submittedMethod = formData.get('paymentMethod') as string;
        const paymentMethod = (submittedMethod === 'VODAFONE_CASH' || submittedMethod === 'INSTAPAY') 
            ? submittedMethod 
            : PaymentMethod.MANUAL;

        // ── Affiliate referral: read the httpOnly cookie set by middleware ────
        // The cookie was set when the user visited any page with ?ref=VOL_XXXX.
        // We capture it here (while the browser is present) and store it on the
        // Order so the commission can be attributed at approval time without
        // needing a browser session.
        const cookieStore = await cookies();
        let affiliateRef = cookieStore.get('innoaccess_ref')?.value;
        if (affiliateRef && typeof affiliateRef === 'string' && affiliateRef.trim() !== '') {
            affiliateRef = affiliateRef.trim().toUpperCase();
        } else {
            affiliateRef = undefined;
        }

        // Create order
        const order = await Order.create({
            userId: user._id,
            courseId: new Types.ObjectId(courseId),
            amount: course.price,
            currency: CURRENCY,
            status: OrderStatus.PENDING,
            paymentMethod: paymentMethod as PaymentMethod,
            receiptUrl: blob.url,
            manualTransferNumber: phoneNumber || undefined,
            affiliateRef,  // undefined if no referral cookie — Mongoose omits undefined fields
        });

        console.log('✅ Manual payment submitted:', order._id);

        return {
            success: true,
            data: {
                message: 'Payment submitted for review. You will be enrolled once approved.',
                orderId: order._id.toString(),
            },
        };
    } catch (error: any) {
        console.error('❌ Submit manual payment error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to submit payment',
                code: 'SUBMIT_MANUAL_PAYMENT_ERROR',
            },
        };
    }
}

/**
 * Initialize Paymob payment (Card or Wallet)
 */
export async function initPaymobPayment(
    courseId: string,
    paymentType: 'CARD' | 'WALLET',
    phoneNumber?: string
) {
    try {
        const user = await getAuthenticatedUser();

        if (!user) {
            throw new Error('You must be logged in');
        }

        await connectDB();

        // Get course
        const course = await Course.findById(courseId);
        if (!course) {
            throw new Error('Course not found');
        }

        if (course.isFree) {
            throw new Error('This course is free, no payment required');
        }

        // Check if already enrolled
        const existingEnrollment = await Enrollment.findOne({
            userId: user._id,
            courseId: courseId,
        });

        if (existingEnrollment) {
            throw new Error('You are already enrolled in this course');
        }

        // ── Affiliate referral: read the httpOnly cookie set by middleware ────
        // Same pattern as submitManualPayment — capture now while browser is
        // present. The Paymob webhook fires server-to-server with no cookies.
        const cookieStore = await cookies();
        let affiliateRef = cookieStore.get('innoaccess_ref')?.value;
        if (affiliateRef && typeof affiliateRef === 'string' && affiliateRef.trim() !== '') {
            affiliateRef = affiliateRef.trim().toUpperCase();
        } else {
            affiliateRef = undefined;
        }

        // Create order first
        const order = await Order.create({
            userId: user._id,
            courseId: new Types.ObjectId(courseId),
            amount: course.price,
            currency: CURRENCY,
            status: OrderStatus.PENDING,
            paymentMethod: paymentType === 'CARD' ? PaymentMethod.VISA : PaymentMethod.VODAFONE_CASH,
            affiliateRef,  // undefined if no referral cookie
        });

        // Prepare billing data. Paymob accepts 'NA' for unknown fields; never send
        // invented contact details on a real payment.
        if (!user.email) {
            throw new Error('An email address is required to pay online');
        }
        const billingData: BillingData = {
            email: user.email,
            first_name: user.name?.split(' ')[0] || 'Student',
            last_name: user.name?.split(' ').slice(1).join(' ') || 'User',
            phone_number: phoneNumber || 'NA',
            city: 'Cairo',
            country: 'EG',
        };

        // Amount in cents (already stored in cents in DB)
        const amountCents = course.price;

        // Initiate payment with Paymob
        let paymentUrl: string;
        let paymobOrderId: number;

        if (paymentType === 'CARD') {
            const result = await initiateCardPayment(
                amountCents,
                order._id.toString(),
                billingData
            );
            paymentUrl = result.paymentUrl;
            paymobOrderId = result.paymobOrderId;
        } else {
            // Wallet
            if (!phoneNumber) {
                throw new Error('Phone number is required for wallet payment');
            }
            const result = await initiateWalletPayment(
                amountCents,
                order._id.toString(),
                billingData,
                phoneNumber
            );
            paymentUrl = result.paymentUrl;
            paymobOrderId = result.paymobOrderId;
        }

        // Store Paymob order ID for verification
        order.paymobOrderId = paymobOrderId.toString();
        await order.save();

        console.log('✅ Paymob payment initiated:', order._id, 'Paymob Order ID:', paymobOrderId);

        // Note: paymobTransactionId will be stored when webhook is received
        // or can be manually verified using verifyPaymentStatus action

        return {
            success: true,
            data: {
                paymentUrl,
                orderId: order._id.toString(),
            },
        };
    } catch (error: any) {
        console.error('❌ Init Paymob payment error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to initialize payment',
                code: 'INIT_PAYMOB_PAYMENT_ERROR',
            },
        };
    }
}

/**
 * ADMIN: Approve manual payment
 */
export async function approveManualPayment(orderId: string) {
    try {
        await assertRole(ADMIN_ONLY);
        const user = await getAuthenticatedUser();
        if (!user) throw new Error('Unauthorized');

        await connectDB();

        const order = await Order.findById(orderId)
            .populate('userId', 'name email')
            .populate('courseId', 'title');
        if (!order) {
            throw new Error('Order not found');
        }
        // userId is a string ref; populate('userId') swaps in the user document at runtime.
        const orderUser = order.userId as unknown as { _id?: unknown; email?: string; name?: string } | string;

        if (order.status !== OrderStatus.PENDING) {
            throw new Error('Order is not pending');
        }

        // Update order
        order.status = OrderStatus.COMPLETED;
        order.reviewedBy = user._id;
        order.reviewedAt = new Date();
        await order.save();

        // Create enrollment
        await Enrollment.create({
            userId: order.userId,
            courseId: order.courseId,
            orderId: order._id,
            paymentStatus: 'PAID',
            progress: [],
        });

        // Update course enrollment count - ensure Course model is loaded
        try {
            await Course.findByIdAndUpdate(order.courseId, {
                $inc: { enrollmentCount: 1 },
            });
        } catch (courseError) {
            console.warn('⚠️ Could not update course enrollment count:', courseError);
            // Don't fail the approval if course update fails
        }

        // ── Revenue split (ERP) ───────────────────────────────────────────────
        // Fetch the full course document to get trainerCommissionRate.
        // The populate above only fetched 'title', so we need a separate query.
        // This is non-throwing — a split failure must NOT reverse enrollment.
        const courseDoc = await Course.findById(order.courseId)
            .select('trainerId contract').lean();

        const splitResult = await executeRevenueSplit({
            orderId:               order._id as Types.ObjectId,
            buyerId:               order.userId,
            trainerId:             courseDoc?.trainerId as string,
            courseId:              order.courseId as Types.ObjectId,
            amountCents:           order.amount,
            paymentMethod:         order.paymentMethod,
            contract:              courseDoc?.contract,
            affiliateRef:          order.affiliateRef ?? null,
        });

        if (!splitResult.success) {
            // Log for admin reconciliation — do NOT fail the approval
            console.warn(
                `⚠️ Revenue split failed for order ${orderId} (enrollment is still confirmed): ${splitResult.error}`
            );
        } else {
            const s = splitResult.split!;
            console.log(
                `💰 Split complete — Gross: ${s.grossAmountEGP} EGP | ` +
                `Trainer: ${s.trainerCommissionEGP} | ` +
                `Volunteer: ${s.volunteerCommissionEGP} | ` +
                `Platform: ${s.platformNetProfitEGP}`
            );
        }

        // ── Direct Affiliate Commission Attribution Guard ─────────────────────
        // Ensure commission document is created whenever affiliateRef exists,
        // even if revenue split calculations or ledger logic encountered warnings.
        if (order.affiliateRef && order.affiliateRef.trim() !== '') {
            try {
                const { attributeAffiliateCommission } = await import('@/lib/affiliateUtils');
                const rawUserId = typeof orderUser === 'object' && orderUser && '_id' in orderUser ? orderUser._id : orderUser;
                const rawCourseId = typeof order.courseId === 'object' && order.courseId && '_id' in order.courseId ? order.courseId._id : order.courseId;
                await attributeAffiliateCommission(
                    order._id as Types.ObjectId,
                    String(rawUserId),
                    rawCourseId as Types.ObjectId,
                    order.amount,
                    order.affiliateRef
                );
                console.log(`✅ Affiliate commission attribution verified for order ${orderId} (${order.affiliateRef})`);
            } catch (affiliateErr) {
                console.error(`⚠️ Non-fatal affiliate commission error for order ${orderId}:`, affiliateErr);
            }
        }

        console.log('📋 Checking email conditions for approval...');
        console.log('userId type:', typeof order.userId);
        console.log('userId:', order.userId);
        console.log('courseId type:', typeof order.courseId);
        console.log('courseId:', order.courseId);

        // In-site notification: the course is now unlocked
        await createNotification({
            userId: String((order.userId as any)?._id ?? order.userId),
            type: NotificationType.PAYMENT_SUCCESS,
            title: 'Payment approved, your course is unlocked / تم قبول الدفع وتم فتح الدورة',
            message: `You can now start ${(order.courseId as any)?.title ?? 'your course'}. / يمكنك الآن بدء الدورة.`,
            link: `/courses/${String((order.courseId as any)?._id ?? order.courseId)}`,
        });

        // Send approval email
        if (orderUser && typeof orderUser === 'object' && orderUser.email) {
            const userName = (typeof orderUser === 'object' && orderUser.name) || 'User';
            const courseTitle = typeof order.courseId === 'object' && 'title' in order.courseId ? order.courseId.title : 'Course';

            console.log(`📧 Preparing approval email for: ${(orderUser as { email?: string }).email}`);
            console.log(`User: ${userName}, Course: ${courseTitle}`);

            const approvalEmailHtml = `
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background-color: #16a34a; color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .content { background-color: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
        .success-box { background-color: #dcfce7; border-left: 4px solid #16a34a; padding: 15px; margin: 20px 0; }
        .button { display: inline-block; padding: 12px 30px; background-color: #2563eb; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }
        .footer { text-align: center; margin-top: 30px; color: #6b7280; font-size: 14px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>✅ Payment Approved!</h1>
        </div>
        <div class="content">
            <h2>Dear ${userName},</h2>
            <p>Great news! Your payment for the course <strong>${courseTitle}</strong> has been approved!</p>
            
            <div class="success-box">
                <strong>✅ You're all set!</strong><br>
                You now have full access to the course and can start learning immediately.
            </div>
            
            <h3>What's next?</h3>
            <ul>
                <li>Access your course from the dashboard</li>
                <li>Start watching the lessons at your own pace</li>
                <li>Track your progress as you learn</li>
            </ul>
            
            <p style="text-align: center;">
                <a href="${process.env.NEXTAUTH_URL || 'https://inno-access1.vercel.app'}/courses/${order.courseId}" class="button">Start Learning Now</a>
            </p>
            
            <p style="margin-top: 30px;">Best regards,<br>
            <strong>The InnoAccess Team</strong><br>
            innoaccess2@gmail.com</p>
        </div>
        <div class="footer">
            <p>This is an automated message from InnoAccess Platform</p>
        </div>
    </div>
</body>
</html>
            `;

            console.log('🔄 Calling sendEmail function...');
            try {
                const emailSent = await sendEmail({
                    to: (orderUser as { email?: string }).email as string,
                    subject: `Payment Approved - Welcome to ${courseTitle}!`,
                    html: approvalEmailHtml,
                });

                if (emailSent) {
                    console.log(`✅ Approval email sent successfully to ${(orderUser as { email?: string }).email}`);
                } else {
                    console.error(`❌ Failed to send approval email to ${(orderUser as { email?: string }).email}`);
                }
            } catch (emailError) {
                console.error('❌ Error sending approval email:', emailError);
            }
        } else {
            console.log('⚠️ Approval email not sent - conditions not met:');
            console.log('   - userId exists:', !!order.userId);
            console.log('   - userId is object:', typeof order.userId === 'object');
            console.log('   - has email property:', orderUser && typeof orderUser === 'object' && 'email' in orderUser);
            console.log('   - email value:', orderUser && typeof orderUser === 'object' && 'email' in orderUser ? orderUser.email : 'N/A');
        }

        console.log('✅ Manual payment approved:', orderId);

        return {
            success: true,
            data: {
                message: 'Payment approved and student enrolled',
            },
        };
    } catch (error: any) {
        console.error('❌ Approve manual payment error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to approve payment',
                code: 'APPROVE_PAYMENT_ERROR',
            },
        };
    }
}

/**
 * ADMIN: Reject manual payment
 */
export async function rejectManualPayment(orderId: string, reason: string) {
    try {
        await assertRole(ADMIN_ONLY);
        const user = await getAuthenticatedUser();
        if (!user) throw new Error('Unauthorized');

        await connectDB();

        const order = await Order.findById(orderId)
            .populate('userId', 'name email')
            .populate('courseId', 'title');
        if (!order) {
            throw new Error('Order not found');
        }
        // userId is a string ref; populate('userId') swaps in the user document at runtime.
        const orderUser = order.userId as unknown as { _id?: unknown; email?: string; name?: string } | string;

        if (order.status !== OrderStatus.PENDING) {
            throw new Error('Order is not pending');
        }

        // Update order
        order.status = OrderStatus.REJECTED;
        order.rejectionReason = reason;
        order.reviewedBy = user._id;
        order.reviewedAt = new Date();
        await order.save();

        await createNotification({
            userId: String((order.userId as any)?._id ?? order.userId),
            type: NotificationType.PAYMENT_FAILED,
            title: 'Payment was not approved / لم يتم قبول الدفع',
            message: `${reason || ''} You can submit a new transfer from the course page. / يمكنك إرسال تحويل جديد من صفحة الدورة.`.trim(),
            link: `/courses/${String((order.courseId as any)?._id ?? order.courseId)}`,
        });

        // Send rejection email
        if (orderUser && typeof orderUser === 'object' && orderUser.email) {
            const userName = (typeof orderUser === 'object' && orderUser.name) || 'User';
            const courseTitle = typeof order.courseId === 'object' && 'title' in order.courseId ? order.courseId.title : 'Course';

            const rejectionEmailHtml = `
<!DOCTYPE html>
<html>
<head>
    <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background-color: #dc2626; color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .content { background-color: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
        .reason-box { background-color: #fee2e2; border-left: 4px solid #dc2626; padding: 15px; margin: 20px 0; }
        .footer { text-align: center; margin-top: 30px; color: #6b7280; font-size: 14px; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>❌ Payment Rejected</h1>
        </div>
        <div class="content">
            <h2>Dear ${userName},</h2>
            <p>We regret to inform you that your payment for the course <strong>${courseTitle}</strong> has been rejected.</p>
            
            <div class="reason-box">
                <strong>Reason:</strong><br>
                ${reason}
            </div>
            
            <h3>What to do next:</h3>
            <ul>
                <li>Please review the rejection reason above</li>
                <li>If you believe this is an error, contact us at <strong>innoaccess2@gmail.com</strong></li>
                <li>You can submit a new payment with correct information</li>
            </ul>
            
            <p style="margin-top: 30px;">Best regards,<br>
            <strong>The InnoAccess Team</strong><br>
            innoaccess2@gmail.com</p>
        </div>
        <div class="footer">
            <p>This is an automated message from InnoAccess Platform</p>
        </div>
    </div>
</body>
</html>
            `;

            await sendEmail({
                to: (orderUser as { email?: string }).email as string,
                subject: `Payment Rejected - ${courseTitle}`,
                html: rejectionEmailHtml,
            });

            console.log(`✅ Rejection email sent to ${(orderUser as { email?: string }).email}`);
        }

        console.log('✅ Manual payment rejected:', orderId);

        return {
            success: true,
            data: {
                message: 'Payment rejected',
            },
        };
    } catch (error: any) {
        console.error('❌ Reject manual payment error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to reject payment',
                code: 'REJECT_PAYMENT_ERROR',
            },
        };
    }
}

/**
 * Verify payment status manually (fallback when webhook fails)
 */
export async function verifyPaymentStatus(orderId: string) {
    try {
        const user = await getAuthenticatedUser();

        if (!user) {
            throw new Error('You must be logged in');
        }

        await connectDB();

        // Get the order
        const order = await Order.findById(orderId);
        if (!order) {
            throw new Error('Order not found');
        }

        // Check if already completed
        if (order.status === OrderStatus.COMPLETED) {
            return {
                success: true,
                data: {
                    message: 'Payment already verified',
                    status: 'COMPLETED',
                },
            };
        }

        // Only verify Paymob payments (which we mapped to VISA or VODAFONE_CASH if created via Paymob init)
        if (!order.paymobOrderId && order.paymentMethod !== PaymentMethod.PAYMOB && order.paymentMethod !== PaymentMethod.VISA && order.paymentMethod !== PaymentMethod.VODAFONE_CASH) {
            throw new Error('Can only verify Paymob payments');
        }

        // Check if this order belongs to the current user
        if (order.userId.toString() !== user._id.toString()) {
            throw new Error('Unauthorized');
        }

        // Check if we have paymobOrderId
        if (!order.paymobOrderId) {
            return {
                success: false,
                error: {
                    message: 'Payment not initialized properly. Please try payment again.',
                    code: 'NO_PAYMOB_ORDER_ID',
                },
            };
        }

        // Query Paymob transactions using paymobOrderId
        const { paymobClient } = await import('@/lib/paymob');

        try {
            const transactions = await paymobClient.getOrderTransactions(order.paymobOrderId);
            const successfulTxn = transactions.find((txn: any) => txn.success === true);

            if (!successfulTxn) {
                return {
                    success: false,
                    error: {
                        message: 'Payment not confirmed yet. Please complete payment and try again.',
                        code: 'PAYMENT_NOT_CONFIRMED',
                    },
                };
            }

            // Update order with transaction details
            order.status = OrderStatus.COMPLETED;
            order.paymobTransactionId = successfulTxn.id?.toString();
            await order.save();

            // Check if enrollment already exists
            const existingEnrollment = await Enrollment.findOne({
                userId: order.userId,
                courseId: order.courseId,
            });

            if (!existingEnrollment) {
                await Enrollment.create({
                    userId: order.userId,
                    courseId: order.courseId,
                    orderId: order._id,
                    paymentStatus: 'PAID',
                    progress: [],
                });

                await Course.findByIdAndUpdate(order.courseId, {
                    $inc: { enrollmentCount: 1 },
                });

                console.log('✅ Manual verification: Enrollment created for order:', orderId);

                // ── Affiliate commission (Paymob fallback path) ───────────────
                // The primary attribution happens in the webhook. This covers the
                // edge case where the webhook never fires but the admin manually
                // verifies via the Paymob API. The idempotency check inside
                // attributeAffiliateCommission guarantees no double-commission.
                await attributeAffiliateCommission(
                    order._id as Types.ObjectId,
                    String(order.userId),
                    order.courseId as Types.ObjectId,
                    order.amount,
                    order.affiliateRef ?? null
                );
            }

            return {
                success: true,
                data: {
                    message: 'Payment verified successfully!',
                    status: 'COMPLETED',
                },
            };
        } catch (paymobError: any) {
            console.error('Paymob query error:', paymobError);
            return {
                success: false,
                error: {
                    message: 'Unable to verify payment. Please try again or contact support.',
                    code: 'PAYMOB_QUERY_ERROR',
                },
            };
        }
    } catch (error: any) {
        console.error('❌ Verify payment status error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to verify payment status',
                code: 'VERIFY_PAYMENT_ERROR',
            },
        };
    }
}
