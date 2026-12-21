'use client';

import { useCallback, useEffect, useState } from 'react';
import { TrainerRequestCard, type TrainerApplicationRow } from '@/components/admin/TrainerRequestCard';

type Filter = 'open' | 'new' | 'in_review' | 'needs_info' | 'accepted' | 'rejected';

const FILTERS: { id: Filter; label: string }[] = [
    { id: 'open', label: 'Open queue' },
    { id: 'new', label: 'New' },
    { id: 'in_review', label: 'In review' },
    { id: 'needs_info', label: 'Waiting for applicant' },
    { id: 'accepted', label: 'Accepted' },
    { id: 'rejected', label: 'Rejected' },
];

/**
 * Trainer application queue. Access is checked on the server by the layout
 * (trainer_apps.read) and by every API route and action this page calls.
 */
export default function TrainerRequestsPage() {
    const [filter, setFilter] = useState<Filter>('open');
    const [applications, setApplications] = useState<TrainerApplicationRow[]>([]);
    const [counts, setCounts] = useState<Record<string, number>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchApplications = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const query = filter === 'open' ? '' : `?status=${filter}`;
            const response = await fetch(`/api/admin/trainer-requests${query}`);
            const data = await response.json();
            if (data.success && data.data) {
                setApplications(Array.isArray(data.data.applications) ? data.data.applications : []);
                setCounts(data.data.counts ?? {});
            } else {
                setError(data.error?.message || 'Failed to fetch applications');
                setApplications([]);
            }
        } catch (err) {
            console.error('Error fetching applications:', err);
            setError('Error loading applications. Please try again.');
        } finally {
            setLoading(false);
        }
    }, [filter]);

    useEffect(() => {
        fetchApplications();
    }, [fetchApplications]);

    return (
        <div className="min-h-screen bg-gray-100 py-8">
            <div className="max-w-6xl mx-auto px-4">
                <div className="mb-6">
                    <h1 className="text-3xl font-bold text-gray-900 mb-2">Trainer applications</h1>
                    <p className="text-gray-600">
                        Nothing an applicant submits is public until the application is accepted.
                    </p>
                </div>

                <div className="mb-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter applications">
                    {FILTERS.map((f) => (
                        <button
                            key={f.id}
                            role="tab"
                            aria-selected={filter === f.id}
                            onClick={() => setFilter(f.id)}
                            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                                filter === f.id ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-200'
                            }`}
                        >
                            {f.label}
                        </button>
                    ))}
                    <button
                        onClick={fetchApplications}
                        disabled={loading}
                        className="ms-auto rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
                    >
                        {loading ? 'Loading...' : 'Refresh'}
                    </button>
                </div>

                {filter === 'open' && !loading && (
                    <p className="mb-4 text-sm text-gray-600">
                        {counts.new ?? 0} new, {counts.in_review ?? 0} in review, {counts.needs_info ?? 0} waiting for the applicant.
                    </p>
                )}

                {error && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6" role="alert">
                        <p className="text-red-800">{error}</p>
                    </div>
                )}

                {loading && (
                    <div className="text-center py-12">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                        <p className="mt-4 text-gray-600">Loading applications...</p>
                    </div>
                )}

                {!loading && !error && applications.length === 0 && (
                    <div className="bg-white rounded-lg shadow-md p-12 text-center">
                        <h3 className="text-xl font-semibold text-gray-900 mb-2">Nothing here</h3>
                        <p className="text-gray-600">No applications in this list.</p>
                    </div>
                )}

                {!loading &&
                    applications.map((application) => (
                        <TrainerRequestCard key={application._id} application={application} onStatusUpdate={fetchApplications} />
                    ))}
            </div>
        </div>
    );
}
