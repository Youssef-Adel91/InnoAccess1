'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useRouter } from '@/i18n/navigation';
import { useUser } from '@clerk/nextjs';
import { Link } from '@/i18n/navigation';
import { ArrowLeft, Lock, CheckCircle, Youtube, Video } from 'lucide-react';
import SecureYouTubePlayer from '@/components/common/SecureYouTubePlayer';

interface Course {
    _id: string;
    title: string;
    modules: Module[];
}

interface Module {
    _id: string;
    title: string;
    videos: VideoLesson[];
    order: number;
}

interface VideoLesson {
    _id: string;
    title: string;
    videoType: 'upload' | 'youtube'; // Source of the video
    youtubeUrl: string | null;       // Only for youtube type
    youtubeVideoId?: string | null;  // Stored id, preferred by the player
    embedUrl: string | null;         // Bunny embed link (signed when token auth is on)
    duration: number;
    isFreePreview: boolean;
    transcript: string;
}

export default function CoursePlayerPage() {
    const params = useParams();
    const router = useRouter();
    const { user, isSignedIn, isLoaded } = useUser();
    const courseId = params.id as string;

    const [course, setCourse] = useState<Course | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentVideo, setCurrentVideo] = useState<VideoLesson | null>(null);
    const [isEnrolled, setIsEnrolled] = useState(false);

    useEffect(() => {
        if (!isLoaded) return;
        if (!isSignedIn) {
            router.push('/auth/login');
            return;
        }
        fetchCourse();
    }, [isSignedIn, isLoaded, courseId]);

    const fetchCourse = async () => {
        setLoading(true);
        try {
            // Lesson sources come only from the authenticated content endpoint,
            // which checks enrollment (or owner/admin) on the server.
            const response = await fetch(`/api/courses/${courseId}/content`, { cache: 'no-store' });
            if (response.status === 401) {
                router.push('/auth/login');
                return;
            }
            if (response.status === 403) {
                // Not enrolled: back to the course page (pending payment or buy button).
                router.replace(`/courses/${courseId}`);
                return;
            }
            const result = await response.json();

            if (!result.success) {
                throw new Error(result.error?.message || 'Failed to fetch course');
            }

            const courseData = result.data?.course;
            setCourse(courseData);

            // The endpoint returns approved lessons only; start with the first one.
            for (const module of courseData?.modules || []) {
                if (module.videos.length > 0) {
                    setCurrentVideo(module.videos[0]);
                    break;
                }
            }
            setIsEnrolled(true);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    if (!isLoaded || loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-4 text-gray-600">Loading course...</p>
                </div>
            </div>
        );
    }

    if (!isSignedIn || error || !course) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <h2 className="text-2xl font-bold text-gray-900 mb-2">Unable to load course</h2>
                    <p className="text-gray-600 mb-6">{error || 'Please try again later.'}</p>
                    <Link href="/courses" className="text-blue-600 hover:underline">
                        Back to Courses
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-0">
                {/* Video Player Section */}
                <div className="lg:col-span-3 bg-black">
                    <div className="p-4">
                        <Link href={`/courses/${courseId}`} className="inline-flex items-center text-white hover:text-gray-300 mb-4">
                            <ArrowLeft className="h-5 w-5 mr-2" />
                            Back to Course
                        </Link>
                    </div>

                    {currentVideo ? (
                        <div>
                            {/* ── Video Player: YouTube or Bunny.net ── */}
                            <div className="aspect-video bg-black">
                                {currentVideo.videoType === 'youtube' && (currentVideo.youtubeVideoId || currentVideo.youtubeUrl) ? (
                                    /* Accessible YouTube player with strict RBAC and deterrence */
                                    <div className="w-full h-full">
                                        <SecureYouTubePlayer
                                            youtubeVideoId={currentVideo.youtubeVideoId}
                                            youtubeUrl={currentVideo.youtubeUrl}
                                        />
                                    </div>
                                ) : currentVideo.embedUrl ? (
                                    /* Bunny.net player for uploaded videos */
                                    <iframe
                                        src={currentVideo.embedUrl}
                                        title={currentVideo.title}
                                        loading="lazy"
                                        style={{ border: 0, width: '100%', height: '100%' }}
                                        allow="accelerometer;gyroscope;autoplay;encrypted-media;picture-in-picture;"
                                        allowFullScreen
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center" role="status">
                                        <p className="text-white">This video is not available right now.</p>
                                    </div>
                                )}
                            </div>

                            {/* Video Info */}
                            <div className="p-6 bg-gray-900 text-white">
                                <div className="flex items-center gap-2 mb-2">
                                    {currentVideo.videoType === 'youtube' ? (
                                        <Youtube className="h-5 w-5 text-red-400" aria-label="YouTube video" />
                                    ) : (
                                        <Video className="h-5 w-5 text-gray-400" aria-label="Uploaded video" />
                                    )}
                                    <h1 className="text-2xl font-bold">{currentVideo.title}</h1>
                                </div>
                                <p className="text-gray-400 text-sm mb-4">
                                    {currentVideo.duration > 0
                                        ? `Duration: ${Math.floor(currentVideo.duration / 60)}:${(currentVideo.duration % 60).toString().padStart(2, '0')}`
                                        : currentVideo.videoType === 'youtube'
                                            ? 'YouTube Video'
                                            : 'Duration unavailable'}
                                </p>

                                {/* Transcript */}
                                <div className="mt-6">
                                    <h3 className="text-lg font-semibold mb-2">Transcript</h3>
                                    <div className="bg-gray-800 p-4 rounded-lg max-h-60 overflow-y-auto">
                                        <p className="text-gray-300 whitespace-pre-wrap">{currentVideo.transcript}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="aspect-video flex items-center justify-center bg-gray-800">
                            <p className="text-white">No video selected</p>
                        </div>
                    )}
                </div>

                {/* Sidebar - Course Content */}
                <div className="lg:col-span-1 bg-gray-100 min-h-screen overflow-y-auto">
                    <div className="p-4">
                        <h2 className="text-lg font-bold text-gray-900 mb-4">{course.title}</h2>

                        <div className="space-y-4">
                            {course.modules.map((module) => (
                                <div key={module._id} className="bg-white rounded-lg shadow">
                                    <div className="px-4 py-3 bg-gray-50 border-b">
                                        <h3 className="font-semibold text-gray-900 text-sm">
                                            Module {module.order}: {module.title}
                                        </h3>
                                    </div>

                                    <div className="divide-y">
                                        {module.videos
                                            .map((video, index) => {
                                                const isCurrentVideo = currentVideo?._id === video._id;
                                                const canWatch = isEnrolled || video.isFreePreview;

                                                return (
                                                    <button
                                                        key={video._id}
                                                        onClick={() => canWatch && setCurrentVideo(video)}
                                                        disabled={!canWatch}
                                                        className={`w-full px-4 py-3 text-left hover:bg-gray-50 transition-colors ${isCurrentVideo ? 'bg-blue-50 border-l-4 border-blue-600' : ''
                                                            } ${!canWatch ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                                    >
                                                        <div className="flex items-start justify-between">
                                                            <div className="flex-1">
                                                                <p className={`text-sm font-medium ${isCurrentVideo ? 'text-blue-600' : 'text-gray-900'}`}>
                                                                    {index + 1}. {video.title}
                                                                </p>
                                                                <p className="text-xs text-gray-500 mt-1">
                                                                    {video.duration > 0
                                                                        ? `${Math.floor(video.duration / 60)}:${(video.duration % 60).toString().padStart(2, '0')}`
                                                                        : video.videoType === 'youtube'
                                                                            ? '▶ YouTube'
                                                                            : '—'}
                                                                </p>
                                                                {video.isFreePreview && (
                                                                    <span className="inline-block mt-1 text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
                                                                        Free Preview
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {!canWatch && <Lock className="h-4 w-4 text-gray-400 ml-2" />}
                                                            {isCurrentVideo && <CheckCircle className="h-4 w-4 text-blue-600 ml-2" />}
                                                        </div>
                                                    </button>
                                                );
                                            })}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
