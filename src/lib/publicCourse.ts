import { Types } from 'mongoose';
import { PUBLISHED_STATUS_VALUES } from '@/lib/lessonStatus';
import { clerkClient } from '@clerk/nextjs/server';
import { CourseStatus } from '@/models/Course';
import User from '@/models/User';

/**
 * Public (unauthenticated) course views.
 *
 * Every field that leaves through a public endpoint is listed here by name.
 * Nothing is removed after the fact: a field added to the Course schema later
 * stays private until someone adds it to one of these allowlists on purpose.
 *
 * Never add here: trainer email, contract / commission data, allowedRoles,
 * isDeleted, isPublished, status, __v, timestamps, uploadedBy, bunnyVideoId,
 * url, youtubeUrl, transcript, zoom links or live-session instructions.
 */

/** Only published, non-deleted courses are ever public. */
export const PUBLISHED_COURSE_FILTER = {
    status: CourseStatus.PUBLISHED,
    isPublished: true,
    isDeleted: { $ne: true },
} as const;

/**
 * allowedRoles rule, evaluated in the query.
 * A course with no allowedRoles (or an empty list) is open to everyone.
 */
export function allowedRolesClause(role: string) {
    return {
        $or: [
            { allowedRoles: { $exists: false } },
            { allowedRoles: { $size: 0 } },
            { allowedRoles: role },
        ],
    };
}

const approvedLessons = (modulePath: string) => ({
    $filter: {
        input: { $ifNull: [`${modulePath}.videos`, []] },
        as: 'v',
        cond: { $in: ['$$v.status', [...PUBLISHED_STATUS_VALUES]] },
    },
});

/** Fields shown on a course card in the public catalogue. */
export const PUBLIC_COURSE_LIST_PROJECTION = {
    _id: 1,
    title: 1,
    description: 1,
    price: 1,
    originalPrice: 1,
    isFree: 1,
    thumbnail: 1,
    categoryId: 1,
    rating: 1,
    enrollmentCount: 1,
    trainerId: 1,
    courseType: 1,
    'liveSession.startDate': 1,
    'liveSession.durationMinutes': 1,
    moduleCount: { $size: { $ifNull: ['$modules', []] } },
};

/** Fields shown on the public course page. Lessons: approved only, outline fields only. */
export const PUBLIC_COURSE_DETAIL_PROJECTION = {
    _id: 1,
    title: 1,
    description: 1,
    price: 1,
    originalPrice: 1,
    isFree: 1,
    thumbnail: 1,
    categoryId: 1,
    rating: 1,
    enrollmentCount: 1,
    trainerId: 1,
    courseType: 1,
    'liveSession.startDate': 1,
    'liveSession.durationMinutes': 1,
    modules: {
        $map: {
            input: { $ifNull: ['$modules', []] },
            as: 'm',
            in: {
                _id: '$$m._id',
                title: '$$m.title',
                order: '$$m.order',
                lessonCount: { $size: approvedLessons('$$m') },
                videos: {
                    $map: {
                        input: approvedLessons('$$m'),
                        as: 'v',
                        in: {
                            _id: '$$v._id',
                            title: '$$v.title',
                            duration: '$$v.duration',
                            order: '$$v.order',
                            isFreePreview: '$$v.isFreePreview',
                        },
                    },
                },
            },
        },
    },
};

/** Category fields allowed in a public course response. */
export const PUBLIC_CATEGORY_SELECT = '_id name slug';

export type PublicTrainer = { _id: string; name: string | null };

function displayName(first?: string | null, last?: string | null): string | null {
    const full = [first, last].filter(Boolean).join(' ').trim();
    return full || null;
}

/**
 * Replace each course's trainerId with { _id, name } — the same shape for every course.
 * Current trainers are Clerk users (ids start with "user_"); older courses still
 * hold a MongoDB User ObjectId, which is resolved from the User collection.
 * Only the name is read; no other trainer field is fetched or returned.
 */
export async function attachPublicTrainers<T extends { trainerId?: unknown }>(courses: T[]): Promise<T[]> {
    const ids = Array.from(
        new Set(courses.map((c) => (c.trainerId == null ? '' : String(c.trainerId))).filter(Boolean))
    );
    const names = new Map<string, string | null>();

    const clerkIds = ids.filter((id) => id.startsWith('user_'));
    const mongoIds = ids.filter((id) => Types.ObjectId.isValid(id) && !id.startsWith('user_'));

    if (clerkIds.length > 0) {
        try {
            const client = await clerkClient();
            const res = await client.users.getUserList({ userId: clerkIds, limit: clerkIds.length });
            for (const u of res.data) names.set(u.id, displayName(u.firstName, u.lastName));
        } catch (e) {
            console.error('attachPublicTrainers: Clerk lookup failed', e);
        }
    }

    if (mongoIds.length > 0) {
        // Legacy user documents may store _id as a string or as an ObjectId; match both.
        const keys: unknown[] = [...mongoIds, ...mongoIds.map((id) => new Types.ObjectId(id))];
        const users = await User.collection
            .find({ _id: { $in: keys } } as any, { projection: { name: 1 } })
            .toArray();
        for (const u of users as Array<{ _id: unknown; name?: string }>) {
            names.set(String(u._id), u.name?.trim() || null);
        }
    }

    return courses.map((c) => {
        const id = c.trainerId == null ? '' : String(c.trainerId);
        const trainer: PublicTrainer | null = id ? { _id: id, name: names.get(id) ?? null } : null;
        return { ...c, trainerId: trainer };
    });
}
