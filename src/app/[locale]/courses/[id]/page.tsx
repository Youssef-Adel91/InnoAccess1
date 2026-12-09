'use client';

import { normalizeRole } from '@/lib/roles';
import { formatCurrency } from '@/lib/utils';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useUser } from '@clerk/nextjs';
import { Link, useRouter } from '@/i18n/navigation';
import { useTranslations, useLocale } from 'next-intl';
import { ArrowLeft, ArrowRight, BookOpen, Clock, Users, Star, Video, Lock, PlayCircle, Calendar, Copy } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { enrollInCourse, checkEnrollment } from '@/app/actions/enrollment';
import { LiveSessionAction } from '@/components/courses/LiveSessionAction';
import LiveCourseLobby from '@/components/courses/LiveCourseLobby';

interface Course {
    _id: string;
    title: string;
    description: string;
    categoryId: {
        name: string;
        slug: string;
    };
    trainerId: {
        _id: string;
        name: string | null;
    } | null;
    isFree: boolean;
    price: number;
    originalPrice?: number;
    thumbnail?: string;
    enrollmentCount: number;
    rating: number;
    modules: Module[];
    courseType: 'RECORDED' | 'LIVE';
    // Public data has only startDate and durationMinutes. The links and
    // instructions come from the authenticated content endpoint once enrolled.
    liveSession?: {
        startDate: string | Date;
        durationMinutes: number;
        zoomMeetingLink?: string;
        zoomRecordingLink?: string;
        isRecordingAvailable?: boolean;
        instructions?: string;
    };
}

interface Module {
    _id: string;
    title: string;
    videos: VideoLesson[]; // approved lessons only (filtered on the server)
    lessonCount: number;
    order: number;
}

interface VideoLesson {
    _id: string;
    title: string;
    duration: number;
    order: number;
    isFreePreview: boolean;
}

export default function CourseDetailPage() {
    const locale = useLocale();
    const params = useParams();
    const router = useRouter();
    const { isSignedIn, user } = useUser();
    const courseId = params.id as string;

    const [course, setCourse] = useState<Course | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isEnrolled, setIsEnrolled] = useState(false);
    const [paymentOrder, setPaymentOrder] = useState<{ status: string; rejectionReason?: string } | null>(null);
    const [enrolling, setEnrolling] = useState(false);
    const [generatingAffiliate, setGeneratingAffiliate] = useState(false);
    const [copied, setCopied] = useState(false);
    const [liveDetailsLoaded, setLiveDetailsLoaded] = useState(false);

    const t = useTranslations('CourseDetails');
    const tCat = useTranslations('Categories');
    const isAr = locale === 'ar';
    const BackArrow = isAr ? ArrowRight : ArrowLeft;
    const numLocale = isAr ? 'ar-EG' : 'en-GB';
    const nf = new Intl.NumberFormat(numLocale);
    const catName = (c: { name: string; slug?: string }) => (c.slug && tCat.has(c.slug) ? tCat(c.slug) : c.name);

    useEffect(() => {
        fetchCourse();
        checkEnrollmentStatus();
    }, [courseId]);

    // Enrolled students of a live course need the session links and notes,
    // which only the authenticated content endpoint returns.
    useEffect(() => {
        if (!isEnrolled || course?.courseType !== 'LIVE' || liveDetailsLoaded) return;
        (async () => {
            try {
                const res = await fetch(`/api/courses/${courseId}/content`, { cache: 'no-store' });
                if (!res.ok) return;
                const result = await res.json();
                const liveSession = result.data?.course?.liveSession;
                if (liveSession) {
                    setCourse((prev) => (prev ? { ...prev, liveSession } : prev));
                }
            } catch (err) {
                console.error('Failed to load live session details:', err);
            } finally {
                setLiveDetailsLoaded(true);
            }
        })();
    }, [isEnrolled, course?.courseType, courseId, liveDetailsLoaded]);

    const fetchCourse = async () => {
        setLoading(true);
        try {
            const response = await fetch(`/api/courses/${courseId}`);
            const result = await response.json();

            if (!result.success) {
                throw new Error(result.error?.message || t('loadFailed'));
            }

            setCourse(result.data?.course || null);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const checkEnrollmentStatus = async () => {
        try {
            const result = await checkEnrollment(courseId);
            if (result.success) {
                setIsEnrolled(result.data?.isEnrolled || false);
                setPaymentOrder(result.data?.order || null);
            }
        } catch (err) {
            console.error('Failed to check enrollment:', err);
        }
    };

    const handleEnroll = async () => {
        if (!isSignedIn) {
            router.push('/auth/login');
            return;
        }

        setEnrolling(true);
        setError(null);

        try {
            const result = await enrollInCourse(courseId);

            if (!result.success) {
                throw new Error(result.error?.message || t('enrollFailed'));
            }

            setIsEnrolled(true);
            await fetchCourse(); // Refresh to update enrollment count
        } catch (err: any) {
            setError(err.message);
        } finally {
            setEnrolling(false);
        }
    };

    const handleGenerateAffiliateLink = async () => {
        setGeneratingAffiliate(true);
        try {
            const response = await fetch('/api/volunteer/affiliate-code');
            const result = await response.json();
            if (!result.success) throw new Error(result.error?.message);

            const code    = result.data.affiliateCode as string;
            const baseUrl = window.location.origin;

            // Use the URL constructor + URLSearchParams so every component is
            // correctly percent-encoded — safe against special chars in any field.
            const url = new URL(`/${params.locale as string}/courses/${courseId}`, baseUrl);
            url.searchParams.set('ref', code);
            const link = url.toString();

            const copyText = t('affiliateCopyText', {
                description: course?.title || t('checkOut'),
                url: link,
            });

            // Modern Clipboard API (requires HTTPS or localhost)
            try {
                await navigator.clipboard.writeText(copyText);
            } catch {
                // Fallback for HTTP contexts or older browsers
                const ta = document.createElement('textarea');
                ta.value = copyText;
                ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }

            setCopied(true);
            setTimeout(() => setCopied(false), 3000);
        } catch (err: any) {
            console.error('Failed to generate affiliate link:', err);
            setError(t('affiliateFailed'));
            setTimeout(() => setError(null), 5000);
        } finally {
            setGeneratingAffiliate(false);
        }
    };


    const getTotalDuration = () => {
        if (!course) return 0;
        let total = 0;
        course.modules.forEach((module) => {
            module.videos.forEach((video) => {
                total += video.duration;
            });
        });
        return total;
    };

    const getTotalLessons = () => {
        if (!course) return 0;
        let total = 0;
        course.modules.forEach((module) => {
            total += module.lessonCount;
        });
        return total;
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center" role="status">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto" aria-hidden="true"></div>
                    <p className="mt-4 text-gray-700">{t('loading')}</p>
                </div>
            </div>
        );
    }

    if (error || !course) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('notFound')}</h1>
                    <p className="text-gray-700 mb-6">{error || t('notFoundBody')}</p>
                    <Link href="/courses">
                        <Button variant="primary">{t('backToCourses')}</Button>
                    </Link>
                </div>
            </div>
        );
    }

    const totalDuration = getTotalDuration();
    const totalLessons = getTotalLessons();

    // 🎯 CRITICAL: Show LIVE Course Lobby for enrolled students in LIVE courses
    if (isEnrolled && course.courseType === 'LIVE' && course.liveSession) {
        // Wait for the enrolled-only session details (zoom links) before showing the lobby.
        if (!liveDetailsLoaded) {
            return (
                <div className="min-h-screen flex items-center justify-center">
                    <p role="status">{t('loading')}</p>
                </div>
            );
        }
        return <LiveCourseLobby course={course as any} />;
    }

    return (
        <main id="main-content" className="min-h-screen bg-gray-50">
            {/* Hero Section */}
            <div className="bg-gradient-to-br from-blue-600 to-purple-700 text-white py-12">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                    <Link href="/courses" className="inline-flex items-center text-white hover:text-gray-200 mb-6">
                        <BackArrow className="h-5 w-5 me-2" aria-hidden="true" />
                        {t('backToCourses')}
                    </Link>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                        {/* Course Info */}
                        <div className="lg:col-span-2">
                            <div className="flex items-center gap-3 mb-4">
                                <span className="inline-block px-3 py-1 bg-white/20 rounded-full text-sm font-medium">
                                    {catName(course.categoryId)}
                                </span>
                                {course.courseType === 'LIVE' && (
                                    <span className="inline-flex items-center gap-1 px-3 py-1 bg-red-500 rounded-full text-sm font-bold animate-pulse">
                                        <span aria-hidden="true">🔴</span> {t('liveWorkshop')}
                                    </span>
                                )}
                            </div>
                            <h1 className="text-4xl font-bold mb-4">{course.title}</h1>
                            <p className="text-lg text-white/90 mb-6">{course.description}</p>

                            {/* Live Session Info Banner */}
                            {course.courseType === 'LIVE' && course.liveSession && (
                                <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg p-4 mb-6">
                                    <div className="flex items-center gap-2 mb-2">
                                        <Calendar className="h-5 w-5" aria-hidden="true" />
                                        <span className="font-semibold">{t('workshopScheduled')}</span>
                                    </div>
                                    <p className="text-lg font-bold mb-1">
                                        {new Date(course.liveSession.startDate).toLocaleString(numLocale, {
                                            dateStyle: 'full',
                                            timeStyle: 'short'
                                        })}
                                    </p>
                                    <p className="text-sm text-white/80">
                                        {t('duration')}: {t('minutes', { count: course.liveSession.durationMinutes })}
                                    </p>
                                    {course.liveSession.instructions && (
                                        <p className="text-sm text-white/90 mt-2 pt-2 border-t border-white/20">
                                            <span aria-hidden="true">📋</span> <strong>{t('note')}</strong> {course.liveSession.instructions}
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-6 text-sm">
                                {course.rating > 0 && (
                                    <span className="flex items-center gap-1">
                                        <Star className="h-5 w-5 fill-yellow-400 text-yellow-400" aria-hidden="true" />
                                        {t('rating', { value: nf.format(course.rating) })}
                                    </span>
                                )}
                                <span className="flex items-center gap-1">
                                    <Users className="h-5 w-5" aria-hidden="true" />
                                    {t('students', { count: course.enrollmentCount || 0 })}
                                </span>
                                {course.courseType === 'RECORDED' && totalDuration > 0 && (
                                    <span className="flex items-center gap-1">
                                        <Clock className="h-5 w-5" aria-hidden="true" />
                                        {t('minutes', { count: Math.floor(totalDuration / 60) })}
                                    </span>
                                )}
                            </div>

                            {course.trainerId?.name && (
                                <p className="mt-4 text-white/80">
                                    {t('createdBy')} <strong>{course.trainerId.name}</strong>
                                </p>
                            )}
                        </div>

                        {/* Enrollment Card */}
                        <div className="lg:col-span-1">
                            <div className="bg-white rounded-lg shadow-xl p-6">
                                {course.thumbnail && (
                                    <img
                                        src={course.thumbnail}
                                        alt=""
                                        className="w-full h-40 object-cover rounded-lg mb-4"
                                    />
                                )}

                                <div className="text-center mb-6">
                                    {course.isFree ? (
                                        <p className="text-3xl font-bold text-green-700">{t('free')}</p>
                                    ) : (
                                        <div>
                                            {course.originalPrice && course.originalPrice > course.price && (
                                                <p className="text-xl font-medium text-gray-600 line-through mb-1">
                                                    {formatCurrency(course.originalPrice, locale)}
                                                </p>
                                            )}
                                            <p className="text-3xl font-bold text-gray-900">
                                                {formatCurrency(course.price, locale)}
                                            </p>
                                            <p className="text-sm text-gray-700">{t('oneTimePayment')}</p>
                                        </div>
                                    )}
                                </div>

                                {isSignedIn ? (
                                    isEnrolled ? (
                                        course.courseType === 'LIVE' && course.liveSession ? (
                                            <LiveSessionAction liveSession={course.liveSession as any} />
                                        ) : (
                                            <Link href={`/courses/${courseId}/watch`}>
                                                <Button variant="primary" className="w-full mb-3">
                                                    {t('continueLearning')}
                                                </Button>
                                            </Link>
                                        )
                                    ) : course.isFree ? (
                                        <Button
                                            variant="primary"
                                            className="w-full mb-3"
                                            onClick={handleEnroll}
                                            disabled={enrolling}
                                        >
                                            {enrolling ? t('enrolling') : t('enrollFree')}
                                        </Button>
                                    ) : paymentOrder?.status === 'PENDING' ? (
                                        <div role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
                                            <p className="font-semibold">{t('paymentPendingTitle')}</p>
                                            <p className="mt-1 text-sm">{t('paymentPendingBody')}</p>
                                        </div>
                                    ) : (
                                        <>
                                            {paymentOrder?.status === 'REJECTED' && (
                                                <div role="alert" className="mb-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900">
                                                    <p className="font-semibold">{t('paymentRejectedTitle')}</p>
                                                    {paymentOrder.rejectionReason && (
                                                        <p className="mt-1 text-sm">{paymentOrder.rejectionReason}</p>
                                                    )}
                                                </div>
                                            )}
                                            <Link href={`/courses/${courseId}/checkout`}>
                                                <Button variant="primary" className="w-full mb-3">
                                                    {t('buyNow')}
                                                </Button>
                                            </Link>
                                        </>
                                    )
                                ) : (
                                    <Link href="/auth/login">
                                        <Button variant="primary" className="w-full mb-3">
                                            {t('signInToEnroll')}
                                        </Button>
                                    </Link>
                                )}

                                {/* Volunteer Affiliate Action */}
                                {normalizeRole(user?.publicMetadata?.role) === 'volunteer' && (
                                    <div className="mt-4 pt-4 border-t border-gray-100">
                                        <Button
                                            variant="outline"
                                            className="w-full mb-3 flex items-center justify-center gap-2 border-dashed border-2 border-blue-300 text-blue-700 hover:bg-blue-50 transition-all duration-200"
                                            onClick={handleGenerateAffiliateLink}
                                            disabled={generatingAffiliate}
                                        >
                                            {generatingAffiliate ? (
                                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                                            ) : copied ? (
                                                <span className="text-green-600 font-bold flex items-center gap-1">✓ {t('linkCopied')}</span>
                                            ) : (
                                                <>
                                                    <Copy className="h-4 w-4" />
                                                    {t('generateAffiliateLink')}
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                )}

                                <div className="text-sm text-gray-600 space-y-2">
                                    <p className="flex items-center gap-2">
                                        <BookOpen className="h-4 w-4" aria-hidden="true" />
                                        {t('lessons', { count: totalLessons })}
                                    </p>
                                    <p className="flex items-center gap-2">
                                        <Video className="h-4 w-4" aria-hidden="true" />
                                        {t('modules', { count: course.modules.length })}
                                    </p>
                                    {totalDuration > 0 && (
                                    <p className="flex items-center gap-2">
                                        <Clock className="h-4 w-4" aria-hidden="true" />
                                        {t('hoursMinutes', { h: Math.floor(totalDuration / 3600), m: Math.floor((totalDuration % 3600) / 60) })}
                                    </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Course Content */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Main Content */}
                    <div className="lg:col-span-3">
                        <h2 className="text-2xl font-bold text-gray-900 mb-6">
                            {course.courseType === 'LIVE' ? t('workshopInfo') : t('courseContent')}
                        </h2>

                        {course.courseType === 'LIVE' && course.liveSession ? (
                            /* LIVE Course Info */<div className="bg-white rounded-lg shadow-md p-8">
                                <div className="text-center mb-6">
                                    <div className="inline-flex items-center justify-center w-16 h-16 bg-red-100 rounded-full mb-4">
                                        <Calendar className="h-8 w-8 text-red-600" />
                                    </div>
                                    <h3 className="text-2xl font-bold text-gray-900 mb-2">{t('liveZoomWorkshop')}</h3>
                                    <p className="text-gray-600">
                                        {t('liveZoomBody')}
                                    </p>
                                </div>

                                <div className="space-y-4 border-t pt-6">
                                    <div className="flex items-start gap-3">
                                        <Calendar className="h-5 w-5 text-blue-600 mt-0.5" />
                                        <div>
                                            <p className="font-semibold text-gray-900">{t('scheduledDateTime')}</p>
                                            <p className="text-gray-700">
                                                {new Date(course.liveSession.startDate).toLocaleString(numLocale, {
                                                    dateStyle: 'full',
                                                    timeStyle: 'long'
                                                })}
                                            </p>
                                            <p className="text-xs text-gray-500 mt-1">
                                                {t('localTimezone')}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-start gap-3">
                                        <Clock className="h-5 w-5 text-blue-600 mt-0.5" />
                                        <div>
                                            <p className="font-semibold text-gray-900">{t('duration')}</p>
                                            <p className="text-gray-700">{t('minutes', { count: course.liveSession.durationMinutes })}</p>
                                        </div>
                                    </div>

                                    {course.liveSession.instructions && (
                                        <div className="flex items-start gap-3">
                                            <BookOpen className="h-5 w-5 text-blue-600 mt-0.5" />
                                            <div>
                                                <p className="font-semibold text-gray-900">{t('preparation')}</p>
                                                <p className="text-gray-700">{course.liveSession.instructions}</p>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {isEnrolled && (
                                    <div className="mt-6 pt-6 border-t">
                                        <p className="text-sm text-gray-600 mb-3">
                                            <span aria-hidden="true">📧</span> {t('reminders')}
                                        </p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            /* RECORDED Course Modules: only real, approved lessons are listed */
                            totalLessons === 0 ? (
                                <div className="bg-white rounded-lg shadow-md p-8 text-center" role="status">
                                    <h3 className="font-semibold text-gray-900">{t('noLessonsTitle')}</h3>
                                    <p className="mt-2 text-gray-700">{t('noLessonsBody')}</p>
                                </div>
                            ) : (
                            <div className="space-y-4">
                                {course.modules.filter((m) => m.lessonCount > 0).map((module, index) => (
                                    <div key={module._id} className="bg-white rounded-lg shadow-md overflow-hidden">
                                        <div className="px-6 py-4 bg-gray-50 border-b">
                                            <h3 className="font-semibold text-gray-900">
                                                {t('moduleN', { n: module.order })}: {module.title}
                                            </h3>
                                            <p className="text-sm text-gray-600 mt-1">
                                                {t('lessons', { count: module.lessonCount })}
                                            </p>
                                        </div>

                                        <div className="divide-y">
                                            {module.videos
                                                .map((video, videoIndex) => (
                                                    <div key={video._id} className="px-6 py-3 flex items-center justify-between hover:bg-gray-50">
                                                        <div className="flex items-center flex-1">
                                                            {video.isFreePreview || course.isFree || isEnrolled ? (
                                                                <PlayCircle className="h-5 w-5 text-blue-600 me-3" aria-hidden="true" />
                                                            ) : (
                                                                <Lock className="h-5 w-5 text-gray-600 me-3" aria-label={t('locked')} role="img" />
                                                            )}
                                                            <div>
                                                                <p className="font-medium text-gray-900">{video.title}</p>
                                                                {video.isFreePreview && !course.isFree && (
                                                                    <span className="text-xs bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
                                                                        {t('freePreview')}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {video.duration > 0 && (
                                                        <span className="text-sm text-gray-700" dir="ltr">
                                                            {Math.floor(video.duration / 60)}:{(video.duration % 60).toString().padStart(2, '0')}
                                                        </span>
                                                        )}
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            )
                        )}
                    </div>

                </div>
            </div>
        </main>
    );
}
