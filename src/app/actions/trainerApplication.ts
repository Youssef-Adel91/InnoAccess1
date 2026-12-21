'use server';

import { currentUser, clerkClient } from '@clerk/nextjs/server';
import { assertRole, assertPermission, type Viewer } from '@/lib/viewer';
import { writeRole } from '@/lib/roleWriter';
import { TRAINER_APPLICANT_ROLES } from '@/lib/roles';
import { connectDB } from '@/lib/db';
import TrainerProfile, { TrainerStatus, type ITrainerProfile } from '@/models/TrainerProfile';
import User from '@/models/User';
import { Types } from 'mongoose';
import {
    sendEmail,
    getTrainerApprovalEmailTemplate,
    getTrainerRejectionEmailTemplate,
    getTrainerNeedsInfoEmailTemplate,
} from '@/lib/mail';
import {
    STORED_VALUES,
    canReapply,
    decidableFrom,
    readApplicationStatus,
    REAPPLY_AFTER_HOURS,
    type ApplicationStatus,
} from '@/lib/applicationStatus';
import { recordTransition, withOptionalTransaction } from '@/lib/audit';
import { normalizeHttpsUrl } from '@/lib/videoLinks';

const REASON_MIN = 3;
const REASON_MAX = 1000;

function siteUrl(path: string): string {
    const base = (process.env.NEXTAUTH_URL || 'https://inno-access1.vercel.app').replace(/\/+$/, '');
    return `${base}${path}`;
}

function storedValuesFor(states: ApplicationStatus[]): string[] {
    return states.flatMap((s) => [...STORED_VALUES[s]]);
}

function cleanReason(raw: unknown, what: string): string {
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (text.length < REASON_MIN) throw new Error(`A ${what} is required`);
    if (text.length > REASON_MAX) throw new Error(`The ${what} cannot be longer than ${REASON_MAX} characters`);
    return text;
}

/**
 * Helper: Resolve MongoDB User document from Clerk currentUser
 */
async function getMongoUserFromClerk(clerkUser: any) {
    const email = clerkUser.emailAddresses[0]?.emailAddress?.toLowerCase().trim();
    if (!email) throw new Error('No valid email found on account');

    await connectDB();
    let user = await User.findOne({ email });

    if (!user) {
        user = await User.create({
            _id: new Types.ObjectId().toString(),
            name: `${clerkUser.firstName || ''} ${clerkUser.lastName || ''}`.trim() || 'Student',
            email,
            role: 'user',
            authProvider: 'google', // Clerk users authenticate via OAuth — password not required
        });
    }

    return user;
}

/** The applicant's Mongo user and Clerk account. Null fields when the account was deleted. */
async function resolveApplicant(profile: Pick<ITrainerProfile, 'userId'>) {
    const mongoUser = (await User.findById(profile.userId).select('name email').lean()) as
        | { name?: string; email?: string }
        | null;
    let clerkId: string | null = null;
    const clerk = await clerkClient();
    if (typeof profile.userId === 'string' && profile.userId.startsWith('user_')) {
        try {
            const u = await clerk.users.getUser(profile.userId);
            clerkId = u.id;
        } catch {
            clerkId = null;
        }
    }
    if (!clerkId && mongoUser?.email) {
        const found = await clerk.users.getUserList({ emailAddress: [mongoUser.email], limit: 1 });
        clerkId = found.data[0]?.id ?? null;
    }
    return { name: mongoUser?.name ?? 'there', email: mongoUser?.email ?? null, clerkId };
}

type ApplicationInput = {
    bio: string;
    linkedInUrl?: string;
    websiteUrl?: string;
    cvUrl: string;
    specialization: string;
    courseTitle: string;
    sampleVideoUrl: string;
};

/**
 * Submit (or re-submit) a trainer application.
 * New -> `new`. needs_info -> `new` once updated. rejected -> `new` after the 24-hour wait.
 * Nothing about the applicant is public until an admin accepts.
 */
export async function submitTrainerApplication(data: ApplicationInput) {
    try {
        const viewer = await assertRole(TRAINER_APPLICANT_ROLES, 'Only student accounts can apply to become a trainer');
        const clerkUser = await currentUser();
        if (!clerkUser) {
            throw new Error('You must be logged in to apply');
        }

        const courseTitle = (data.courseTitle ?? '').trim();
        if (courseTitle.length < 3) throw new Error('Course title is required');
        if (courseTitle.length > 200) throw new Error('Course title cannot exceed 200 characters');
        const sampleVideoUrl = normalizeHttpsUrl(data.sampleVideoUrl);
        if (!sampleVideoUrl) throw new Error('A valid https link to a sample video is required');

        const mongoUser = await getMongoUserFromClerk(clerkUser);
        const fields = {
            bio: data.bio,
            linkedInUrl: data.linkedInUrl || undefined,
            websiteUrl: data.websiteUrl || undefined,
            cvUrl: data.cvUrl,
            specialization: data.specialization,
            courseTitle,
            sampleVideoUrl,
        };

        const existingProfile = await TrainerProfile.findOne({ userId: mongoUser._id });

        if (existingProfile) {
            const current = readApplicationStatus(existingProfile.status);
            if (current === 'accepted') throw new Error('You are already an approved trainer');
            if (current === 'new' || current === 'in_review') {
                throw new Error('You already have a pending application');
            }
            if (current === 'rejected' && !canReapply(existingProfile.rejectedAt)) {
                const waited = (Date.now() - new Date(existingProfile.rejectedAt!).getTime()) / 3_600_000;
                const hoursRemaining = Math.ceil(REAPPLY_AFTER_HOURS - waited);
                throw new Error(`Please wait ${hoursRemaining} hour(s) before resubmitting your application.`);
            }

            // needs_info -> new, or rejected -> new. Conditional on the state we just read.
            const profile = await withOptionalTransaction(async (session) => {
                const updated = await TrainerProfile.findOneAndUpdate(
                    { _id: existingProfile._id, status: { $in: storedValuesFor([current]) } },
                    {
                        $set: { ...fields, status: TrainerStatus.NEW, statusChangedAt: new Date() },
                        $unset: { rejectionReason: 1, rejectedAt: 1, infoRequest: 1 },
                    },
                    { new: true, runValidators: true, session }
                );
                if (!updated) throw new Error('Your application changed in the meantime. Please reload and try again.');
                await recordTransition(
                    {
                        entityType: 'application',
                        entityId: String(updated._id),
                        actor: viewer,
                        from: current,
                        to: 'new',
                    },
                    session
                );
                return updated;
            });

            return {
                success: true,
                data: {
                    profile: JSON.parse(JSON.stringify(profile)),
                    message: 'Application resubmitted successfully',
                },
            };
        }

        const trainerProfile = await withOptionalTransaction(async (session) => {
            const [created] = await TrainerProfile.create(
                [{ userId: mongoUser._id, ...fields, status: TrainerStatus.NEW, statusChangedAt: new Date() }],
                session ? { session } : undefined
            );
            await recordTransition(
                { entityType: 'application', entityId: String(created._id), actor: viewer, from: null, to: 'new' },
                session
            );
            return created;
        });

        return {
            success: true,
            data: {
                profile: JSON.parse(JSON.stringify(trainerProfile)),
                message: 'Application submitted successfully. Please wait for admin approval.',
            },
        };
    } catch (error: any) {
        console.error('❌ Submit trainer application error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to submit application',
                code: 'SUBMIT_APPLICATION_ERROR',
            },
        };
    }
}

/**
 * Get current user's trainer profile
 */
export async function getUserTrainerProfile() {
    try {
        const clerkUser = await currentUser();
        if (!clerkUser) {
            throw new Error('Not authenticated');
        }

        const email = clerkUser.emailAddresses[0]?.emailAddress?.toLowerCase().trim();
        await connectDB();

        const mongoUser = await User.findOne({ email });
        if (!mongoUser) {
            return {
                success: true,
                data: { profile: null },
            };
        }

        const profile = (await TrainerProfile.findOne({
            userId: mongoUser._id,
        }).lean()) as any;

        if (profile) profile.status = readApplicationStatus(profile.status);

        return {
            success: true,
            data: { profile: profile ? JSON.parse(JSON.stringify(profile)) : null },
        };
    } catch (error: any) {
        console.error('❌ Get trainer profile error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to fetch profile',
                code: 'GET_PROFILE_ERROR',
            },
        };
    }
}

type DecisionResult =
    | { success: true; data: { profile: any; message: string; alreadyDone?: boolean } }
    | { success: false; error: { message: string; code: string } };

/**
 * Move an application from one of `fromStates` to `to`, atomically, with its audit entry.
 * Returns null when the application is no longer in any of `fromStates`.
 */
async function moveApplication(
    profileId: string,
    fromStates: ApplicationStatus[],
    to: ApplicationStatus,
    viewer: Viewer,
    set: Record<string, unknown>,
    unset: Record<string, 1>,
    reason?: string
) {
    return withOptionalTransaction(async (session) => {
        const before = await TrainerProfile.findOneAndUpdate(
            { _id: profileId, status: { $in: storedValuesFor(fromStates) } },
            {
                $set: { ...set, status: to, decidedBy: viewer.userId, statusChangedAt: new Date() },
                ...(Object.keys(unset).length ? { $unset: unset } : {}),
            },
            { new: false, session }
        );
        if (!before) return null;
        await recordTransition(
            {
                entityType: 'application',
                entityId: profileId,
                actor: viewer,
                from: readApplicationStatus(before.status),
                to,
                reason,
            },
            session
        );
        return before;
    });
}

async function explainNoMove(profileId: string, to: ApplicationStatus): Promise<DecisionResult> {
    const current = await TrainerProfile.findById(profileId).lean();
    if (!current) return { success: false, error: { message: 'Trainer application not found', code: 'NOT_FOUND' } };
    const status = readApplicationStatus((current as any).status);
    if (status === to) {
        // The same decision twice (double click, two admins): report it, change nothing.
        return {
            success: true,
            data: {
                profile: JSON.parse(JSON.stringify(current)),
                message: 'This application was already handled.',
                alreadyDone: true,
            },
        };
    }
    return {
        success: false,
        error: { message: `This application is ${status.replace('_', ' ')} and cannot move to ${to.replace('_', ' ')}.`, code: 'INVALID_STATE' },
    };
}

/** Admin: new -> in_review. */
export async function startApplicationReview(profileId: string): Promise<DecisionResult> {
    try {
        const viewer = await assertPermission('trainer_apps.decide', 'Unauthorized - trainer review access required');
        if (!Types.ObjectId.isValid(profileId)) throw new Error('Trainer application not found');
        await connectDB();
        const moved = await moveApplication(profileId, decidableFrom('in_review'), 'in_review', viewer, {}, {});
        if (!moved) return explainNoMove(profileId, 'in_review');
        return { success: true, data: { profile: { _id: profileId }, message: 'Review started' } };
    } catch (error: any) {
        return { success: false, error: { message: error.message || 'Failed to start review', code: 'START_REVIEW_ERROR' } };
    }
}

/**
 * Accept a trainer application.
 *
 * The status change is one conditional update (only from new / in_review), so the same
 * application accepted twice at once changes once: the second call gets "already handled",
 * with no second email and no second audit entry. The account is upgraded to `trainer`
 * after the status change; if that fails, the status goes back and the rollback is recorded.
 */
export async function approveTrainer(profileId: string): Promise<DecisionResult> {
    try {
        const viewer = await assertPermission('trainer_apps.decide', 'Unauthorized - trainer review access required');
        if (!Types.ObjectId.isValid(profileId)) throw new Error('Trainer application not found');
        await connectDB();

        const profile = await TrainerProfile.findById(profileId).lean();
        if (!profile) throw new Error('Trainer application not found');

        // Resolve the account first: a deleted account fails here, before anything changes.
        const applicant = await resolveApplicant(profile as any);
        if (!applicant.clerkId) {
            throw new Error('The applicant account no longer exists, so it cannot be made a trainer.');
        }

        const before = await moveApplication(
            profileId,
            decidableFrom('accepted'),
            'accepted',
            viewer,
            {},
            { rejectionReason: 1, rejectedAt: 1, infoRequest: 1 }
        );
        if (!before) return explainNoMove(profileId, 'accepted');

        try {
            // Role change: Clerk first (source of truth), Mongo mirror follows (see roleWriter).
            await writeRole(applicant.clerkId, 'trainer');
        } catch (roleError: any) {
            const previous = readApplicationStatus(before.status);
            await withOptionalTransaction(async (session) => {
                const reverted = await TrainerProfile.findOneAndUpdate(
                    { _id: profileId, status: TrainerStatus.ACCEPTED, decidedBy: viewer.userId },
                    { $set: { status: previous, statusChangedAt: new Date() } },
                    { session }
                );
                if (reverted) {
                    await recordTransition(
                        {
                            entityType: 'application',
                            entityId: profileId,
                            action: 'rollback',
                            actor: 'system',
                            from: 'accepted',
                            to: previous,
                            reason: 'Trainer role could not be granted',
                        },
                        session
                    );
                }
            });
            console.error('❌ Trainer role write failed; acceptance rolled back:', roleError);
            throw new Error('Could not grant the trainer role. The application was not accepted; please try again.');
        }

        if (applicant.email) {
            try {
                await sendEmail({
                    to: applicant.email,
                    subject: '🎉 Trainer Application Approved - Welcome to InnoAccess!',
                    html: getTrainerApprovalEmailTemplate(applicant.name, siteUrl('/trainer')),
                });
            } catch (emailError) {
                console.error('❌ Error sending approval email:', emailError);
            }
        }

        try {
            const { createNotification } = await import('@/lib/notifications');
            const { NotificationType } = await import('@/models/Notification');
            await createNotification({
                userId: String((profile as any).userId),
                type: NotificationType.TRAINER_APPROVED,
                title: 'Trainer Application Accepted',
                message: 'Your trainer application was accepted. Sign in again, then create your first course.',
                link: '/trainer',
            });
        } catch (notifError) {
            console.error('❌ Error creating approval notification:', notifError);
        }

        return { success: true, data: { profile: { _id: profileId }, message: 'Trainer approved successfully' } };
    } catch (error: any) {
        console.error('❌ Approve trainer error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to approve trainer',
                code: 'APPROVE_TRAINER_ERROR',
            },
        };
    }
}

/**
 * Reject a trainer application. The reason is required and goes to the applicant.
 */
export async function rejectTrainer(profileId: string, reason: string): Promise<DecisionResult> {
    try {
        const viewer = await assertPermission('trainer_apps.decide', 'Unauthorized - trainer review access required');
        const text = cleanReason(reason, 'rejection reason');
        if (!Types.ObjectId.isValid(profileId)) throw new Error('Trainer application not found');
        await connectDB();

        const before = await moveApplication(
            profileId,
            decidableFrom('rejected'),
            'rejected',
            viewer,
            { rejectionReason: text, rejectedAt: new Date() },
            { infoRequest: 1, cvUrl: 1 },
            text
        );
        if (!before) return explainNoMove(profileId, 'rejected');

        if (before.cvUrl) {
            try {
                const { del } = await import('@vercel/blob');
                await del(before.cvUrl);
            } catch (blobError) {
                console.error('⚠️ Failed to delete CV from Blob (continuing anyway):', blobError);
            }
        }

        const applicant = await resolveApplicant(before);
        if (applicant.email) {
            try {
                await sendEmail({
                    to: applicant.email,
                    subject: '❌ Trainer Application Update - InnoAccess',
                    html: getTrainerRejectionEmailTemplate(applicant.name, text),
                });
            } catch (emailError) {
                console.error('❌ Error sending rejection email:', emailError);
            }
        }

        try {
            const { createNotification } = await import('@/lib/notifications');
            const { NotificationType } = await import('@/models/Notification');
            await createNotification({
                userId: before.userId.toString(),
                type: NotificationType.TRAINER_REJECTED,
                title: 'Trainer Application Rejected',
                message: `Unfortunately, your trainer application has been rejected. Reason: ${text.slice(0, 300)}. You can reapply after 24 hours.`,
                link: '/trainer/apply',
            });
        } catch (notifError) {
            console.error('❌ Error creating rejection notification:', notifError);
        }

        return { success: true, data: { profile: { _id: profileId }, message: 'Trainer application rejected' } };
    } catch (error: any) {
        console.error('❌ Reject trainer error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to reject trainer',
                code: 'REJECT_TRAINER_ERROR',
            },
        };
    }
}

/**
 * Ask the applicant for more information. The request is required and is emailed to them.
 */
export async function requestTrainerInfo(profileId: string, request: string): Promise<DecisionResult> {
    try {
        const viewer = await assertPermission('trainer_apps.decide', 'Unauthorized - trainer review access required');
        const text = cleanReason(request, 'message to the applicant');
        if (!Types.ObjectId.isValid(profileId)) throw new Error('Trainer application not found');
        await connectDB();

        const before = await moveApplication(
            profileId,
            decidableFrom('needs_info'),
            'needs_info',
            viewer,
            { infoRequest: text },
            {},
            text
        );
        if (!before) return explainNoMove(profileId, 'needs_info');

        const applicant = await resolveApplicant(before);
        if (applicant.email) {
            try {
                await sendEmail({
                    to: applicant.email,
                    subject: 'Trainer Application: more information needed - InnoAccess',
                    html: getTrainerNeedsInfoEmailTemplate(applicant.name, text, siteUrl('/trainer/apply')),
                });
            } catch (emailError) {
                console.error('❌ Error sending needs-info email:', emailError);
            }
        }

        try {
            const { createNotification } = await import('@/lib/notifications');
            const { NotificationType } = await import('@/models/Notification');
            await createNotification({
                userId: before.userId.toString(),
                type: NotificationType.APPLICATION_STATUS_UPDATE,
                title: 'More information needed',
                message: `We need more information about your trainer application: ${text.slice(0, 300)}`,
                link: '/trainer/apply',
            });
        } catch (notifError) {
            console.error('❌ Error creating needs-info notification:', notifError);
        }

        return { success: true, data: { profile: { _id: profileId }, message: 'Request sent to the applicant' } };
    } catch (error: any) {
        return { success: false, error: { message: error.message || 'Failed to request info', code: 'REQUEST_INFO_ERROR' } };
    }
}
