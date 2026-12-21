import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { connectDB } from '@/lib/db';
import TrainerProfile from '@/models/TrainerProfile';
import '@/models/User';
import { APPLICATION_STATUSES, STORED_VALUES, readApplicationStatus, type ApplicationStatus } from '@/lib/applicationStatus';

/** The open queue: everything not yet accepted or rejected. */
const OPEN: ApplicationStatus[] = ['new', 'in_review', 'needs_info'];

/**
 * GET /api/admin/trainer-requests?status=new|in_review|needs_info|accepted|rejected
 * Trainer application queue. Default: the open queue (new, in review, waiting for applicant).
 */
export async function GET(request: NextRequest) {
    try {
        const { errorResponse } = await requirePermission('trainer_apps.read');
        if (errorResponse) return errorResponse;
        await connectDB();

        const asked = request.nextUrl.searchParams.get('status');
        const states: ApplicationStatus[] =
            asked && (APPLICATION_STATUSES as readonly string[]).includes(asked) ? [asked as ApplicationStatus] : OPEN;

        const profiles = (await TrainerProfile.find({
            status: { $in: states.flatMap((s) => [...STORED_VALUES[s]]) },
        })
            .select('-__v')
            .populate('userId', 'name email')
            .sort({ createdAt: 1 })
            .lean()) as any[];

        // userId is null after populate when the account was deleted: the card says so.
        const applications = profiles.map((p) => ({ ...p, status: readApplicationStatus(p.status) }));

        const counts: Record<string, number> = {};
        for (const a of applications) counts[a.status] = (counts[a.status] ?? 0) + 1;

        return NextResponse.json({
            success: true,
            data: { applications, count: applications.length, counts },
        });
    } catch (error: any) {
        console.error('❌ Fetch trainer requests error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Failed to fetch trainer applications', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
