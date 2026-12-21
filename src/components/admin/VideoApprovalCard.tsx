'use client';

import { useState } from 'react';
import { publishLesson, requestLessonEdit, startLessonReview } from '@/app/actions/lessonPipeline';
import type { QueueLesson } from '@/lib/lessonQueue';

interface VideoApprovalCardProps {
    video: QueueLesson;
    bunnyLibraryId?: string;
    onStatusUpdate?: () => void;
}

const NEXT_LINE: Record<string, string> = {
    startReview: 'Next: start the review.',
    publishOrRequestEdit: 'Next: publish the lesson, or send it back with what to change.',
};

/** Path A review card: one next action per status (start review, then publish or request an edit). */
export function VideoApprovalCard({ video, bunnyLibraryId, onStatusUpdate }: VideoApprovalCardProps) {
    const [showEditForm, setShowEditForm] = useState(false);
    const [reason, setReason] = useState('');
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const libraryId = bunnyLibraryId || process.env.NEXT_PUBLIC_BUNNY_LIBRARY_ID || '581413';
    const ids = { courseId: video.courseId, videoId: video.videoId };

    const run = async (fn: () => Promise<{ success: boolean; error?: { message: string } }>) => {
        setProcessing(true);
        setError(null);
        try {
            const result = await fn();
            if (!result.success) throw new Error(result.error?.message || 'Something went wrong');
            setShowEditForm(false);
            setReason('');
            onStatusUpdate?.();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setProcessing(false);
        }
    };

    const formatDuration = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
    const formatDate = (date: string | null) =>
        date ? new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

    const ytId = video.youtubeVideoId;

    return (
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-xl font-bold text-gray-900 mb-2">{video.title}</h3>
                    <div className="flex flex-wrap gap-4 text-sm text-gray-600">
                        <span>{video.courseTitle}</span>
                        <span>{video.moduleTitle}</span>
                        {video.duration > 0 && <span>{formatDuration(video.duration)}</span>}
                        <span>{video.isFree ? 'Free course' : 'Paid course'}</span>
                    </div>
                </div>
                <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-800">
                    {video.status === 'in_review' ? 'In review' : 'Submitted'}
                </span>
            </div>

            <p className="mb-4 rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 text-sm font-medium text-gray-800">
                {NEXT_LINE[video.adminNext] ?? ''}
            </p>

            <div className="mb-4 p-3 bg-gray-50 rounded-lg text-sm">
                <p className="text-gray-700">
                    <strong>Trainer:</strong> {video.trainerName}
                    {video.trainerEmail ? ` (${video.trainerEmail})` : ''}
                </p>
                <p className="text-gray-600">
                    <strong>Submitted:</strong> {formatDate(video.statusChangedAt ?? video.uploadedAt)}
                </p>
            </div>

            <div className="mb-4">
                <div className="relative w-full" style={{ paddingBottom: '56.25%' }}>
                    {ytId ? (
                        <iframe
                            src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`}
                            title={`Preview: ${video.title}`}
                            className="absolute top-0 left-0 w-full h-full rounded-lg"
                            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                        ></iframe>
                    ) : video.bunnyVideoId ? (
                        <iframe
                            src={`https://iframe.mediadelivery.net/embed/${libraryId}/${video.bunnyVideoId}?autoplay=false&preload=true`}
                            title={`Preview: ${video.title}`}
                            loading="lazy"
                            className="absolute top-0 left-0 w-full h-full rounded-lg"
                            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                            allowFullScreen
                        ></iframe>
                    ) : (
                        <div className="absolute top-0 left-0 w-full h-full bg-gray-200 flex items-center justify-center rounded-lg">
                            <span className="text-gray-500">No playable video on this lesson</span>
                        </div>
                    )}
                </div>
            </div>

            <div className="mb-6">
                <h4 className="font-semibold text-gray-900 mb-2">Transcript (accessibility):</h4>
                <div className="bg-gray-50 p-4 rounded-lg max-h-40 overflow-y-auto">
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{video.transcript}</p>
                </div>
            </div>

            {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg" role="alert">
                    <p className="text-sm text-red-800">{error}</p>
                </div>
            )}

            {video.status === 'submitted' && (
                <button
                    onClick={() => run(() => startLessonReview(ids))}
                    disabled={processing}
                    className="w-full bg-blue-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                    {processing ? 'Processing...' : 'Start review'}
                </button>
            )}

            {video.status === 'in_review' && !showEditForm && (
                <div className="flex gap-3">
                    <button
                        onClick={() => run(() => publishLesson(ids))}
                        disabled={processing}
                        className="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                        {processing ? 'Processing...' : 'Publish'}
                    </button>
                    <button
                        onClick={() => setShowEditForm(true)}
                        disabled={processing}
                        className="flex-1 bg-amber-500 text-white py-3 px-4 rounded-lg font-medium hover:bg-amber-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                        Request an edit
                    </button>
                </div>
            )}

            {video.status === 'in_review' && showEditForm && (
                <div>
                    <label htmlFor={`edit-${video.videoId}`} className="block font-semibold text-gray-900 mb-2">
                        What should the trainer change? (sent to them, required)
                    </label>
                    <textarea
                        id={`edit-${video.videoId}`}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent mb-3"
                    />
                    <div className="flex gap-3">
                        <button
                            onClick={() => run(() => requestLessonEdit({ ...ids, reason }))}
                            disabled={processing || reason.trim().length < 3}
                            className="flex-1 bg-amber-500 text-white py-2 px-4 rounded-lg font-medium hover:bg-amber-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                        >
                            {processing ? 'Processing...' : 'Send back to trainer'}
                        </button>
                        <button
                            onClick={() => {
                                setShowEditForm(false);
                                setReason('');
                                setError(null);
                            }}
                            disabled={processing}
                            className="flex-1 bg-gray-200 text-gray-700 py-2 px-4 rounded-lg font-medium hover:bg-gray-300"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
