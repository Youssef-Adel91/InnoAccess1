'use server';

import { assertRole } from '@/lib/viewer';
import { TRAINER_OR_COMPANY_ROLES } from '@/lib/roles';

async function verifyTrainerAccess() {
    const viewer = await assertRole(TRAINER_OR_COMPANY_ROLES, 'Unauthorized - insufficient permissions to manage courses');
    return { userId: viewer.userId, viewer };
}

import { connectDB } from '@/lib/db';
import Course, { CourseStatus, getPublishBlocker } from '@/models/Course';
import { CourseType } from '@/types/course';
import Category from '@/models/Category';
import { Types } from 'mongoose';
import { parseYoutubeVideoId, youtubeWatchUrl } from '@/lib/videoLinks';
import { recordTransition } from '@/lib/audit';

/**
 * Create a new course
 */
export async function createCourse(data: {
    title: string;
    description: string;
    categoryId: string;
    isFree: boolean;
    price?: number;
    originalPrice?: number;
    thumbnail?: string;
    courseType?: CourseType;
    liveSession?: {
        startDate: string;
        durationMinutes: number;
        zoomMeetingLink: string;
        instructions?: string;
    };
    allowedRoles?: string[];
}) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        // Validate category exists
        const category = await Category.findById(data.categoryId);
        if (!category) {
            throw new Error('Invalid category');
        }

        // Validate price for paid courses
        if (!data.isFree && (!data.price || data.price < 0)) {
            throw new Error('Price is required for paid courses');
        }

        const courseType = data.courseType || CourseType.RECORDED;

        // Validate live session data if LIVE course
        if (courseType === CourseType.LIVE) {
            if (!data.liveSession) {
                throw new Error('Live session details are required for LIVE courses');
            }

            const startDate = new Date(data.liveSession.startDate);
            if (startDate <= new Date()) {
                throw new Error('Workshop start date must be in the future');
            }
        }

        // Create course
        const course = await Course.create({
            title: data.title,
            description: data.description,
            categoryId: new Types.ObjectId(data.categoryId),
            trainerId: userId,
            isFree: data.isFree,
            price: data.isFree ? 0 : (data.price || 0),
            originalPrice: data.isFree ? undefined : (data.originalPrice || undefined),
            thumbnail: data.thumbnail,
            courseType,
            liveSession: courseType === CourseType.LIVE && data.liveSession ? {
                startDate: new Date(data.liveSession.startDate),
                durationMinutes: data.liveSession.durationMinutes,
                zoomMeetingLink: data.liveSession.zoomMeetingLink,
                instructions: data.liveSession.instructions,
                isRecordingAvailable: false,
            } : undefined,
            modules: [],
            enrollmentCount: 0,
            rating: 0,
            isPublished: false,
            isDeleted: false,
            allowedRoles: data.allowedRoles || ['user', 'company', 'trainer', 'admin', 'volunteer'],
        });

        console.log('✅ Course created:', course._id, 'Type:', courseType);

        return {
            success: true,
            data: {
                courseId: course._id.toString(),
                message: 'Course created successfully',
            },
        };
    } catch (error: any) {
        console.error('❌ Create course error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to create course',
                code: 'CREATE_COURSE_ERROR',
            },
        };
    }
}

/**
 * Add module to course
 */
export async function addModule(courseId: string, data: {
    title: string;
    description?: string;
    order: number;
}) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        // Find course and verify ownership
        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        // Add module
        course.modules.push({
            title: data.title,
            description: data.description,
            videos: [],
            order: data.order,
        } as any);

        await course.save();

        console.log('✅ Module added to course:', courseId);

        // Serialize to avoid circular references
        const addedModule = JSON.parse(JSON.stringify(course.modules[course.modules.length - 1]));

        return {
            success: true,
            data: {
                module: addedModule,
                message: 'Module added successfully',
            },
        };
    } catch (error: any) {
        console.error('❌ Add module error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to add module',
                code: 'ADD_MODULE_ERROR',
            },
        };
    }
}

/**
 * Get trainer's courses
 */
export async function getTrainerCourses() {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const courses = await Course.find({
            trainerId: userId,
            isDeleted: false,
        })
            .populate('categoryId', 'name slug')
            .sort({ createdAt: -1 })
            .lean();

        return {
            success: true,
            data: {
                courses: JSON.parse(JSON.stringify(courses)),
            },
        };
    } catch (error: any) {
        console.error('❌ Get trainer courses error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to fetch courses',
                code: 'GET_COURSES_ERROR',
            },
        };
    }
}

/**
 * Get single course (with ownership check)
 */
export async function getCourseForManagement(courseId: string) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId)
            .populate('categoryId', 'name slug')
            .lean();

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only manage your own courses');
        }

        return {
            success: true,
            data: {
                course: JSON.parse(JSON.stringify(course)),
            },
        };
    } catch (error: any) {
        console.error('❌ Get course error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to fetch course',
                code: 'GET_COURSE_ERROR',
            },
        };
    }
}

/**
 * Get all categories
 */
export async function getAllCategories() {
    try {
        await connectDB();

        const categories = await Category.find().sort({ name: 1 }).lean();

        return {
            success: true,
            data: {
                categories: JSON.parse(JSON.stringify(categories)),
            },
        };
    } catch (error: any) {
        console.error('❌ Get categories error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to fetch categories',
                code: 'GET_CATEGORIES_ERROR',
            },
        };
    }
}

/**
 * Publish/Unpublish course
 */
export async function publishCourse(courseId: string, isPublishing: boolean) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only publish your own courses');
        }

        // Instead of setting isPublished directly, we set the status.
        // The Mongoose pre-save hook handles the isPublished boolean automatically.
        if (isPublishing) {
            const blocker = getPublishBlocker(course, { requireApproved: false });
            if (blocker) throw new Error(blocker);
            course.status = CourseStatus.PENDING_APPROVAL;
            // course.isPublished will be forced to false by the hook since status !== PUBLISHED
        } else {
            course.status = CourseStatus.DRAFT;
        }
        await course.save();

        console.log(`✅ Course status updated to ${course.status}:`, courseId);

        return {
            success: true,
            data: {
                message: isPublishing 
                    ? 'Course submitted for admin approval' 
                    : 'Course moved back to draft',
            },
        };
    } catch (error: any) {
        console.error('❌ Publish course error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to publish course',
                code: 'PUBLISH_COURSE_ERROR',
            },
        };
    }
}

/**
 * Delete module from course
 */
export async function deleteModule(courseId: string, moduleIndex: number) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        if (!course.modules[moduleIndex]) {
            throw new Error('Module not found');
        }

        course.modules.splice(moduleIndex, 1);
        await course.save();

        console.log('✅ Module deleted from course:', courseId);

        return {
            success: true,
            data: {
                message: 'Module deleted successfully',
            },
        };
    } catch (error: any) {
        console.error('❌ Delete module error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to delete module',
                code: 'DELETE_MODULE_ERROR',
            },
        };
    }
}

/**
 * Delete video from module
 */
export async function deleteVideo(courseId: string, moduleIndex: number, videoIndex: number) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        const module = course.modules[moduleIndex];
        if (!module) {
            throw new Error('Module not found');
        }

        if (!module.videos[videoIndex]) {
            throw new Error('Video not found');
        }

        module.videos.splice(videoIndex, 1);
        await course.save();

        console.log('✅ Video deleted from module');

        return {
            success: true,
            data: {
                message: 'Video deleted successfully',
            },
        };
    } catch (error: any) {
        console.error('❌ Delete video error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to delete video',
                code: 'DELETE_VIDEO_ERROR',
            },
        };
    }
}

/**
 * Update module title/description
 */
export async function updateModule(
    courseId: string,
    moduleIndex: number,
    data: { title?: string; description?: string }
) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        const module = course.modules[moduleIndex];
        if (!module) {
            throw new Error('Module not found');
        }

        if (data.title) module.title = data.title;
        if (data.description !== undefined) module.description = data.description;

        await course.save();

        console.log('✅ Module updated');

        return {
            success: true,
            data: {
                message: 'Module updated successfully',
                module: JSON.parse(JSON.stringify(module)),
            },
        };
    } catch (error: any) {
        console.error('❌ Update module error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to update module',
                code: 'UPDATE_MODULE_ERROR',
            },
        };
    }
}

/**
 * Update live session links and details
 */
export async function updateLiveSessionLinks(
    courseId: string,
    data: {
        zoomMeetingLink?: string;
        zoomRecordingLink?: string;
        instructions?: string;
    }
) {
    try {
        const { userId } = await verifyTrainerAccess();

        await connectDB();

        const course = await Course.findById(courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        if (course.courseType !== CourseType.LIVE) {
            throw new Error('This action is only available for LIVE courses');
        }

        if (!course.liveSession) {
            throw new Error('Live session not found');
        }

        // Update fields if provided
        if (data.zoomMeetingLink !== undefined) {
            course.liveSession.zoomMeetingLink = data.zoomMeetingLink;
        }
        if (data.zoomRecordingLink !== undefined) {
            course.liveSession.zoomRecordingLink = data.zoomRecordingLink;
            course.liveSession.isRecordingAvailable = !!data.zoomRecordingLink;
        }
        if (data.instructions !== undefined) {
            course.liveSession.instructions = data.instructions;
        }

        await course.save();

        console.log('✅ Live session links updated:', courseId);

        return {
            success: true,
            data: {
                message: 'Live session updated successfully',
            },
        };
    } catch (error: any) {
        console.error('❌ Update live session error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to update live session',
                code: 'UPDATE_LIVE_SESSION_ERROR',
            },
        };
    }
}

/**
 * Save a YouTube video lesson to a course module
 *
 * This is a server action called by the YouTubeUploader component.
 * It validates YouTube URL, extracts video ID, and saves to MongoDB.
 */
export async function saveYouTubeLesson(data: {
    courseId: string;
    moduleIndex: number;
    videoData: {
        title: string;
        youtubeUrl: string;
        transcript: string;
        order: number;
        isFreePreview?: boolean;
    };
}) {
    try {
        const { userId, viewer } = await verifyTrainerAccess();

        await connectDB();

        // Validate the YouTube URL on the server and keep only the video id.
        const videoId = parseYoutubeVideoId(data.videoData.youtubeUrl);
        if (!videoId) {
            throw new Error('Invalid YouTube URL. Please enter a valid YouTube video link.');
        }

        // Find course and verify ownership
        const course = await Course.findById(data.courseId);

        if (!course) {
            throw new Error('Course not found');
        }

        if (course.trainerId.toString() !== userId) {
            throw new Error('Unauthorized - you can only modify your own courses');
        }

        const module = course.modules[data.moduleIndex];
        if (!module) {
            throw new Error('Module not found');
        }

        if (!data.videoData.title) throw new Error('Video title is required');
        if (!data.videoData.transcript) throw new Error('Transcript is required for accessibility');

        // Build the video object with YouTube type
        // Path A with the trainer's own YouTube video: reviewed like any other lesson.
        const newVideo = {
            _id: new Types.ObjectId(),
            title: data.videoData.title,
            videoType: 'youtube', // VideoType.YOUTUBE
            bunnyVideoId: '',     // Not applicable for YouTube videos
            youtubeUrl: youtubeWatchUrl(videoId),
            youtubeVideoId: videoId,
            transcript: data.videoData.transcript,
            duration: 0,          // YouTube video duration not available without YouTube API
            order: data.videoData.order,
            status: 'submitted',
            uploadedBy: userId,
            uploadedAt: new Date(),
            isFreePreview: data.videoData.isFreePreview ?? false,
            submissionPath: 'platform',
            storage: 'youtube_unlisted',
            statusChangedAt: new Date(),
            statusChangedBy: userId,
        };

        module.videos.push(newVideo as any);
        await course.save();
        await recordTransition({
            entityType: 'lesson',
            entityId: String(newVideo._id),
            courseId: String(course._id),
            actor: viewer,
            from: null,
            to: 'submitted',
            meta: { path: 'platform', youtube: true },
        });

        console.log('✅ YouTube lesson saved:', videoId);

        return {
            success: true,
            data: {
                youtubeVideoId: videoId,
                status: 'submitted',
                message: 'Lesson sent for review',
            },
        };
    } catch (error: any) {
        console.error('❌ Save YouTube lesson error:', error);
        return {
            success: false,
            error: {
                message: error.message || 'Failed to save YouTube lesson',
                code: 'SAVE_YOUTUBE_LESSON_ERROR',
            },
        };
    }
}
/**
 * Alias: get courses for the current creator (trainer OR company)
 * Used by company dashboard so it doesn't need its own separate action.
 */
export async function getCreatorCourses() {
    return getTrainerCourses();
}

