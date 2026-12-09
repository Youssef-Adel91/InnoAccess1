import { NextResponse } from 'next/server';
import { getViewerWithRole } from '@/lib/viewer';
import { ADMIN_ONLY } from '@/lib/roles';

/** GET /api/test-email — admin only; sends one test message to the site mailbox. */
export async function GET() {
    try {
        const { viewer, allowed } = await getViewerWithRole(ADMIN_ONLY);
        if (!allowed) {
            return NextResponse.json(
                { success: false, error: { message: viewer ? 'Forbidden' : 'Unauthorized', code: viewer ? 'FORBIDDEN' : 'UNAUTHORIZED' } },
                { status: viewer ? 403 : 401 }
            );
        }

        const { sendEmail } = await import('@/lib/mail');

        await sendEmail({
            to: process.env.GMAIL_USER || 'innoaccess2@gmail.com',
            subject: 'Test Email from InnoAccess',
            html: '<h1>Test Successful!</h1><p>If you see this, email is working.</p>',
        });

        return NextResponse.json({
            success: true,
            message: 'Email sent! Check your inbox.'
        });
    } catch (error: any) {
        console.error('❌ Email test failed:', error);
        return NextResponse.json({
            success: false,
            error: 'Email test failed',
        }, { status: 500 });
    }
}
