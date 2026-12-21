'use client';

import { useState } from 'react';
import { CheckCircle, Clock, AlertTriangle, Link2, Loader2 } from 'lucide-react';
import { pasteYoutubeLink, resubmitDriveLink, resubmitPlatformVideo, editLessonDetails } from '@/app/actions/lessonPipeline';
import { readLessonStatus, readSubmissionPath, trainerNextAction, type LessonStatus } from '@/lib/lessonStatus';
import { VideoUploader } from '@/components/trainer/VideoUploader';

export interface TrainerLesson {
    _id: string;
    title: string;
    transcript?: string;
    status?: string;
    submissionPath?: string;
    storage?: string;
    driveLink?: string;
    youtubeVideoId?: string;
    rejectionReason?: string;
    isFreePreview?: boolean;
}

interface Props {
    courseId: string;
    moduleIndex: number;
    lesson: TrainerLesson;
    onChanged: () => void;
}

const BADGES: Record<LessonStatus, { label: string; className: string }> = {
    submitted: { label: 'Sent for review', className: 'bg-yellow-100 text-yellow-800' },
    in_review: { label: 'In review', className: 'bg-blue-100 text-blue-800' },
    needs_edit: { label: 'Needs changes', className: 'bg-red-100 text-red-800' },
    uploaded: { label: 'Uploaded', className: 'bg-indigo-100 text-indigo-800' },
    awaiting_trainer_link: { label: 'Waiting for your link', className: 'bg-orange-100 text-orange-800' },
    published: { label: 'Published', className: 'bg-green-100 text-green-800' },
};

const NEXT_TEXT: Record<string, string> = {
    waitForReview: 'Nothing to do now. An admin is reviewing this lesson.',
    sendNewDriveLink: 'Send a new Google Drive link to the raw video.',
    uploadNewVideo: 'Upload a new video or paste a new YouTube link.',
    linkOnItsWay: 'Nothing to do now. Your YouTube link is on its way by email.',
    pasteYoutubeLink: 'Paste the YouTube link we emailed you to publish this lesson.',
    liveForStudents: 'This lesson is live for students.',
};

export function LessonStatusBadge({ status }: { status: LessonStatus }) {
    const b = BADGES[status];
    const Icon = status === 'published' ? CheckCircle : status === 'needs_edit' ? AlertTriangle : Clock;
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${b.className}`}>
            <Icon className="h-3 w-3 mr-1" aria-hidden="true" />
            {b.label}
        </span>
    );
}

/**
 * The one next action a trainer has for a lesson, by its status and path.
 * The server actions re-check ownership and the allowed transition, so this is display only.
 */
export function LessonNextAction({ courseId, moduleIndex, lesson, onChanged }: Props) {
    const status = readLessonStatus(lesson.status);
    const path = readSubmissionPath(lesson.submissionPath);
    const next = trainerNextAction(path, status);

    const [value, setValue] = useState('');
    const [mode, setMode] = useState<'link' | 'upload'>('link');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [title, setTitle] = useState(lesson.title);
    const [transcript, setTranscript] = useState(lesson.transcript ?? '');

    const run = async (fn: () => Promise<{ success: boolean; error?: { message: string } }>, okText: string) => {
        setBusy(true);
        setError(null);
        try {
            const r = await fn();
            if (!r.success) {
                setError(r.error?.message || 'Something went wrong. Please try again.');
                return;
            }
            setDone(okText);
            setValue('');
            onChanged();
        } catch {
            setError('Something went wrong. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const field = (label: string, placeholder: string, submitLabel: string, onSubmit: () => void) => (
        <form
            className="mt-2 flex flex-col sm:flex-row gap-2"
            onSubmit={(e) => {
                e.preventDefault();
                if (value.trim()) onSubmit();
            }}
        >
            <label className="sr-only" htmlFor={`next-${lesson._id}`}>{label}</label>
            <input
                id={`next-${lesson._id}`}
                type="url"
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={placeholder}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500"
                disabled={busy}
            />
            <button
                type="submit"
                disabled={busy || !value.trim()}
                className="inline-flex items-center justify-center gap-1 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
                {submitLabel}
            </button>
        </form>
    );

    return (
        <div className="mt-3 w-full">
            <p className="text-sm text-gray-800">
                <span className="font-medium">Next: </span>
                {NEXT_TEXT[next]}
            </p>
            {status === 'needs_edit' && lesson.rejectionReason && (
                <p className="mt-1 text-sm text-red-700">Admin note: {lesson.rejectionReason}</p>
            )}

            {done ? (
                <p role="status" className="mt-2 text-sm text-green-700">{done}</p>
            ) : (
                <>
                    {next === 'sendNewDriveLink' &&
                        field('New Google Drive link', 'https://drive.google.com/file/d/...', 'Send link', () =>
                            run(() => resubmitDriveLink({ courseId, videoId: lesson._id, driveLink: value }), 'Sent. The lesson is back in the review queue.')
                        )}

                    {next === 'pasteYoutubeLink' &&
                        field('YouTube link', 'https://youtu.be/...', 'Publish lesson', () =>
                            run(() => pasteYoutubeLink({ courseId, videoId: lesson._id, youtubeUrl: value }), 'Published. Students can watch this lesson now.')
                        )}

                    {next === 'uploadNewVideo' && (
                        <div className="mt-2">
                            <div className="flex gap-3 text-sm" role="radiogroup" aria-label="How to replace the video">
                                <label className="flex items-center gap-1">
                                    <input type="radio" checked={mode === 'link'} onChange={() => setMode('link')} /> Paste a YouTube link
                                </label>
                                <label className="flex items-center gap-1">
                                    <input type="radio" checked={mode === 'upload'} onChange={() => setMode('upload')} /> Upload a new file
                                </label>
                            </div>
                            {mode === 'link'
                                ? field('New YouTube link', 'https://youtu.be/...', 'Send for review', () =>
                                      run(() => resubmitPlatformVideo({ courseId, videoId: lesson._id, youtubeUrl: value }), 'Sent. The lesson is back in the review queue.')
                                  )
                                : (
                                    <div className="mt-3">
                                        <VideoUploader
                                            courseId={courseId}
                                            moduleIndex={moduleIndex}
                                            replaceLesson={{ videoId: lesson._id, title: lesson.title, transcript: lesson.transcript ?? '' }}
                                            onSuccess={() => {
                                                setDone('Sent. The lesson is back in the review queue.');
                                                onChanged();
                                            }}
                                        />
                                    </div>
                                )}
                        </div>
                    )}
                </>
            )}

            {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}

            {!editing ? (
                <button type="button" onClick={() => setEditing(true)} className="mt-2 text-xs text-blue-700 underline">
                    Edit title or transcript
                </button>
            ) : (
                <form
                    className="mt-2 space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        run(
                            () => editLessonDetails({ courseId, videoId: lesson._id, title, transcript }),
                            'Saved. The video and its status stay as they are.'
                        ).then(() => setEditing(false));
                    }}
                >
                    <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        aria-label="Lesson title"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                    <textarea
                        value={transcript}
                        onChange={(e) => setTranscript(e.target.value)}
                        aria-label="Transcript"
                        rows={3}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                    />
                    <div className="flex gap-2">
                        <button type="submit" disabled={busy} className="px-3 py-1.5 bg-blue-600 text-white rounded text-sm">Save</button>
                        <button type="button" onClick={() => setEditing(false)} className="px-3 py-1.5 text-sm text-gray-700">Cancel</button>
                    </div>
                </form>
            )}
        </div>
    );
}
