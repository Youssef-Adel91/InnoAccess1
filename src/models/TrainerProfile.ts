import mongoose, { Schema, Model, Document, Types } from 'mongoose';

/**
 * Trainer application status.
 * NEW / IN_REVIEW / ACCEPTED / REJECTED / NEEDS_INFO is the pipeline (lib/applicationStatus).
 * PENDING and APPROVED are legacy values that older documents still hold; they read as
 * NEW and ACCEPTED until scripts/migrate-pipeline-statuses.ts rewrites them.
 */
export enum TrainerStatus {
    NEW = 'new',
    IN_REVIEW = 'in_review',
    ACCEPTED = 'accepted',
    REJECTED = 'rejected',
    NEEDS_INFO = 'needs_info',
    /** @deprecated legacy, reads as NEW */
    PENDING = 'pending',
    /** @deprecated legacy, reads as ACCEPTED */
    APPROVED = 'approved',
}

/**
 * Trainer Profile Document Interface
 */
export interface ITrainerProfile extends Document {
    userId: string; // 1-to-1 relationship with User
    bio: string;
    linkedInUrl?: string;
    websiteUrl?: string;
    cvUrl: string; // Vercel Blob URL
    specialization: string;
    /** Title of the first course the applicant wants to teach (required for new applications). */
    courseTitle?: string;
    /** Link to a short sample video (required for new applications). */
    sampleVideoUrl?: string;
    status: TrainerStatus;
    rejectionReason?: string;
    rejectedAt?: Date; // When the application was rejected (for 24h cooldown)
    /** What the reviewer asked for when the status is needs_info. */
    infoRequest?: string;
    /** Who made the last decision, and when the status last changed. */
    decidedBy?: string;
    statusChangedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

/**
 * Trainer Profile Schema
 */
const TrainerProfileSchema = new Schema<ITrainerProfile>(
    {
        userId: {
            type: String,
            ref: 'User',
            required: [true, 'User ID is required'],
            unique: true, // Ensures 1-to-1 relationship
        },
        bio: {
            type: String,
            required: [true, 'Bio is required'],
            minlength: [50, 'Bio must be at least 50 characters'],
            maxlength: [2000, 'Bio cannot exceed 2000 characters'],
        },
        linkedInUrl: {
            type: String,
            match: [
                /^https?:\/\/(www\.)?linkedin\.com\/(in|company|school)\/.+$/i,
                'Please enter a valid LinkedIn URL',
            ],
        },
        websiteUrl: {
            type: String,
            match: [
                /^https?:\/\/.+/,
                'Please enter a valid URL',
            ],
        },
        cvUrl: {
            type: String,
            required: [true, 'CV is required'],
        },
        specialization: {
            type: String,
            required: [true, 'Specialization is required'],
            trim: true,
        },
        courseTitle: {
            type: String,
            trim: true,
            maxlength: [200, 'Course title cannot exceed 200 characters'],
        },
        sampleVideoUrl: {
            type: String,
            trim: true,
            maxlength: [2048, 'Sample video link is too long'],
        },
        status: {
            type: String,
            enum: Object.values(TrainerStatus),
            default: TrainerStatus.NEW,
        },
        infoRequest: {
            type: String,
            maxlength: [1000, 'Request cannot exceed 1000 characters'],
        },
        decidedBy: { type: String },
        statusChangedAt: { type: Date },
        rejectionReason: {
            type: String,
            maxlength: [1000, 'Rejection reason cannot exceed 1000 characters'],
        },
        rejectedAt: {
            type: Date,
        },
    },
    {
        timestamps: true,
    }
);

// Indexes for performance
TrainerProfileSchema.index({ userId: 1 }, { unique: true });
TrainerProfileSchema.index({ status: 1 });
TrainerProfileSchema.index({ createdAt: -1 });

/**
 * Trainer Profile Model
 */
const TrainerProfile: Model<ITrainerProfile> =
    mongoose.models.TrainerProfile ||
    mongoose.model<ITrainerProfile>('TrainerProfile', TrainerProfileSchema);

export default TrainerProfile;
