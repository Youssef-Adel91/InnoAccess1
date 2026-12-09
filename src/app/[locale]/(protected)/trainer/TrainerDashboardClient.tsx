'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useTranslations } from 'next-intl';
import {
    Award,
    Users,
    DollarSign,
    BookOpen,
    PlusCircle,
    ArrowRight,
    TrendingUp,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getTrainerCourses } from '@/app/actions/courseManagement';

export default function TrainerDashboardPage() {
    const t = useTranslations('Dashboard');
    const { userId, isLoaded } = useAuth();

    const [courses, setCourses] = useState<any[]>([]);
    const [finance, setFinance] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!isLoaded) return;
        if (!userId) return;

        async function loadData() {
            setLoading(true);
            setError(null);
            try {
                const coursesRes = await getTrainerCourses();
                if (coursesRes.success) {
                    setCourses(coursesRes.data.courses || []);
                } else {
                    throw new Error(coursesRes.error?.message || 'فشل جلب الدورات');
                }

                const financeRes = await fetch('/api/trainer/finance');
                if (!financeRes.ok) throw new Error('فشل جلب البيانات المالية');
                
                const financeData = await financeRes.json();
                if (financeData.success) {
                    setFinance(financeData.data);
                } else {
                    throw new Error(financeData.error?.message || 'فشل جلب البيانات المالية');
                }
            } catch (err: any) {
                console.error("Failed to fetch dashboard data:", err);
                setError(err.message || "حدث خطأ أثناء جلب البيانات. يرجى المحاولة مرة أخرى.");
            } finally {
                setLoading(false);
            }
        }

        loadData();
    }, [isLoaded, userId]);

    if (!isLoaded || loading) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-4 border-purple-600 border-t-transparent mx-auto"></div>
                    <p className="mt-4 text-gray-600 font-medium">جاري تحميل بيانات لوحة التحكم...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4" dir="rtl">
                <div className="bg-white p-8 rounded-2xl shadow-sm text-center max-w-md w-full border border-red-100">
                    <div className="w-12 h-12 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                    <h3 className="text-lg font-bold text-gray-900 mb-2">عذراً، حدث خطأ</h3>
                    <p className="text-gray-600 text-sm mb-6">{error}</p>
                    <button 
                        onClick={() => window.location.reload()}
                        className="w-full py-2.5 px-4 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors font-medium"
                    >
                        إعادة المحاولة
                    </button>
                </div>
            </div>
        );
    }

    const publishedCourses = courses.filter(c => c.isPublished);
    const totalStudents = courses.reduce((sum, c) => sum + (c.enrollmentCount || 0), 0);

    const availableBalance = finance?.wallet?.availableBalance || 0;
    const totalEarned = finance?.wallet?.totalEarned || 0;

    // Platform fee example calculation based on earnings (if 10%)
    // But typically the totalEarned is the net amount. If you want to show gross, you'd need gross data.
    // We will just show totalEarned for Lifetime Earnings.

    const formatEGP = (num: number) => 
        new Intl.NumberFormat('ar-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(num);

    return (
        <main className="min-h-screen bg-gray-50 py-10 px-4 sm:px-6 lg:px-8" dir="rtl">
            <div className="max-w-7xl mx-auto space-y-8">
                {/* Welcome Banner - Purple Accent Theme */}
                <div className="bg-gradient-to-r from-purple-800 to-purple-600 rounded-3xl p-6 sm:p-10 text-white shadow-lg shadow-purple-600/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/30 text-purple-100 text-xs font-semibold mb-3">
                            <Award className="w-4 h-4" />
                            <span>حساب المدرب</span>
                        </div>
                        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                            مرحباً بك في لوحة تحكم المدرب
                        </h1>
                        <p className="mt-2 text-purple-100 max-w-xl text-sm sm:text-base">
                            إدارة دوراتك التدريبية، متابعة تفاعل الطلاب، والاطلاع على أرباحك في الوقت الفعلي.
                        </p>
                    </div>
                    <Link
                        href="/trainer/courses"
                        className="px-6 py-3 rounded-xl bg-white text-purple-700 font-bold hover:bg-purple-50 transition-colors shadow-sm flex items-center gap-2 whitespace-nowrap"
                    >
                        <PlusCircle className="w-4 h-4" />
                        <span>إنشاء دورة جديدة</span>
                    </Link>
                </div>

                {/* Trainer KPI Metrics */}
                <section>
                    <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-purple-600" />
                        <span>أداء المدرب</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-gray-500">إجمالي الطلاب</p>
                                <p className="text-3xl font-extrabold text-gray-900 mt-1">{totalStudents}</p>
                            </div>
                            <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
                                <Users className="w-6 h-6" />
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-gray-500">إجمالي الأرباح</p>
                                <p className="text-3xl font-extrabold text-purple-600 mt-1">{formatEGP(totalEarned)}</p>
                            </div>
                            <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
                                <DollarSign className="w-6 h-6" />
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 flex items-center justify-between">
                            <div>
                                <p className="text-sm font-medium text-gray-500">الدورات المنشورة</p>
                                <p className="text-3xl font-extrabold text-gray-900 mt-1">{publishedCourses.length}</p>
                            </div>
                            <div className="p-3 bg-purple-50 rounded-xl text-purple-600">
                                <BookOpen className="w-6 h-6" />
                            </div>
                        </div>
                    </div>
                </section>

                {/* Main Section */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Published Courses */}
                    <section className="lg:col-span-2 space-y-4">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                                <BookOpen className="w-5 h-5 text-purple-600" />
                                <span>دوراتي المنشورة</span>
                            </h2>
                            <Link href="/trainer/courses" className="text-sm font-semibold text-purple-600 hover:underline">
                                إدارة الكل
                            </Link>
                        </div>

                        <div className="space-y-4">
                            {publishedCourses.length === 0 ? (
                                <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center shadow-sm">
                                    <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                                    <p className="text-gray-900 font-bold text-lg mb-1">لم تقم بنشر أي دورات حتى الآن.</p>
                                    <p className="text-gray-500 text-sm mb-4">ابدأ رحلتك الآن وشارك معرفتك مع الطلاب.</p>
                                    <Link
                                        href="/trainer/courses"
                                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-purple-600 text-white font-medium hover:bg-purple-700 transition-colors"
                                    >
                                        <PlusCircle className="w-4 h-4" />
                                        <span>إنشاء دورتك الأولى</span>
                                    </Link>
                                </div>
                            ) : (
                                publishedCourses.slice(0, 5).map((course: any) => (
                                    <div key={course._id} className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 hover:border-purple-200 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div>
                                            <span className="text-xs font-semibold uppercase tracking-wider text-green-700 bg-green-50 px-2.5 py-1 rounded-md border border-green-200">
                                                نشط
                                            </span>
                                            <h3 className="text-lg font-bold text-gray-900 mt-2 line-clamp-1">
                                                {course.title}
                                            </h3>
                                            <p className="text-sm text-gray-500 mt-1">
                                                {course.enrollmentCount || 0} طالب مسجل 
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-4 shrink-0">
                                            <div className="text-left">
                                                <p className="text-sm text-gray-500">السعر</p>
                                                <p className="text-lg font-bold text-gray-900">
                                                    {course.isFree ? 'مجاني' : formatEGP((course.price || 0) / 100)}
                                                </p>
                                            </div>
                                            <Link
                                                href={`/trainer/courses/${course._id}/manage`}
                                                className="p-2 rounded-xl border border-gray-200 hover:bg-purple-50 hover:border-purple-300 text-purple-600 transition-colors mr-2"
                                            >
                                                <ArrowRight className="w-5 h-5 rotate-180 sm:rotate-0" />
                                            </Link>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </section>

                    {/* Revenue Sidebar Section */}
                    <section className="space-y-4">
                        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                            <DollarSign className="w-5 h-5 text-purple-600" />
                            <span>الأرباح والمحفظة</span>
                        </h2>

                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 space-y-6">
                            <div>
                                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                    الرصيد المتاح للسحب
                                </p>
                                <p className="text-3xl font-extrabold text-emerald-600 mt-1">
                                    {formatEGP(availableBalance)}
                                </p>
                            </div>

                            <hr className="border-gray-100" />

                            <div className="space-y-3">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-600">إجمالي الأرباح مدى الحياة</span>
                                    <span className="font-bold text-gray-900">{formatEGP(totalEarned)}</span>
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-600">الرصيد المعلق</span>
                                    <span className="font-bold text-amber-600">{formatEGP(finance?.wallet?.pendingBalance || 0)}</span>
                                </div>
                            </div>

                            <Link
                                href="/trainer/finance"
                                className="w-full block text-center py-3 rounded-xl bg-purple-600 hover:bg-purple-700 font-bold text-white transition-colors shadow-md shadow-purple-600/20"
                            >
                                عرض السجل المالي
                            </Link>
                        </div>
                    </section>
                </div>
            </div>
        </main>
    );
}
