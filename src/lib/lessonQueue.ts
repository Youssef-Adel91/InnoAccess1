import Course from '@/models/Course';
import { hasPermission, type Permission } from '@/lib/permissions';
import {
    adminNextAction,
    readLessonStatus,
    readSubmissionPath,
    storedLessonValues,
    type LessonStatus,
    type SubmissionPath,
} from '@/lib/lessonStatus';

export type QueueLesson = {
    courseId: string;
    courseTitle: string;
    isFree: boolean;
    moduleTitle: string;
    videoId: string;
    title: string;
    status: LessonStatus;
    path: SubmissionPath;
    adminNext: string;
    videoType?: string;
    bunnyVideoId?: string;
    youtubeVideoId?: string;
    driveLink?: string;
    editedVideoUrl?: string;
    uploadedByAccount?: string;
    duration: number;
    transcript: string;
    rejectionReason?: string;
    uploadedAt: string | null;
    statusChangedAt: string | null;
    trainerId: string;
    trainerName: string;
    trainerEmail: string;
    /** The trainer's account no longer exists: nobody can be emailed or paste the link. */
    trainerMissing: boolean;
};

/**
 * Lessons on one submission path in the given statuses, across all courses. Lessons of paid
 * courses are left out for admins without courses.review_paid.
 */
export async function loadLessonQueue(opts: {
    path: SubmissionPath;
    statuses: LessonStatus[];
    viewerPermissions: readonly Permission[];
}): Promise<QueueLesson[]> {
    const stored = opts.statuses.flatMap(storedLessonValues);
    const paidToo = hasPermission(opts.viewerPermissions, 'courses.review_paid');
    const pathMatch = opts.path === 'youtube' ? 'youtube' : { $ne: 'youtube' };

    const courses = (await Course.find({
        isDeleted: { $ne: true },
        ...(paidToo ? {} : { isFree: true }),
        'modules.videos': { $elemMatch: { status: { $in: stored }, submissionPath: pathMatch } },
    })
        .select('title isFree trainerId modules.title modules.videos')
        .lean()) as any[];

    const { clerkClient } = await import('@clerk/nextjs/server');
    const client = await clerkClient();
    const trainerIds = Array.from(
        new Set(courses.map((c) => String(c.trainerId)).filter((id) => id.startsWith('user_')))
    );
    const users = trainerIds.length ? await client.users.getUserList({ userId: trainerIds, limit: 500 }) : { data: [] };
    const userMap = new Map(
        users.data.map((u) => [
            u.id,
            {
                name: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Unknown trainer',
                email: u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress ?? u.emailAddresses[0]?.emailAddress ?? '',
            },
        ])
    );

    const out: QueueLesson[] = [];
    for (const course of courses) {
        const trainer = userMap.get(String(course.trainerId));
        for (const mod of course.modules || []) {
            for (const v of mod.videos || []) {
                const path = readSubmissionPath(v.submissionPath);
                if (path !== opts.path || !stored.includes(v.status)) continue;
                const status = readLessonStatus(v.status);
                out.push({
                    courseId: String(course._id),
                    courseTitle: course.title,
                    isFree: !!course.isFree,
                    moduleTitle: mod.title,
                    videoId: String(v._id),
                    title: v.title,
                    status,
                    path,
                    adminNext: adminNextAction(path, status),
                    videoType: v.videoType,
                    bunnyVideoId: v.bunnyVideoId || undefined,
                    youtubeVideoId: v.youtubeVideoId || undefined,
                    driveLink: v.driveLink || undefined,
                    editedVideoUrl: v.editedVideoUrl || undefined,
                    uploadedByAccount: v.uploadedByAccount || undefined,
                    duration: v.duration ?? 0,
                    transcript: v.transcript ?? '',
                    rejectionReason: v.rejectionReason || undefined,
                    uploadedAt: v.uploadedAt ? new Date(v.uploadedAt).toISOString() : null,
                    statusChangedAt: v.statusChangedAt ? new Date(v.statusChangedAt).toISOString() : null,
                    trainerId: String(course.trainerId),
                    trainerName: trainer?.name ?? 'Account no longer exists',
                    trainerEmail: trainer?.email ?? '',
                    trainerMissing: !trainer,
                });
            }
        }
    }
    // Oldest waiting first.
    out.sort((a, b) => (a.statusChangedAt ?? a.uploadedAt ?? '').localeCompare(b.statusChangedAt ?? b.uploadedAt ?? ''));
    return out;
}
