'use client';

import { Mail, Phone, MapPin, MessageSquare, CheckCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CONTACT_EMAIL, CONTACT_PHONE } from '@/lib/constants';

export default function ContactPage() {
    const t = useTranslations('Contact');
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        subject: '',
        message: '',
    });
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        setSuccess(false);

        try {
            const response = await fetch('/api/contact', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(formData),
            });

            const data = await response.json();

            if (data.success) {
                setSuccess(true);
                setFormData({
                    name: '',
                    email: '',
                    subject: '',
                    message: '',
                });
            } else {
                setError(data.error?.message || t('errors.failed'));
            }
        } catch (err) {
            setError(t('errors.occurred'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <main id="main-content" className="min-h-screen bg-gray-50 py-16">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
                <div className="text-center mb-12">
                    <h1 className="text-4xl font-bold text-gray-900 mb-4">{t('title')}</h1>
                    <p className="text-xl text-gray-600">
                        {t('subtitle')}
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Contact Information */}
                    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
                        <h2 className="text-2xl font-bold text-gray-900 mb-6">{t('getInTouch')}</h2>

                        <div className="space-y-6">
                            <div className="flex items-start">
                                <div className="flex-shrink-0">
                                    <Mail className="h-6 w-6 text-blue-600" aria-hidden="true" />
                                </div>
                                <div className="ms-4">
                                    <h3 className="text-sm font-semibold text-gray-900">{t('email')}</h3>
                                    <p className="mt-1 text-gray-700">
                                        <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 rounded">
                                            {CONTACT_EMAIL}
                                        </a>
                                    </p>
                                </div>
                            </div>

                            {CONTACT_PHONE && (
                            <div className="flex items-start">
                                <div className="flex-shrink-0">
                                    <Phone className="h-6 w-6 text-blue-600" aria-hidden="true" />
                                </div>
                                <div className="ms-4">
                                    <h3 className="text-sm font-semibold text-gray-900">{t('phone')}</h3>
                                    <p className="mt-1 text-gray-700">
                                        <a href={`tel:${CONTACT_PHONE}`} dir="ltr" className="underline hover:text-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 rounded">
                                            {CONTACT_PHONE}
                                        </a>
                                    </p>
                                </div>
                            </div>
                            )}

                            <div className="flex items-start">
                                <div className="flex-shrink-0">
                                    <MapPin className="h-6 w-6 text-blue-600" aria-hidden="true" />
                                </div>
                                <div className="ms-4">
                                    <h3 className="text-sm font-semibold text-gray-900">{t('office')}</h3>
                                    <p className="mt-1 text-gray-600 whitespace-pre-line">
                                        {t('address')}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-8 pt-8 border-t border-gray-200">
                            <h3 className="text-sm font-semibold text-gray-900 mb-4">{t('businessHours')}</h3>
                            <div className="space-y-2 text-sm text-gray-600">
                                <p>{t('hours.weekdays')}</p>
                                <p>{t('hours.saturday')}</p>
                                <p>{t('hours.sunday')}</p>
                            </div>
                        </div>
                    </div>

                    {/* Contact Form */}
                    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
                        <h2 className="text-2xl font-bold text-gray-900 mb-6">{t('sendMessage')}</h2>

                        {success && (
                            <div className="mb-6 bg-green-50 border-l-4 border-green-500 p-4 rounded">
                                <div className="flex items-center">
                                    <CheckCircle className="h-5 w-5 text-green-500 mr-2" />
                                    <p className="text-green-800 font-medium">{t('successMessage')}</p>
                                </div>
                            </div>
                        )}

                        {error && (
                            <div className="mb-6 bg-red-50 border-l-4 border-red-500 p-4 rounded">
                                <p className="text-red-800">{error}</p>
                            </div>
                        )}

                        <form className="space-y-6" onSubmit={handleSubmit}>
                            <div>
                                <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('form.nameLabel')}
                                </label>
                                <input
                                    type="text"
                                    id="name"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    className="w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    placeholder={t('form.namePlaceholder')}
                                    required
                                />
                            </div>

                            <div>
                                <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('form.emailLabel')}
                                </label>
                                <input
                                    type="email"
                                    id="email"
                                    value={formData.email}
                                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                    className="w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    placeholder={t('form.emailPlaceholder')}
                                    required
                                />
                            </div>

                            <div>
                                <label htmlFor="subject" className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('form.subjectLabel')}
                                </label>
                                <input
                                    type="text"
                                    id="subject"
                                    value={formData.subject}
                                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                    className="w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    placeholder={t('form.subjectPlaceholder')}
                                    required
                                />
                            </div>

                            <div>
                                <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('form.messageLabel')}
                                </label>
                                <textarea
                                    id="message"
                                    rows={5}
                                    value={formData.message}
                                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                                    className="w-full rounded-md border border-gray-300 px-4 py-2 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    placeholder={t('form.messagePlaceholder')}
                                    required
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full inline-flex items-center justify-center px-6 py-3 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <MessageSquare className="h-5 w-5 mr-2" aria-hidden="true" />
                                {loading ? t('form.sending') : t('form.submit')}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </main>
    );
}
