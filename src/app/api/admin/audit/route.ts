import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/viewer';
import { hasPermission } from '@/lib/permissions';
import { connectDB } from '@/lib/db';
import AuditLog from '@/models/AuditLog';
import Course from '@/models/Course';
import TrainerProfile from '@/models/TrainerProfile';
import User from '@/models/User';

const PAGE = 50;

/**
 * GET /api/admin/audit?type=lesson|application&entityId=...&before=ISO
 * Read-only view of the approval trail, newest first, 50 per page.
 * audit.read_lessons sees lesson entries, audit.read_applications sees application entries.
 * Without courses.review_paid, lesson entries of paid courses are left out.
 */
export async function GET(request: NextRequest) {
    try {
        const { viewer, errorResponse } = await requirePermission('admin.access');
        if (errorResponse) return errorResponse;

        const canLessons = hasPermission(viewer.permissions, 'audit.read_lessons');
        const canApps = hasPermission(viewer.permissions, 'audit.read_applications');
        if (!canLessons && !canApps) {
            return NextResponse.json({ success: false, error: { message: 'Forbidden', code: 'FORBIDDEN' } }, { status: 403 });
        }

        await connectDB();
        const sp = request.nextUrl.searchParams;
        const askedType = sp.get('type');
        const types: string[] = [];
        if (canLessons && askedType !== 'application') types.push('lesson');
        if (canApps && askedType !== 'lesson') types.push('application');
        if (types.length === 0) {
            return NextResponse.json({ success: false, error: { message: 'Forbidden', code: 'FORBIDDEN' } }, { status: 403 });
        }

        const filter: Record<string, unknown> = { entityType: { $in: types } };
        const entityId = sp.get('entityId');
        if (entityId && /^[A-Za-z0-9_-]{1,64}$/.test(entityId)) filter.entityId = entityId;
        const before = sp.get('before');
        if (before && !Number.isNaN(Date.parse(before))) filter.at = { $lt: new Date(before) };

        if (types.includes('lesson') && !hasPermission(viewer.permissions, 'courses.review_paid')) {
            const paidIds = (await Course.find({ isFree: false }).select('_id').lean()).map((c: any) => String(c._id));
            filter.$or = [{ entityType: 'application' }, { courseId: { $nin: paidIds } }];
        }

        const rows = await AuditLog.find(filter).sort({ at: -1 }).limit(PAGE + 1).lean();
        const page = rows.slice(0, PAGE);

        // Labels: who did it, and what it was about.
        const actorIds = [...new Set(page.map((r: any) => r.actorId).filter((id: string) => id && id !== 'system'))];
        const actors = await User.find({ _id: { $in: actorIds } }).select('name email').lean();
        const actorName = new Map(actors.map((u: any) => [String(u._id), u.name || u.email]));

        const courseIds = [...new Set(page.filter((r: any) => r.courseId).map((r: any) => r.courseId))];
        const courses = await Course.find({ _id: { $in: courseIds } }).select('title modules.videos._id modules.videos.title').lean();
        const lessonTitle = new Map<string, string>();
        const courseTitle = new Map<string, string>();
        for (const c of courses as any[]) {
            courseTitle.set(String(c._id), c.title);
            for (const m of c.modules ?? []) for (const v of m.videos ?? []) lessonTitle.set(String(v._id), v.title);
        }

        const appIds = page.filter((r: any) => r.entityType === 'application').map((r: any) => r.entityId);
        const apps = await TrainerProfile.find({ _id: { $in: appIds } }).select('courseTitle userId').populate('userId', 'name').lean();
        const appLabel = new Map(
            apps.map((a: any) => [String(a._id), [a.userId?.name ?? 'Deleted account', a.courseTitle].filter(Boolean).join(' · ')])
        );

        const entries = page.map((r: any) => ({
            id: String(r._id),
            entityType: r.entityType,
            entityId: r.entityId,
            subject:
                r.entityType === 'lesson'
                    ? [lessonTitle.get(r.entityId) ?? 'Deleted lesson', courseTitle.get(r.courseId) ?? undefined].filter(Boolean).join(' · ')
                    : appLabel.get(r.entityId) ?? 'Deleted application',
            action: r.action,
            from: r.from,
            to: r.to,
            reason: r.reason ?? null,
            uploadAccount: r.uploadAccount ?? null,
            actor: r.actorId === 'system' ? 'System' : actorName.get(r.actorId) ?? r.actorId,
            actorRole: r.actorRole,
            at: r.at,
        }));

        return NextResponse.json({
            success: true,
            data: {
                entries,
                types,
                nextBefore: rows.length > PAGE ? new Date(page[page.length - 1].at).toISOString() : null,
            },
        });
    } catch (error) {
        console.error('❌ Fetch audit trail error:', error);
        return NextResponse.json(
            { success: false, error: { message: 'Failed to load the approval trail', code: 'SERVER_ERROR' } },
            { status: 500 }
        );
    }
}
