'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useUser } from '@clerk/nextjs';
import { ArrowLeft, ArrowRight, CheckCircle, Loader2, Smartphone } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { formatCurrency } from '@/lib/utils';
import { submitManualPayment } from '@/app/actions/payment';
import { checkEnrollment } from '@/app/actions/enrollment';
import { INSTAPAY_PHONE_NUMBER } from '@/lib/payment-constants';

interface Course {
    _id: string;
    title: string;
    description: string;
    price: number;
    isFree: boolean;
    thumbnail?: string;
}

/**
 * Checkout. Payment today is a manual InstaPay / Vodafone Cash transfer that an
 * admin approves; online card payment is not offered, so there is no card UI here.
 */
export default function CheckoutPage() {
    const t = useTranslations('Checkout');
    const locale = useLocale();
    const params = useParams();
    const router = useRouter();
    const { isSignedIn, isLoaded } = useUser();
    const BackArrow = locale === 'ar' ? ArrowRight : ArrowLeft;

    const courseId = typeof params.id === 'string' ? params.id : '';

    const [course, setCourse] = useState<Course | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [formError, setFormError] = useState<string | null>(null);

    const [receipt, setReceipt] = useState<File | null>(null);
    const [phoneNumber, setPhoneNumber] = useState('');
    const [manualMethod, setManualMethod] = useState<'VODAFONE_CASH' | 'INSTAPAY'>('INSTAPAY');
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    useEffect(() => {
        if (!isLoaded || !courseId) return;
        if (!isSignedIn) {
            router.push('/auth/login');
            return;
        }
        (async () => {
            try {
                const enrolled = await checkEnrollment(courseId);
                if (enrolled.success && enrolled.data?.isEnrolled) {
                    router.push(`/courses/${courseId}/watch`);
                    return;
                }
                const response = await fetch(`/api/courses/${courseId}`);
                const result = await response.json();
                if (!result.success) throw new Error(result.error?.message || t('loadFailed'));
                if (result.data.course.isFree) {
                    router.push(`/courses/${courseId}`);
                    return;
                }
                setCourse(result.data.course);
            } catch (err: any) {
                setLoadError(err.message);
            } finally {
                setLoading(false);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isSignedIn, isLoaded, courseId]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!receipt) {
            setFormError(t('receiptRequired'));
            return;
        }
        setSubmitting(true);
        setFormError(null);
        try {
            const formData = new FormData();
            formData.append('receipt', receipt);
            formData.append('phoneNumber', phoneNumber);
            formData.append('paymentMethod', manualMethod);
            const result = await submitManualPayment(courseId, formData);
            if (!result.success) throw new Error(result.error?.message || t('submitFailed'));
            setSubmitted(true);
        } catch (err: any) {
            setFormError(err.message);
        } finally {
            setSubmitting(false);
        }
    };

    if (!isLoaded || loading) {
        return (
            <main id="main-content" className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center" role="status">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto" aria-hidden="true" />
                    <p className="mt-4 text-gray-700">{t('loading')}</p>
                </div>
            </main>
        );
    }

    if (!isSignedIn || loadError || !course) {
        return (
            <main id="main-content" className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('unableToLoad')}</h1>
                    <p className="text-gray-700 mb-6">{loadError || t('tryAgain')}</p>
                    <Link href="/courses" className="text-blue-700 underline">
                        {t('backToCourses')}
                    </Link>
                </div>
            </main>
        );
    }

    if (submitted) {
        return (
            <main id="main-content" className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="max-w-md w-full mx-4 bg-white rounded-lg shadow-lg p-8 text-center" role="status">
                    <CheckCircle className="h-16 w-16 text-green-600 mx-auto mb-4" aria-hidden="true" />
                    <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('submittedTitle')}</h1>
                    <p className="text-gray-700 mb-6">{t('submittedBody')}</p>
                    <Link
                        href={`/courses/${courseId}`}
                        className="inline-block w-full px-6 py-3 bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                    >
                        {t('backToCourse')}
                    </Link>
                </div>
            </main>
        );
    }

    const price = formatCurrency(course.price, locale);
    const inputClass =
        'w-full px-4 py-2 border border-gray-400 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700';

    return (
        <main id="main-content" className="min-h-screen bg-gray-50 py-8">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                <Link
                    href={`/courses/${courseId}`}
                    className="inline-flex items-center gap-2 text-blue-700 hover:text-blue-800 mb-6 underline"
                >
                    <BackArrow className="h-5 w-5" aria-hidden="true" />
                    {t('backToCourse')}
                </Link>

                <div className="bg-white rounded-lg shadow-md p-6 mb-6 flex items-start gap-4">
                    {course.thumbnail && (
                        // Decorative: the course title next to it already names the course.
                        <img src={course.thumbnail} alt="" className="w-24 h-24 object-cover rounded-lg" />
                    )}
                    <div className="flex-1">
                        <h1 className="text-2xl font-bold text-gray-900 mb-2">{course.title}</h1>
                        <p className="text-3xl font-bold text-blue-700">{price}</p>
                    </div>
                </div>

                {formError && (
                    <div role="alert" className="bg-red-50 border border-red-300 rounded-lg p-4 mb-6">
                        <p className="text-red-900">{formError}</p>
                    </div>
                )}

                <div className="bg-white rounded-lg shadow-md p-6">
                    <form onSubmit={handleSubmit}>
                        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                            <Smartphone className="h-5 w-5" aria-hidden="true" />
                            {t('manualTitle')}
                        </h2>
                        <p className="text-sm text-gray-700 mb-4">{t('cardUnavailable')}</p>

                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                            <h3 className="font-semibold text-blue-900 mb-2">{t('instructionsTitle')}</h3>
                            <ol className="list-decimal ps-6 space-y-1 text-blue-900 text-sm">
                                <li>{t('stepTransfer', { price })}</li>
                                <li>
                                    {t('stepNumber')}{' '}
                                    <strong className="font-mono text-lg" dir="ltr">
                                        {INSTAPAY_PHONE_NUMBER}
                                    </strong>
                                </li>
                                <li>{t('stepScreenshot')}</li>
                                <li>{t('stepUpload')}</li>
                                <li>{t('stepWait')}</li>
                            </ol>
                        </div>

                        <fieldset className="mb-4">
                            <legend className="block text-sm font-medium text-gray-800 mb-2">{t('methodLabel')}</legend>
                            <div className="flex gap-6">
                                {(
                                    [
                                        ['INSTAPAY', t('instapay')],
                                        ['VODAFONE_CASH', t('vodafoneCash')],
                                    ] as const
                                ).map(([value, label]) => (
                                    <label key={value} className="flex items-center gap-2">
                                        <input
                                            type="radio"
                                            name="manualMethod"
                                            value={value}
                                            checked={manualMethod === value}
                                            onChange={() => setManualMethod(value)}
                                            className="h-4 w-4"
                                        />
                                        {label}
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        <div className="mb-4">
                            <label htmlFor="sender-phone" className="block text-sm font-medium text-gray-800 mb-2">
                                {t('phoneLabel')}
                            </label>
                            <input
                                id="sender-phone"
                                type="tel"
                                dir="ltr"
                                autoComplete="tel"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                placeholder="01XXXXXXXXX"
                                className={`${inputClass} text-start`}
                            />
                        </div>

                        <div className="mb-6">
                            <label htmlFor="receipt" className="block text-sm font-medium text-gray-800 mb-2">
                                {t('receiptLabel')}
                            </label>
                            <input
                                id="receipt"
                                type="file"
                                accept="image/*"
                                required
                                aria-describedby="receipt-hint"
                                onChange={(e) => setReceipt(e.target.files?.[0] || null)}
                                className={inputClass}
                            />
                            <p id="receipt-hint" className="mt-2 text-sm text-gray-700">
                                {receipt ? t('receiptSelected', { name: receipt.name }) : t('receiptHint')}
                            </p>
                        </div>

                        <button
                            type="submit"
                            disabled={submitting || !receipt}
                            className="w-full px-6 py-3 bg-green-700 text-white rounded-lg font-medium hover:bg-green-800 disabled:bg-gray-500 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800"
                        >
                            {submitting ? (
                                <span className="inline-flex items-center gap-2">
                                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                                    {t('submitting')}
                                </span>
                            ) : (
                                t('submit')
                            )}
                        </button>
                    </form>
                </div>
            </div>
        </main>
    );
}
