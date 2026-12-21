import mongoose, { Schema, Model, Document } from 'mongoose';

/**
 * User Roles Enum
 */
export enum UserRole {
    USER = 'user',
    COMPANY = 'company',
    TRAINER = 'trainer',
    ADMIN = 'admin',
    VOLUNTEER = 'volunteer',
    // Mirrors of the narrower admin roles (display and reporting only; Clerk decides access).
    CONTENT_ADMIN = 'content_admin',
    TRAINER_ADMIN = 'trainer_admin',
    SUPPORT_ADMIN = 'support_admin',
}

/**
 * Accessibility Settings Interface
 */
export interface IAccessibilitySettings {
    fontSize: 'small' | 'medium' | 'large' | 'extra-large';
    highContrast: boolean;
    reduceMotion: boolean;
    screenReaderOptimized: boolean;
}

/**
 * User Profile Interface
 */
export interface IUserProfile {
    bio?: string;
    phone?: string;
    location?: string;
    website?: string;
    avatar?: string; // Cloudinary URL
    companyName?: string; // For company users
    companyLogo?: string; // For company users
    companyBio?: string; // For company users - description for admin review
    facebook?: string; // Social media links
    linkedin?: string;
    twitter?: string;
    instagram?: string;
    accessibilityScore?: number; // For company users (1-10)
}

/**
 * User Document Interface
 */
export interface IUser extends Document<string> {
    _id: string;
    name: string;
    email: string;
    password?: string; // Optional — not set for Google OAuth users
    authProvider?: 'credentials' | 'google'; // Auth method
    role: UserRole;
    profile?: IUserProfile;
    accessibilitySettings: IAccessibilitySettings;
    isApproved: boolean; // For company accounts
    isActive: boolean;
    isVerified: boolean; // Email verification status
    needsOnboarding: boolean; // True for new Google OAuth users until role is selected
    verificationToken?: string; // Hashed OTP for email verification
    verificationTokenExpiry?: Date; // OTP expiry (15 minutes)
    resetPasswordToken?: string; // For password reset flow
    resetPasswordExpires?: Date; // Token expiry (1 hour)

    // ── Affiliate Marketing (Volunteer role only) ────────────────────────────
    /**
     * Unique affiliate code in the format VOL_XXXXXX.
     * Generated lazily on first visit to the affiliate dashboard — NOT at registration.
     * Null for all non-volunteer users.
     */
    affiliateCode?: string;
    /** Timestamp of when the code was first generated */
    affiliateCodeGeneratedAt?: Date;

    createdAt: Date;
    updatedAt: Date;
}

/**
 * Accessibility Settings Schema
 */
const AccessibilitySettingsSchema = new Schema<IAccessibilitySettings>({
    fontSize: {
        type: String,
        enum: ['small', 'medium', 'large', 'extra-large'],
        default: 'medium',
    },
    highContrast: {
        type: Boolean,
        default: false,
    },
    reduceMotion: {
        type: Boolean,
        default: false,
    },
    screenReaderOptimized: {
        type: Boolean,
        default: false,
    },
});

/**
 * User Profile Schema
 */
const UserProfileSchema = new Schema<IUserProfile>({
    bio: String,
    phone: String,
    location: String,
    website: String,
    avatar: String,
    companyName: String,
    companyLogo: String,
    companyBio: String, // Company description for admin review
    facebook: String,
    linkedin: String,
    twitter: String,
    instagram: String,
    accessibilityScore: {
        type: Number,
        min: 1,
        max: 10,
    },
});

/**
 * User Schema
 */
const UserSchema = new Schema<IUser>(
    {
        _id: { type: String },
        name: {
            type: String,
            required: [true, 'Name is required'],
            trim: true,
            minlength: [1, 'Name must be at least 1 character'], // Relaxed: Google may return short names
            maxlength: [100, 'Name cannot exceed 100 characters'],
        },
        email: {
            type: String,
            required: [true, 'Email is required'],
            unique: true,
            lowercase: true,
            trim: true,
            match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
        },
        password: {
            type: String,
            // Only required for credential-based users, NOT for Google OAuth
            required: function (this: IUser) {
                return this.authProvider === 'credentials' || this.authProvider == null;
            },
            minlength: [8, 'Password must be at least 8 characters'],
            select: false, // Don't return password by default
        },
        authProvider: {
            type: String,
            enum: ['credentials', 'google'],
            default: 'credentials',
        },
        role: {
            type: String,
            enum: Object.values(UserRole),
            default: UserRole.USER,
        },
        profile: {
            type: UserProfileSchema,
            default: {},
        },
        accessibilitySettings: {
            type: AccessibilitySettingsSchema,
            default: {},
        },
        isApproved: {
            type: Boolean,
            default: function (this: IUser) {
                // Companies require approval, others are auto-approved
                return this.role !== UserRole.COMPANY;
            },
        },
        isActive: {
            type: Boolean,
            default: true,
        },
        isVerified: {
            type: Boolean,
            default: false,
        },
        needsOnboarding: {
            type: Boolean,
            default: false,
        },
        verificationToken: {
            type: String,
            select: false, // Don't return by default
        },
        verificationTokenExpiry: {
            type: Date,
            select: false, // Don't return by default
        },
        resetPasswordToken: {
            type: String,
            select: false, // Don't return by default
        },
        resetPasswordExpires: {
            type: Date,
            select: false, // Don't return by default
        },

        // ── Affiliate Marketing ───────────────────────────────────────────────
        affiliateCode: {
            type:      String,
            uppercase: true,
            trim:      true,
            match:     [/^VOL_[A-Z0-9]{6}$/, 'Invalid affiliate code format'],
            // unique + sparse index defined below
            // sparse: only volunteers who have generated a code are indexed
        },
        affiliateCodeGeneratedAt: {
            type: Date,
        },
    },
    {
        timestamps: true,
    }
);

// Indexes for performance
// Note: email index is automatically created by unique: true constraint
UserSchema.index({ role: 1 });
UserSchema.index({ isApproved: 1, role: 1 });
UserSchema.index({ verificationToken: 1 });
// Affiliate code — sparse so only volunteers with a code are indexed
// unique ensures no two volunteers can ever share the same code
UserSchema.index({ affiliateCode: 1 }, { unique: true, sparse: true });
// FIX: compound index to efficiently surface ghost (inactive) accounts by email
UserSchema.index({ email: 1, isActive: 1 });

// Prevent returning password in JSON
UserSchema.methods.toJSON = function () {
    const userObject = this.toObject();
    delete userObject.password;
    return userObject;
};

/**
 * User Model
 */
const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);

export default User;
