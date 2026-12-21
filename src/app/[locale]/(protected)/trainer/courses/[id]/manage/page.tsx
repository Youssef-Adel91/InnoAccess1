'use client';

import { formatCurrency } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { useUser } from '@clerk/nextjs';
import { useParams } from 'next/navigation';
import { useRouter } from '@/i18n/navigation';
import { getCourseForManagement, addModule, publishCourse, deleteModule, deleteVideo, updateModule } from '@/app/actions/courseManagement';
import { saveLessonVideo } from '@/app/actions/bunnyUpload';
import { VideoUploader } from '@/components/trainer/VideoUploader';
import { YouTubeUploader } from '@/components/trainer/YouTubeUploader';
import { YoutubeRequestForm } from '@/components/trainer/YoutubeRequestForm';
import { LessonNextAction, LessonStatusBadge } from '@/components/trainer/LessonNextAction';
import { readLessonStatus } from '@/lib/lessonStatus';
import LiveCourseManagement from '@/components/trainer/LiveCourseManagement';
import { ArrowLeft, Plus, ChevronDown, ChevronUp, Video, CheckCircle, Clock, XCircle, Trash2, Edit2, Youtube, Upload, Share2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { useTranslations, useLocale } from 'next-intl';

type CourseStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'PUBLISHED' | 'REJECTED';

interface Course {
    _id: string;
    title: string;
    description: string;
    categoryId: {
        name: string;
    };
    isFree: boolean;
    price: number;
    thumbnail?: string;
    modules: Module[];
    /** Canonical state-machine field — always prefer this over isPublished */
    status: CourseStatus;
    isPublished: boolean;
    courseType: 'RECORDED' | 'LIVE';
    liveSession?: {
        startDate: string | Date;
        durationMinutes: number;
        zoomMeetingLink: string;
        zoomRecordingLink?: string;
        isRecordingAvailable: boolean;
        instructions?: string;
    };
}

interface Module {
    _id: string;
    title: string;
    description?: string;
    videos: VideoLesson[];
    order: number;
}

interface VideoLesson {
    _id: string;
    title: string;
    videoType?: 'upload' | 'youtube'; // NEW: video source type
    bunnyVideoId?: string;
    youtubeUrl?: string;              // NEW: YouTube URL for youtube-type lessons
    /** Pipeline status; old lessons may still hold pending / approved / rejected. */
    status: string;
    rejectionReason?: string;
    transcript?: string;
    submissionPath?: 'platform' | 'youtube';
    storage?: string;
    driveLink?: string;
    youtubeVideoId?: string;
    duration: number;
    isFreePreview: boolean;
}

export default function ManageCoursePage() {
    const { user, isLoaded, isSignedIn } = useUser();
    const router = useRouter();
    const params = useParams();
    const courseId = params.id as string;
    const t = useTranslations('Trainer.manageCourse');
    const locale = useLocale();

    const [course, setCourse] = useState<Course | null>(null);
    const [showToast, setShowToast] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set());
    const [showAddModule, setShowAddModule] = useState(false);
    const [showAddLesson, setShowAddLesson] = useState<string | null>(null);
    // Track which video type (upload or youtube) is selected per module add-lesson panel
    const [lessonVideoType, setLessonVideoType] = useState<Record<string, 'upload' | 'youtube' | 'inno_youtube'>>({});

    // Add Module State
    const [newModuleTitle, setNewModuleTitle] = useState('');
    const [addingModule, setAddingModule] = useState(false);

    // Check authorization — both trainer and company can manage their courses
    // Fetch course — allowed for trainer and company
    useEffect(() => {
        if (isSignedIn) {
            fetchCourse();
        }
    }, [isSignedIn, courseId]);

    const fetchCourse = async (quiet = false) => {
        if (!quiet) setLoading(true);
        setError(null);

        try {
            const result = await getCourseForManagement(courseId);

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to fetch course');
            }

            setCourse(result.data?.course || null);
            // Expand first module by default (only on the first load, so a refresh keeps the view)
            if (!quiet) setExpandedModules(new Set([result.data?.course?.modules?.[0]?._id ?? ''].filter(Boolean)));
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const toggleModule = (moduleId: string) => {
        setExpandedModules((prev) => {
            const newSet = new Set(prev);
            if (newSet.has(moduleId)) {
                newSet.delete(moduleId);
            } else {
                newSet.add(moduleId);
            }
            return newSet;
        });
    };

    const handleAddModule = async (e: React.FormEvent) => {
        e.preventDefault();
        setAddingModule(true);
        setError(null);

        try {
            const result = await addModule(courseId, {
                title: newModuleTitle,
                order: (course?.modules.length || 0) + 1,
            });

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to add module');
            }

            // Refresh course
            await fetchCourse();
            setNewModuleTitle('');
            setShowAddModule(false);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setAddingModule(false);
        }
    };

    const handleVideoUploadSuccess = async (data: any, moduleIndex: number) => {
        console.log('Video uploaded successfully:', data);
        setShowAddLesson(null);
        await fetchCourse(); // Refresh to show new lesson
    };

    const handleShare = async () => {
        if (!course) return;
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        const url = `${baseUrl}/${locale}/courses/${courseId}`;
        const template = t('shareTemplate', { courseTitle: course.title, url });
        try {
            await navigator.clipboard.writeText(template);
            setShowToast(true);
            setTimeout(() => setShowToast(false), 3000);
        } catch (err) {
            console.error('Failed to copy text', err);
        }
    };

    const handlePublish = async () => {
        if (!course) return;

        // PUBLISHED → Unpublish (revert to DRAFT)
        // DRAFT | REJECTED → Submit for approval (→ PENDING_APPROVAL)
        // PENDING_APPROVAL → button is disabled; this branch is unreachable
        const isPublishing = course.status !== 'PUBLISHED';

        setError(null);
        try {
            const result = await publishCourse(courseId, isPublishing);

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to update course status');
            }

            await fetchCourse(); // Refresh to update status
        } catch (err: any) {
            setError(err.message);
        }
    };

    /** Returns a colour-coded pill for the course's current status enum */
    const getCoursStatusBadge = (status: CourseStatus) => {
        const styles: Record<CourseStatus, string> = {
            PUBLISHED:        'bg-green-100 text-green-800',
            PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
            DRAFT:            'bg-gray-100 text-gray-700',
            REJECTED:         'bg-red-100 text-red-800',
        };
        const labels: Record<CourseStatus, string> = {
            PUBLISHED:        'Published',
            PENDING_APPROVAL: 'Pending Approval',
            DRAFT:            'Draft',
            REJECTED:         'Rejected',
        };
        return (
            <span className={`px-3 py-1 rounded-full font-medium text-sm ${styles[status] ?? styles.DRAFT}`}>
                {labels[status] ?? status}
            </span>
        );
    };

    /** Returns publish button label & disabled state from current status */
    const getPublishButton = (status: CourseStatus) => {
        if (status === 'PUBLISHED') {
            return { label: 'Unpublish', disabled: false, cls: 'bg-gray-600 hover:bg-gray-700 text-white' };
        }
        if (status === 'PENDING_APPROVAL') {
            return { label: 'Pending Admin Approval…', disabled: true, cls: 'bg-amber-400 text-white cursor-not-allowed opacity-70' };
        }
        // DRAFT or REJECTED
        return { label: 'Submit for Approval', disabled: false, cls: 'bg-green-600 hover:bg-green-700 text-white' };
    };

    const handleDeleteModule = async (moduleIndex: number) => {
        if (!confirm('Are you sure you want to delete this module? This action cannot be undone.')) {
            return;
        }

        setError(null);
        try {
            const result = await deleteModule(courseId, moduleIndex);

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to delete module');
            }

            await fetchCourse();
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleDeleteVideo = async (moduleIndex: number, videoIndex: number) => {
        if (!confirm('Are you sure you want to delete this video? This action cannot be undone.')) {
            return;
        }

        setError(null);
        try {
            const result = await deleteVideo(courseId, moduleIndex, videoIndex);

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to delete video');
            }

            await fetchCourse();
        } catch (err: any) {
            setError(err.message);
        }
    };

    const handleEditModule = async (moduleIndex: number) => {
        const module = course?.modules[moduleIndex];
        if (!module) return;

        const newTitle = prompt('Enter new module title:', module.title);
        if (!newTitle || newTitle === module.title) return;

        setError(null);
        try {
            const result = await updateModule(courseId, moduleIndex, { title: newTitle });

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to update module');
            }

            await fetchCourse();
        } catch (err: any) {
            setError(err.message);
        }
    };


    const getVideoIcon = (video: VideoLesson) => {
        if (video.videoType === 'youtube') {
            return <Youtube className="h-5 w-5 text-red-500 mr-3" aria-label="YouTube video" />;
        }
        return <Video className="h-5 w-5 text-gray-400 mr-3" aria-label="Uploaded video" />;
    };


    if (!isLoaded || loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    if (!isSignedIn || !course) {
        return null;
    }

    return (
        <div className="min-h-screen bg-gray-50 py-8">
            {/* Toast Notification */}
            {showToast && (
                <div className="fixed bottom-4 right-4 bg-gray-900 text-white px-6 py-3 rounded-lg shadow-lg flex items-center z-50">
                    <CheckCircle className="h-5 w-5 text-green-400 mr-2" />
                    {t('shareCopied')}
                </div>
            )}
            <div className="max-w-5xl mx-auto px-4">
                {/* Back Link */}
                <Link
                    href="/trainer/courses"
                    className="inline-flex items-center text-gray-600 hover:text-gray-900 mb-6"
                >
                    <ArrowLeft className="h-5 w-5 mr-2" />
                    Back to Dashboard
                </Link>

                {/* Course Header */}
                <div className="bg-white rounded-lg shadow-md p-6 mb-6">
                    <div className="flex items-start justify-between">
                        <div className="flex-1">
                            <h1 className="text-2xl font-bold text-gray-900 mb-2">{course.title}</h1>
                            <div className="flex items-center space-x-4 text-sm text-gray-600">
                                <span className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full font-medium">
                                    {course.categoryId.name}
                                </span>
                                <span className="font-semibold text-gray-900">
                                    {course.isFree ? 'Free Course' : formatCurrency(course.price, locale)}
                                </span>
                                {/* 4-state status badge — driven by the canonical status enum */}
                                {getCoursStatusBadge(course.status ?? (course.isPublished ? 'PUBLISHED' : 'DRAFT'))}
                            </div>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-3">
                            <button
                                onClick={handleShare}
                                className="inline-flex items-center justify-center px-6 py-2 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg font-medium transition-colors border border-blue-200"
                            >
                                <Share2 className="h-4 w-4 mr-2" />
                                {t('shareCourse')}
                            </button>
                            {/* State-machine publish button */}
                            {(() => {
                                const btn = getPublishButton(course.status ?? (course.isPublished ? 'PUBLISHED' : 'DRAFT'));
                                return (
                                    <button
                                        onClick={handlePublish}
                                        disabled={btn.disabled}
                                        title={btn.disabled ? 'Awaiting admin review before this course goes live' : undefined}
                                        className={`px-6 py-2 rounded-lg font-medium transition-colors ${btn.cls}`}
                                    >
                                        {btn.label}
                                    </button>
                                );
                            })()}
                        </div>
                    </div>
                </div>

                {/* Error Message */}
                {error && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
                        <p className="text-red-800">{error}</p>
                    </div>
                )}

                {/* Conditional Rendering: LIVE vs RECORDED Course Management */}
                {course.courseType === 'LIVE' ? (
                    /* LIVE Course: Show Zoom Link Management */
                    <LiveCourseManagement course={course} onUpdate={fetchCourse} />
                ) : (
                    /* RECORDED Course: Show Module Management */
                    <div className="mb-6">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-xl font-bold text-gray-900">Course Content</h2>
                            <button
                                onClick={() => setShowAddModule(!showAddModule)}
                                className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
                            >
                                <Plus className="h-5 w-5 mr-2" />
                                Add Module
                            </button>
                        </div>

                        {/* Add Module Form */}
                        {showAddModule && (
                            <form onSubmit={handleAddModule} className="bg-white rounded-lg shadow-md p-6 mb-4">
                                <h3 className="font-semibold text-gray-900 mb-4">New Module</h3>
                                <input
                                    type="text"
                                    value={newModuleTitle}
                                    onChange={(e) => setNewModuleTitle(e.target.value)}
                                    required
                                    placeholder="Module Title (e.g., Introduction to React)"
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg mb-4 focus:ring-2 focus:ring-blue-500"
                                />
                                <div className="flex justify-end space-x-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowAddModule(false)}
                                        className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={addingModule}
                                        className="px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-300"
                                    >
                                        {addingModule ? 'Adding...' : 'Add Module'}
                                    </button>
                                </div>
                            </form>
                        )}

                        {/* Modules List (Accordion) */}
                        {course.modules.length === 0 ? (
                            <div className="bg-white rounded-lg shadow-md p-12 text-center">
                                <Video className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                                    No modules yet
                                </h3>
                                <p className="text-gray-600 mb-4">
                                    Start by adding your first module
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                {course.modules.map((module, moduleIndex) => (
                                    <div key={module._id} className="bg-white rounded-lg shadow-md overflow-hidden">
                                        {/* Module Header */}
                                        <div className="px-6 py-4 flex items-center justify-between hover:bg-gray-50">
                                            <button
                                                onClick={() => toggleModule(module._id)}
                                                className="flex-1 flex items-center text-left"
                                            >
                                                <span className="text-sm font-medium text-gray-500 mr-4">
                                                    Module {module.order}
                                                </span>
                                                <h3 className="text-lg font-semibold text-gray-900">
                                                    {module.title}
                                                </h3>
                                                <span className="ml-4 text-sm text-gray-500">
                                                    ({module.videos?.length || 0} lessons)
                                                </span>
                                                <span className="ml-4">
                                                    {expandedModules.has(module._id) ? (
                                                        <ChevronUp className="h-5 w-5 text-gray-500" />
                                                    ) : (
                                                        <ChevronDown className="h-5 w-5 text-gray-500" />
                                                    )}
                                                </span>
                                            </button>

                                            {/* Module Actions */}
                                            <div className="flex items-center space-x-2">
                                                <button
                                                    onClick={() => handleEditModule(moduleIndex)}
                                                    className="p-2 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                                    title="Edit module"
                                                >
                                                    <Edit2 className="h-4 w-4" />
                                                </button>
                                                <button
                                                    onClick={() => handleDeleteModule(moduleIndex)}
                                                    className="p-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                                                    title="Delete module"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Module Content (Expandable) */}
                                        {expandedModules.has(module._id) && (
                                            <div className="px-6 pb-6 border-t">
                                                {/* Lessons List */}
                                                {module.videos && module.videos.length > 0 && (
                                                    <div className="mt-4 space-y-3">
                                                        {module.videos.map((video, videoIndex) => (
                                                            <div
                                                                key={video._id}
                                                                className="p-4 bg-gray-50 rounded-lg"
                                                            >
                                                            <div className="flex items-center justify-between">
                                                                <div className="flex items-center flex-1">
                                                                    {getVideoIcon(video)}
                                                                    <div className="flex-1">
                                                                        <p className="font-medium text-gray-900">
                                                                            {video.title}
                                                                        </p>
                                                                        <p className="text-sm text-gray-600">
                                                                            {Math.floor(video.duration / 60)}:{(video.duration % 60).toString().padStart(2, '0')} min
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center space-x-3">
                                                                    {video.isFreePreview && (
                                                                        <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs font-medium rounded">
                                                                            Free Preview
                                                                        </span>
                                                                    )}
                                                                    <LessonStatusBadge status={readLessonStatus(video.status)} />
                                                                    <button
                                                                        onClick={() => handleDeleteVideo(moduleIndex, videoIndex)}
                                                                        className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
                                                                        title="Delete video"
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <LessonNextAction
                                                                courseId={courseId}
                                                                moduleIndex={moduleIndex}
                                                                lesson={video}
                                                                onChanged={() => fetchCourse(true)}
                                                            />
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Add Lesson Button */}
                                                <button
                                                    onClick={() => setShowAddLesson(module._id)}
                                                    className="mt-4 w-full px-4 py-3 border-2 border-dashed border-gray-300 rounded-lg text-gray-600 hover:border-blue-400 hover:text-blue-700 transition-colors text-sm font-medium"
                                                    aria-expanded={showAddLesson === module._id}
                                                    aria-controls={`lesson-panel-${module._id}`}
                                                >
                                                    + Add Lesson
                                                </button>

                                                {/* Add Lesson Panel */}
                                                {showAddLesson === module._id && (
                                                    <div
                                                        id={`lesson-panel-${module._id}`}
                                                        className="mt-4 p-6 bg-blue-50 border border-blue-200 rounded-lg"
                                                    >
                                                        <h4 className="font-semibold text-gray-900 mb-4">Add New Lesson</h4>

                                                        {/* ── Video Type Selector ── */}
                                                        <fieldset className="mb-5">
                                                            <legend className="block text-sm font-medium text-gray-700 mb-2">
                                                                Video Source
                                                            </legend>
                                                            <div className="flex gap-3" role="radiogroup" aria-label="Choose video source">
                                                                {/* Upload File radio */}
                                                                <label
                                                                    className={`flex-1 flex items-center gap-2 p-3 border-2 rounded-lg cursor-pointer transition-colors ${(lessonVideoType[module._id] ?? 'upload') === 'upload'
                                                                        ? 'border-blue-600 bg-blue-50'
                                                                        : 'border-gray-300 bg-white hover:border-gray-400'
                                                                        }`}
                                                                >
                                                                    <input
                                                                        type="radio"
                                                                        name={`video-type-${module._id}`}
                                                                        value="upload"
                                                                        checked={(lessonVideoType[module._id] ?? 'upload') === 'upload'}
                                                                        onChange={() =>
                                                                            setLessonVideoType((prev) => ({ ...prev, [module._id]: 'upload' }))
                                                                        }
                                                                        className="h-4 w-4 text-blue-600"
                                                                    />
                                                                    <Upload className="h-4 w-4 text-blue-600" aria-hidden="true" />
                                                                    <span className="text-sm font-medium text-gray-800">Upload File</span>
                                                                </label>

                                                                {/* YouTube Link radio */}
                                                                <label
                                                                    className={`flex-1 flex items-center gap-2 p-3 border-2 rounded-lg cursor-pointer transition-colors ${lessonVideoType[module._id] === 'youtube'
                                                                        ? 'border-red-500 bg-red-50'
                                                                        : 'border-gray-300 bg-white hover:border-gray-400'
                                                                        }`}
                                                                >
                                                                    <input
                                                                        type="radio"
                                                                        name={`video-type-${module._id}`}
                                                                        value="youtube"
                                                                        checked={lessonVideoType[module._id] === 'youtube'}
                                                                        onChange={() =>
                                                                            setLessonVideoType((prev) => ({ ...prev, [module._id]: 'youtube' }))
                                                                        }
                                                                        className="h-4 w-4 text-red-600"
                                                                    />
                                                                    <Youtube className="h-4 w-4 text-red-500" aria-hidden="true" />
                                                                    <span className="text-sm font-medium text-gray-800">YouTube Link</span>
                                                                </label>

                                                                {/* Path B: Inno Access edits and uploads (free courses only) */}
                                                                {course.isFree && (
                                                                    <label
                                                                        className={`flex-1 flex items-center gap-2 p-3 border-2 rounded-lg cursor-pointer transition-colors ${lessonVideoType[module._id] === 'inno_youtube'
                                                                            ? 'border-red-500 bg-red-50'
                                                                            : 'border-gray-300 bg-white hover:border-gray-400'
                                                                            }`}
                                                                    >
                                                                        <input
                                                                            type="radio"
                                                                            name={`video-type-${module._id}`}
                                                                            value="inno_youtube"
                                                                            checked={lessonVideoType[module._id] === 'inno_youtube'}
                                                                            onChange={() =>
                                                                                setLessonVideoType((prev) => ({ ...prev, [module._id]: 'inno_youtube' }))
                                                                            }
                                                                            className="h-4 w-4 text-red-600"
                                                                        />
                                                                        <Youtube className="h-4 w-4 text-red-500" aria-hidden="true" />
                                                                        <span className="text-sm font-medium text-gray-800">Publish on YouTube (Inno Access)</span>
                                                                    </label>
                                                                )}
                                                            </div>
                                                        </fieldset>

                                                        {/* Free Preview (paid courses only) */}
                                                        {!course.isFree && (
                                                            <div className="mb-4 p-4 bg-white rounded-lg">
                                                                <label className="flex items-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        id={`freePreview-${module._id}`}
                                                                        className="h-4 w-4 text-blue-600 rounded"
                                                                    />
                                                                    <span className="ml-3 text-sm text-gray-700">
                                                                        <strong>Make this a free preview</strong>
                                                                        <br />
                                                                        <span className="text-gray-600">
                                                                            Non-enrolled students can watch this lesson
                                                                        </span>
                                                                    </span>
                                                                </label>
                                                            </div>
                                                        )}

                                                        {/* Conditionally render the appropriate uploader */}
                                                        {(lessonVideoType[module._id] ?? 'upload') === 'upload' ? (
                                                            <VideoUploader
                                                                courseId={courseId}
                                                                moduleIndex={moduleIndex}
                                                                onSuccess={(data) => handleVideoUploadSuccess(data, moduleIndex)}
                                                                isFreePreview={
                                                                    course.isFree
                                                                        ? false
                                                                        : (document.getElementById(`freePreview-${module._id}`) as HTMLInputElement)?.checked || false
                                                                }
                                                            />
                                                        ) : lessonVideoType[module._id] === 'inno_youtube' && course.isFree ? (
                                                            <YoutubeRequestForm
                                                                courseId={courseId}
                                                                moduleIndex={moduleIndex}
                                                                nextOrder={(module.videos?.length ?? 0) + 1}
                                                                onSuccess={() => fetchCourse(true)}
                                                            />
                                                        ) : (
                                                            <YouTubeUploader
                                                                courseId={courseId}
                                                                moduleIndex={moduleIndex}
                                                                onSuccess={(data) => handleVideoUploadSuccess(data, moduleIndex)}
                                                                isFreePreview={
                                                                    course.isFree
                                                                        ? false
                                                                        : (document.getElementById(`freePreview-${module._id}`) as HTMLInputElement)?.checked || false
                                                                }
                                                            />
                                                        )}

                                                        <button
                                                            onClick={() => setShowAddLesson(null)}
                                                            className="mt-4 text-sm text-gray-600 hover:text-gray-900 underline"
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
