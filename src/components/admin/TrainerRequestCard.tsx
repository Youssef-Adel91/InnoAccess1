'use client';

import { useState } from 'react';
import {
    approveTrainer,
    rejectTrainer,
    requestTrainerInfo,
    startApplicationReview,
} from '@/app/actions/trainerApplication';
import type { ApplicationStatus } from '@/lib/applicationStatus';

export interface TrainerApplicationRow {
    _id: string;
    userId: { _id: string; name: string; email: string } | null;
    bio: string;
    linkedInUrl?: string;
    websiteUrl?: string;
    cvUrl?: string;
    specialization: string;
    courseTitle?: string;
    sampleVideoUrl?: string;
    status: ApplicationStatus;
    infoRequest?: string;
    createdAt: string | Date;
    statusChangedAt?: string | Date;
}

interface TrainerRequestCardProps {
    application: TrainerApplicationRow;
    onStatusUpdate?: () => void;
}

const STATUS_LABEL: Record<ApplicationStatus, string> = {
    new: 'New',
    in_review: 'In review',
    needs_info: 'Waiting for applicant',
    accepted: 'Accepted',
    rejected: 'Rejected',
};

const STATUS_STYLE: Record<ApplicationStatus, string> = {
    new: 'bg-blue-100 text-blue-800',
    in_review: 'bg-purple-100 text-purple-800',
    needs_info: 'bg-amber-100 text-amber-900',
    accepted: 'bg-emerald-100 text-emerald-800',
    rejected: 'bg-red-100 text-red-800',
};

/** The one next action the reviewer sees for each status. */
const NEXT_ACTION: Record<ApplicationStatus, string> = {
    new: 'Next: start the review.',
    in_review: 'Next: decide. Accept, reject with a reason, or ask for more information.',
    needs_info: 'Waiting for the applicant to update the application. Nothing to do now.',
    accepted: 'Done.',
    rejected: 'Done.',
};

function safeHttps(url?: string): string | null {
    return url && /^https:\/\//i.test(url) ? url : null;
}

export function TrainerRequestCard({ application, onStatusUpdate }: TrainerRequestCardProps) {
    const [mode, setMode] = useState<'none' | 'reject' | 'info'>('none');
    const [text, setText] = useState('');
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const run = async (fn: () => Promise<{ success: boolean; data?: any; error?: { message: string } }>) => {
        setProcessing(true);
        setError(null);
        setNotice(null);
        try {
            const result = await fn();
            if (!result.success) throw new Error(result.error?.message || 'Something went wrong');
            if (result.data?.alreadyDone) setNotice(result.data.message);
            setMode('none');
            setText('');
            onStatusUpdate?.();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleApprove = () => {
        if (!confirm('Accept this application? The account becomes a trainer and gets an email with the next step.')) return;
        run(() => approveTrainer(application._id));
    };

    const handleSubmitText = () => {
        if (text.trim().length < 3) {
            setError(mode === 'reject' ? 'A rejection reason is required.' : 'Write what the applicant should add.');
            return;
        }
        run(() =>
            mode === 'reject'
                ? rejectTrainer(application._id, text.trim())
                : requestTrainerInfo(application._id, text.trim())
        );
    };

    const formatDate = (date: string | Date) =>
        new Date(date).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });

    const status = application.status;
    const sample = safeHttps(application.sampleVideoUrl);
    const cv = safeHttps(application.cvUrl);

    return (
        <div className="bg-white rounded-lg shadow-lg p-6 mb-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h3 className="text-xl font-bold text-gray-900 mb-1">
                        {application.userId?.name || 'Account no longer exists'}
                    </h3>
                    <p className="text-gray-600">{application.userId?.email || 'No email on file'}</p>
                    <p className="text-sm text-gray-500 mt-1">Applied on: {formatDate(application.createdAt)}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-sm font-semibold ${STATUS_STYLE[status]}`}>
                    {STATUS_LABEL[status]}
                </span>
            </div>

            <p className="mb-4 rounded-lg bg-gray-50 border border-gray-200 px-4 py-3 text-sm font-medium text-gray-800">
                {NEXT_ACTION[status]}
            </p>

            <dl className="mb-4 grid gap-2 sm:grid-cols-2 text-sm">
                <div>
                    <dt className="font-semibold text-gray-900">Course title</dt>
                    <dd className="text-gray-700">{application.courseTitle || 'Not given (older application)'}</dd>
                </div>
                <div>
                    <dt className="font-semibold text-gray-900">Sample video</dt>
                    <dd>
                        {sample ? (
                            <a href={sample} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline break-all">
                                Open sample video
                            </a>
                        ) : (
                            <span className="text-gray-700">Not given (older application)</span>
                        )}
                    </dd>
                </div>
                <div>
                    <dt className="font-semibold text-gray-900">Specialization</dt>
                    <dd className="text-gray-700">{application.specialization}</dd>
                </div>
            </dl>

            {status === 'needs_info' && application.infoRequest && (
                <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <span className="font-semibold">Asked for: </span>
                    <span className="whitespace-pre-wrap">{application.infoRequest}</span>
                </div>
            )}

            <div className="mb-4">
                <h4 className="font-semibold text-gray-900 mb-2">Professional Bio:</h4>
                <div className="bg-gray-50 p-4 rounded-lg max-h-40 overflow-y-auto">
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{application.bio}</p>
                </div>
            </div>

            <div className="mb-6 flex flex-wrap gap-4 text-sm">
                {safeHttps(application.linkedInUrl) && (
                    <a href={application.linkedInUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                        LinkedIn
                    </a>
                )}
                {safeHttps(application.websiteUrl) && (
                    <a href={application.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                        Website
                    </a>
                )}
                {cv && (
                    <a href={cv} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                        View CV
                    </a>
                )}
            </div>

            {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg" role="alert">
                    <p className="text-sm text-red-800">{error}</p>
                </div>
            )}
            {notice && (
                <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg" role="status">
                    <p className="text-sm text-blue-800">{notice}</p>
                </div>
            )}

            {status === 'new' && (
                <button
                    onClick={() => run(() => startApplicationReview(application._id))}
                    disabled={processing}
                    className="w-full bg-blue-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                    {processing ? 'Processing...' : 'Start review'}
                </button>
            )}

            {status === 'in_review' && mode === 'none' && (
                <div className="flex flex-wrap gap-3">
                    <button
                        onClick={handleApprove}
                        disabled={processing}
                        className="flex-1 bg-green-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                        {processing ? 'Processing...' : 'Accept'}
                    </button>
                    <button
                        onClick={() => setMode('info')}
                        disabled={processing}
                        className="flex-1 bg-amber-500 text-white py-3 px-4 rounded-lg font-medium hover:bg-amber-600 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                        Ask for more info
                    </button>
                    <button
                        onClick={() => setMode('reject')}
                        disabled={processing}
                        className="flex-1 bg-red-600 text-white py-3 px-4 rounded-lg font-medium hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                    >
                        Reject
                    </button>
                </div>
            )}

            {status === 'in_review' && mode !== 'none' && (
                <div>
                    <label htmlFor={`decision-${application._id}`} className="block font-semibold text-gray-900 mb-2">
                        {mode === 'reject' ? 'Rejection reason (sent to the applicant, required)' : 'What should the applicant add? (sent to them, required)'}
                    </label>
                    <textarea
                        id={`decision-${application._id}`}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent mb-3"
                    />
                    <div className="flex gap-3">
                        <button
                            onClick={handleSubmitText}
                            disabled={processing || text.trim().length < 3}
                            className={`flex-1 text-white py-2 px-4 rounded-lg font-medium disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors ${
                                mode === 'reject' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-500 hover:bg-amber-600'
                            }`}
                        >
                            {processing ? 'Processing...' : mode === 'reject' ? 'Confirm rejection' : 'Send request'}
                        </button>
                        <button
                            onClick={() => {
                                setMode('none');
                                setText('');
                                setError(null);
                            }}
                            disabled={processing}
                            className="flex-1 bg-gray-200 text-gray-700 py-2 px-4 rounded-lg font-medium hover:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
