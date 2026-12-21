'use client';

import { useCallback, useEffect, useState } from 'react';

type Entry = {
    id: string;
    entityType: 'lesson' | 'application';
    entityId: string;
    subject: string;
    action: string;
    from: string | null;
    to: string | null;
    reason: string | null;
    uploadAccount: string | null;
    actor: string;
    actorRole: string;
    at: string;
};

const ACTION_TEXT: Record<string, string> = {
    edited: 'Text edited (status unchanged)',
    link_resent: 'YouTube link sent again',
    rollback: 'Role change rolled back',
};

/** Approval trail, read-only. Access: audit.read_lessons or audit.read_applications (layout + API). */
export default function AuditPage() {
    const [type, setType] = useState<'' | 'lesson' | 'application'>('');
    const [entries, setEntries] = useState<Entry[]>([]);
    const [types, setTypes] = useState<string[]>([]);
    const [nextBefore, setNextBefore] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(
        async (before?: string) => {
            setLoading(true);
            setError(null);
            try {
                const qs = new URLSearchParams();
                if (type) qs.set('type', type);
                if (before) qs.set('before', before);
                const res = await fetch(`/api/admin/audit?${qs.toString()}`);
                const data = await res.json();
                if (!data.success) throw new Error(data.error?.message || 'Failed to load the approval trail');
                setEntries((prev) => (before ? [...prev, ...data.data.entries] : data.data.entries));
                setTypes(data.data.types);
                setNextBefore(data.data.nextBefore);
            } catch (e: any) {
                setError(e.message);
            } finally {
                setLoading(false);
            }
        },
        [type]
    );

    useEffect(() => {
        load();
    }, [load]);

    return (
        <div className="max-w-6xl mx-auto px-4 py-8">
            <h1 className="text-2xl font-bold text-gray-900">Approval trail</h1>
            <p className="mt-1 text-sm text-gray-600">Every status change on trainer applications and lessons. Entries can't be edited or deleted.</p>

            {types.length > 1 && (
                <div className="mt-4 flex gap-2" role="tablist" aria-label="Filter by kind">
                    {[
                        { id: '', label: 'All' },
                        { id: 'application', label: 'Trainer applications' },
                        { id: 'lesson', label: 'Lessons' },
                    ].map((f) => (
                        <button
                            key={f.id}
                            role="tab"
                            aria-selected={type === f.id}
                            onClick={() => setType(f.id as typeof type)}
                            className={`px-3 py-1.5 rounded-full text-sm ${type === f.id ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800'}`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            )}

            {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}

            <div className="mt-6 overflow-x-auto bg-white rounded-lg shadow">
                <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 text-left text-gray-700">
                        <tr>
                            <th scope="col" className="px-4 py-3">When</th>
                            <th scope="col" className="px-4 py-3">About</th>
                            <th scope="col" className="px-4 py-3">Change</th>
                            <th scope="col" className="px-4 py-3">By</th>
                            <th scope="col" className="px-4 py-3">Reason</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {entries.map((e) => (
                            <tr key={e.id}>
                                <td className="px-4 py-3 whitespace-nowrap text-gray-700">{new Date(e.at).toLocaleString()}</td>
                                <td className="px-4 py-3">
                                    <span className="text-xs uppercase text-gray-500 mr-1">{e.entityType === 'lesson' ? 'Lesson' : 'Application'}</span>
                                    {e.subject}
                                </td>
                                <td className="px-4 py-3">
                                    {e.action === 'transition' ? (
                                        <span>
                                            {e.from ?? 'created'} → <strong>{e.to}</strong>
                                        </span>
                                    ) : (
                                        ACTION_TEXT[e.action] ?? e.action
                                    )}
                                    {e.uploadAccount && <div className="text-xs text-gray-600">Uploaded by: {e.uploadAccount.replace('_', ' ')}</div>}
                                </td>
                                <td className="px-4 py-3">
                                    {e.actor}
                                    <div className="text-xs text-gray-500">{e.actorRole}</div>
                                </td>
                                <td className="px-4 py-3 text-gray-700 max-w-xs break-words">{e.reason ?? ''}</td>
                            </tr>
                        ))}
                        {!loading && entries.length === 0 && (
                            <tr>
                                <td colSpan={5} className="px-4 py-8 text-center text-gray-600">No entries yet.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {loading && <p className="mt-4 text-gray-600" role="status">Loading…</p>}
            {!loading && nextBefore && (
                <button onClick={() => load(nextBefore)} className="mt-4 px-4 py-2 bg-gray-100 rounded-lg text-sm">
                    Load older entries
                </button>
            )}
        </div>
    );
}
