'use client';

import { useState } from 'react';
import { Loader2, Youtube } from 'lucide-react';
import { submitYoutubeRequest } from '@/app/actions/lessonPipeline';

interface Props {
    courseId: string;
    moduleIndex: number;
    nextOrder: number;
    onSuccess: () => void;
}

/**
 * Path B: the trainer asks Inno Access to edit the raw video and publish it on the
 * Inno Access YouTube channel. Same fields as an upload, plus the Drive link (required).
 * Nothing goes live: the request lands in the admin video queue.
 */
export function YoutubeRequestForm({ courseId, moduleIndex, nextOrder, onSuccess }: Props) {
    const [title, setTitle] = useState('');
    const [transcript, setTranscript] = useState('');
    const [order, setOrder] = useState(nextOrder);
    const [driveLink, setDriveLink] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const r = await submitYoutubeRequest({ courseId, moduleIndex, title, transcript, order, driveLink });
            if (!r.success) {
                setError(r.error.message);
                return;
            }
            setSent(true);
            onSuccess();
        } catch {
            setError('Something went wrong. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    if (sent) {
        return (
            <p role="status" className="p-4 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
                Request sent. An admin will edit the video, upload it to the Inno Access YouTube channel and email you the link to paste here.
            </p>
        );
    }

    return (
        <form onSubmit={submit} className="bg-white rounded-lg shadow-md p-6 space-y-4">
            <div className="flex items-center gap-2 text-gray-900 font-medium">
                <Youtube className="h-5 w-5 text-red-500" aria-hidden="true" />
                Publish on YouTube (Inno Access channel)
            </div>
            <div>
                <label htmlFor={`yt-title-${moduleIndex}`} className="block text-sm font-medium text-gray-700 mb-1">Lesson title *</label>
                <input id={`yt-title-${moduleIndex}`} required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg" />
            </div>
            <div>
                <label htmlFor={`yt-transcript-${moduleIndex}`} className="block text-sm font-medium text-gray-700 mb-1">Transcript *</label>
                <textarea id={`yt-transcript-${moduleIndex}`} required rows={4} value={transcript} onChange={(e) => setTranscript(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg" />
            </div>
            <div>
                <label htmlFor={`yt-order-${moduleIndex}`} className="block text-sm font-medium text-gray-700 mb-1">Order</label>
                <input id={`yt-order-${moduleIndex}`} type="number" min={1} value={order} onChange={(e) => setOrder(Number(e.target.value) || 1)} className="w-32 px-3 py-2 border border-gray-300 rounded-lg" />
            </div>
            <div>
                <label htmlFor={`yt-drive-${moduleIndex}`} className="block text-sm font-medium text-gray-700 mb-1">Google Drive link to the raw video *</label>
                <input
                    id={`yt-drive-${moduleIndex}`}
                    type="url"
                    required
                    value={driveLink}
                    onChange={(e) => setDriveLink(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                    aria-describedby={`yt-drive-help-${moduleIndex}`}
                />
                <p id={`yt-drive-help-${moduleIndex}`} className="mt-1 text-xs text-gray-600">
                    Share the file so that anyone with the link can view it.
                </p>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 disabled:opacity-50"
            >
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Send to the video queue
            </button>
        </form>
    );
}
