'use client';

import { useState } from 'react';
import {
    recordYoutubeUpload,
    requestLessonEdit,
    resendYoutubeLink,
    startLessonReview,
} from '@/app/actions/lessonPipeline';
import type { QueueLesson } from '@/lib/lessonQueue';

const STATUS_LABEL: Record<string, string> = {
    submitted: 'New request',
    in_review: 'Editing',
    needs_edit: 'Waiting for a new Drive link',
    uploaded: 'Uploaded',
    awaiting_trainer_link: 'Waiting for the trainer to paste the link',
    published: 'Published',
};

const NEXT_LINE: Record<string, string> = {
    startReview: 'Next: open the Drive video and start editing.',
    editUploadAndPaste: 'Next: edit the video, upload it to the Inno Access channel as unlisted, then paste the YouTube link here.',
    waitForTrainerFix: 'Waiting for the trainer to send a new Drive link. Nothing to do now.',
    resendLink: 'Next: send the YouTube link to the trainer again.',
    waitForTrainerLink: 'Waiting for the trainer to paste the link into the lesson. Nothing to do now.',
    nothing: 'Done.',
};

function safeHttps(url?: string) {
    return url && /^https:\/\//i.test(url) ? url : null;
}

/** Path B card: one next action per status. */
export function YoutubeQueueCard({ lesson, onChange }: { lesson: QueueLesson; onChange?: () => void }) {
    const [mode, setMode] = useState<'none' | 'upload' | 'edit'>('none');
    const [youtubeUrl, setYoutubeUrl] = useState('');
    const [account, setAccount] = useState<'channel_owner' | 'channel_manager'>('channel_owner');
    const [editedUrl, setEditedUrl] = useState('');
    const [reason, setReason] = useState('');
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const ids = { courseId: lesson.courseId, videoId: lesson.videoId };

    const run = async (fn: () => Promise<{ success: boolean; data?: any; error?: { message: string } }>) => {
        setProcessing(true);
        setError(null);
        setNotice(null);
        try {
            const r = await fn();
            if (!r.success) throw new Error(r.error?.message || 'Something went wrong');
            if (r.data?.trainerNotified === false) setNotice("Saved. The trainer's account no longer exists, so no email went out.");
            setMode('none');
            onChange?.();
        } catch (e: any) {
            setError(e.message);
        } finally {
            setProcessing(false);
        }
    };

    const drive = safeHttps(lesson.driveLink);

    return (
        <div className="bg-white rounded-lg shadow p-6 mb-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-lg font-bold text-gray-900">{lesson.title}</h3>
                    <p className="text-sm text-gray-600">
                        {lesson.courseTitle} · {lesson.moduleTitle}
                    </p>
                    <p className="text-sm text-gray-600">
                        Trainer: {lesson.trainerName}
                        {lesson.trainerEmail ? ` (${lesson.trainerEmail})` : ''}
                    </p>
                </div>
                <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-semibold text-gray-800">{STATUS_LABEL[lesson.status]}</span>
            </div>

            {lesson.trainerMissing && (
                <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
                    The trainer&apos;s account no longer exists. Nothing will be emailed, and the lesson stays hidden.
                </p>
            )}

            <p className="mb-4 rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 text-sm font-medium text-gray-800">
                {NEXT_LINE[lesson.adminNext]}
            </p>

            <dl className="mb-4 grid gap-2 sm:grid-cols-2 text-sm">
                <div>
                    <dt className="font-semibold text-gray-900">Raw video</dt>
                    <dd>{drive ? <a href={drive} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Open on Google Drive</a> : 'None'}</dd>
                </div>
                {lesson.youtubeVideoId && (
                    <div>
                        <dt className="font-semibold text-gray-900">YouTube video</dt>
                        <dd className="break-all text-gray-700">
                            https://www.youtube.com/watch?v={lesson.youtubeVideoId}
                            {lesson.uploadedByAccount ? ` (uploaded by the ${lesson.uploadedByAccount === 'channel_owner' ? 'channel owner' : 'channel manager'} account)` : ''}
                        </dd>
                    </div>
                )}
                {lesson.status === 'needs_edit' && lesson.rejectionReason && (
                    <div className="sm:col-span-2">
                        <dt className="font-semibold text-gray-900">Asked the trainer for</dt>
                        <dd className="whitespace-pre-wrap text-gray-700">{lesson.rejectionReason}</dd>
                    </div>
                )}
            </dl>

            {error && <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
            {notice && <p className="mb-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800" role="status">{notice}</p>}

            {lesson.status === 'submitted' && (
                <button onClick={() => run(() => startLessonReview(ids))} disabled={processing} className="w-full rounded-lg bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700 disabled:bg-gray-300">
                    {processing ? 'Processing...' : 'Start editing'}
                </button>
            )}

            {lesson.status === 'in_review' && mode === 'none' && (
                <div className="flex gap-3">
                    <button onClick={() => setMode('upload')} className="flex-1 rounded-lg bg-green-600 px-4 py-3 font-medium text-white hover:bg-green-700">
                        Add the YouTube link
                    </button>
                    <button onClick={() => setMode('edit')} className="flex-1 rounded-lg bg-amber-500 px-4 py-3 font-medium text-white hover:bg-amber-600">
                        Ask for a new Drive link
                    </button>
                </div>
            )}

            {lesson.status === 'in_review' && mode === 'upload' && (
                <div className="space-y-3">
                    <div>
                        <label htmlFor={`yt-${lesson.videoId}`} className="block text-sm font-semibold text-gray-900">YouTube link of the unlisted video</label>
                        <input id={`yt-${lesson.videoId}`} value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)} placeholder="https://youtu.be/..." className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    </div>
                    <fieldset>
                        <legend className="text-sm font-semibold text-gray-900">Which account uploaded it?</legend>
                        <label className="mt-1 me-4 inline-flex items-center gap-2 text-sm">
                            <input type="radio" name={`acct-${lesson.videoId}`} checked={account === 'channel_owner'} onChange={() => setAccount('channel_owner')} />
                            Channel owner (preferred)
                        </label>
                        <label className="mt-1 inline-flex items-center gap-2 text-sm">
                            <input type="radio" name={`acct-${lesson.videoId}`} checked={account === 'channel_manager'} onChange={() => setAccount('channel_manager')} />
                            Channel manager
                        </label>
                    </fieldset>
                    <div>
                        <label htmlFor={`ed-${lesson.videoId}`} className="block text-sm font-semibold text-gray-900">Edited file link (optional)</label>
                        <input id={`ed-${lesson.videoId}`} value={editedUrl} onChange={(e) => setEditedUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    </div>
                    <div className="flex gap-3">
                        <button
                            onClick={() => run(() => recordYoutubeUpload({ ...ids, youtubeUrl, uploadAccount: account, editedVideoUrl: editedUrl || undefined }))}
                            disabled={processing || !youtubeUrl.trim()}
                            className="flex-1 rounded-lg bg-green-600 px-4 py-2 font-medium text-white hover:bg-green-700 disabled:bg-gray-300"
                        >
                            {processing ? 'Processing...' : 'Save and send to trainer'}
                        </button>
                        <button onClick={() => setMode('none')} disabled={processing} className="flex-1 rounded-lg bg-gray-200 px-4 py-2 font-medium text-gray-700 hover:bg-gray-300">
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            {lesson.status === 'in_review' && mode === 'edit' && (
                <div>
                    <label htmlFor={`why-${lesson.videoId}`} className="block text-sm font-semibold text-gray-900 mb-1">What should the trainer change? (sent to them, required)</label>
                    <textarea id={`why-${lesson.videoId}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} className="mb-3 w-full rounded-lg border border-gray-300 px-3 py-2" />
                    <div className="flex gap-3">
                        <button onClick={() => run(() => requestLessonEdit({ ...ids, reason }))} disabled={processing || reason.trim().length < 3} className="flex-1 rounded-lg bg-amber-500 px-4 py-2 font-medium text-white hover:bg-amber-600 disabled:bg-gray-300">
                            {processing ? 'Processing...' : 'Send back to trainer'}
                        </button>
                        <button onClick={() => setMode('none')} disabled={processing} className="flex-1 rounded-lg bg-gray-200 px-4 py-2 font-medium text-gray-700 hover:bg-gray-300">
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            {lesson.status === 'uploaded' || lesson.status === 'awaiting_trainer_link' ? (
                <button
                    onClick={() => run(() => resendYoutubeLink(ids))}
                    disabled={processing || lesson.trainerMissing}
                    className="w-full rounded-lg bg-white border border-gray-300 px-4 py-2 font-medium text-gray-800 hover:bg-gray-100 disabled:opacity-50"
                >
                    {processing ? 'Sending...' : 'Send the link to the trainer again'}
                </button>
            ) : null}
        </div>
    );
}
