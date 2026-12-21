'use client';

import { useEffect, useState } from 'react';

type Lookup = {
    user: { id: string; name: string; email: string; role: string; isActive: boolean; createdAt: string } | null;
    enrollments: { id: string; course: string; paymentStatus: string; enrolledAt: string; lessonsWatched: number }[];
    orders: {
        id: string;
        course: string;
        amount: number;
        currency: string;
        status: string;
        paymentMethod: string;
        rejectionReason: string | null;
        createdAt: string;
    }[];
};

type Rejected = {
    id: string;
    user: string;
    email: string | null;
    course: string;
    amount: number;
    currency: string;
    paymentMethod: string;
    rejectionReason: string | null;
    createdAt: string;
};

const date = (d: string) => new Date(d).toLocaleDateString();

/** Support view, read-only. Access: users.read + enrollments.read + orders.read (layout + API). */
export default function SupportPage() {
    const [email, setEmail] = useState('');
    const [result, setResult] = useState<Lookup | null>(null);
    const [rejected, setRejected] = useState<Rejected[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetch('/api/admin/support/rejected-orders')
            .then((r) => r.json())
            .then((d) => d.success && setRejected(d.data.orders))
            .catch(() => undefined);
    }, []);

    const lookup = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const res = await fetch(`/api/admin/support/lookup?email=${encodeURIComponent(email)}`);
            const d = await res.json();
            if (!d.success) throw new Error(d.error?.message || 'Lookup failed');
            setResult(d.data);
        } catch (err: any) {
            setError(err.message);
            setResult(null);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
            <div>
                <h1 className="text-2xl font-bold text-gray-900">Support</h1>
                <p className="mt-1 text-sm text-gray-600">Read-only. Look up an account to see its enrollments and orders.</p>
            </div>

            <form onSubmit={lookup} className="flex gap-2">
                <label htmlFor="support-email" className="sr-only">Email</label>
                <input
                    id="support-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg"
                />
                <button type="submit" disabled={busy} className="px-4 py-2 bg-blue-600 text-white rounded-lg disabled:opacity-50">
                    {busy ? 'Looking…' : 'Look up'}
                </button>
            </form>
            {error && <p role="alert" className="text-red-700">{error}</p>}

            {result && !result.user && <p className="text-gray-700">No account with that email.</p>}
            {result?.user && (
                <section className="bg-white rounded-lg shadow p-6 space-y-6">
                    <div>
                        <h2 className="text-lg font-semibold">{result.user.name}</h2>
                        <p className="text-sm text-gray-700">
                            {result.user.email} · {result.user.role} · joined {date(result.user.createdAt)}
                            {!result.user.isActive && <span className="ml-2 text-red-700">(inactive)</span>}
                        </p>
                    </div>
                    <div>
                        <h3 className="font-medium mb-2">Enrollments ({result.enrollments.length})</h3>
                        <ul className="divide-y text-sm">
                            {result.enrollments.map((e) => (
                                <li key={e.id} className="py-2 flex justify-between gap-4">
                                    <span>{e.course}</span>
                                    <span className="text-gray-600">
                                        {e.paymentStatus} · {e.lessonsWatched} lessons watched · {date(e.enrolledAt)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div>
                        <h3 className="font-medium mb-2">Orders ({result.orders.length})</h3>
                        <ul className="divide-y text-sm">
                            {result.orders.map((o) => (
                                <li key={o.id} className="py-2">
                                    <div className="flex justify-between gap-4">
                                        <span>{o.course}</span>
                                        <span className="text-gray-600">
                                            {o.amount} {o.currency} · {o.paymentMethod} · <strong>{o.status}</strong> · {date(o.createdAt)}
                                        </span>
                                    </div>
                                    {o.rejectionReason && <p className="text-red-700">Reason: {o.rejectionReason}</p>}
                                </li>
                            ))}
                        </ul>
                    </div>
                </section>
            )}

            <section>
                <h2 className="text-lg font-semibold mb-2">Recent rejected orders</h2>
                <div className="overflow-x-auto bg-white rounded-lg shadow">
                    <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 text-left">
                            <tr>
                                <th scope="col" className="px-4 py-2">Date</th>
                                <th scope="col" className="px-4 py-2">Student</th>
                                <th scope="col" className="px-4 py-2">Course</th>
                                <th scope="col" className="px-4 py-2">Amount</th>
                                <th scope="col" className="px-4 py-2">Reason</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {rejected.map((o) => (
                                <tr key={o.id}>
                                    <td className="px-4 py-2 whitespace-nowrap">{date(o.createdAt)}</td>
                                    <td className="px-4 py-2">{o.user}<div className="text-xs text-gray-500">{o.email}</div></td>
                                    <td className="px-4 py-2">{o.course}</td>
                                    <td className="px-4 py-2 whitespace-nowrap">{o.amount} {o.currency} · {o.paymentMethod}</td>
                                    <td className="px-4 py-2">{o.rejectionReason ?? ''}</td>
                                </tr>
                            ))}
                            {rejected.length === 0 && (
                                <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-600">No rejected orders.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
