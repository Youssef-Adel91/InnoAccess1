'use client';

import { useCallback, useEffect, useState } from 'react';
import { YoutubeQueueCard } from '@/components/admin/YoutubeQueueCard';
import type { QueueLesson } from '@/lib/lessonQueue';

const FILTERS = [
    { id: '', label: 'Open' },
    { id: 'submitted', label: 'New' },
    { id: 'in_review', label: 'Editing' },
    { id: 'awaiting_trainer_link', label: 'Waiting for trainer link' },
    { id: 'needs_edit', label: 'Waiting for new Drive link' },
    { id: 'published', label: 'Published' },
];

/** Path B queue. Access: lessons.youtube_upload, checked by the layout and the API. */
export default function VideoQueuePage() {
    const [filter, setFilter] = useState('');
    const [lessons, setLessons] = useState<QueueLesson[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/admin/video-queue${filter ? `?status=${filter}` : ''}`);
            const data = await res.json();
            if (!data.success) throw new Error(data.error?.message || 'Failed to load the queue');
            setLessons(data.data.lessons ?? []);
        } catch (e: any) {
            setError(e.message);
            setLessons([]);
        } finally {
            setLoading(false);
        }
    }, [filter]);

    useEffect(() => {
        load();
    }, [load]);

    return (
        <main id="main-content" className="min-h-screen bg-gray-100 py-8">
            <div className="max-w-5xl mx-auto px-4">
                <h1 className="text-3xl font-bold text-gray-900 mb-2">YouTube video queue</h1>
                <p className="text-gray-600 mb-4">
                    Trainers who chose &quot;publish on YouTube&quot; send a Drive link. Edit the video, upload it to the Inno Access channel, and the
                    trainer pastes the link into the lesson so it goes live under their name.
                </p>

                {/* Shown once, here only. */}
                <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="note">
                    Unlisted videos are not private: anyone who has the link can watch them and pass the link on. Don&apos;t upload anything
                    that must stay behind enrollment.
                </div>

                <div className="mb-6 flex flex-wrap gap-2" role="tablist" aria-label="Filter the queue">
                    {FILTERS.map((f) => (
                        <button
                            key={f.id || 'open'}
                            role="tab"
                            aria-selected={filter === f.id}
                            onClick={() => setFilter(f.id)}
                            className={`rounded-full px-4 py-2 text-sm font-medium ${filter === f.id ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-200'}`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>

                {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800" role="alert">{error}</p>}
                {loading && <p className="py-12 text-center text-gray-600">Loading...</p>}
                {!loading && !error && lessons.length === 0 && (
                    <div className="rounded-lg bg-white p-12 text-center text-gray-600 shadow">Nothing in this list.</div>
                )}
                {!loading && lessons.map((l) => <YoutubeQueueCard key={l.videoId} lesson={l} onChange={load} />)}
            </div>
        </main>
    );
}
