'use client';

import { useState, useRef, useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useLocale } from 'next-intl';
import { submitTrainerApplication, getUserTrainerProfile } from '@/app/actions/trainerApplication';
import {
    Award,
    Upload,
    Loader2,
    CheckCircle2,
    FileText,
    Linkedin,
    Globe,
    BookOpen,
    Clock,
    XCircle,
    Video,
    AlertTriangle,
} from 'lucide-react';

export default function TrainerApplyPage() {
    const locale = useLocale();
    const isAr = locale === 'ar';
    const router = useRouter();

    // Form state
    const [bio, setBio] = useState('');
    const [specialization, setSpecialization] = useState('');
    const [linkedInUrl, setLinkedInUrl] = useState('');
    const [websiteUrl, setWebsiteUrl] = useState('');
    const [cvFile, setCvFile] = useState<File | null>(null);
    const [cvUrl, setCvUrl] = useState('');
    const [courseTitle, setCourseTitle] = useState('');
    const [sampleVideoUrl, setSampleVideoUrl] = useState('');
    // Existing application, if any: shows the reviewer's request when more info is needed.
    const [existingStatus, setExistingStatus] = useState<string | null>(null);
    const [infoRequest, setInfoRequest] = useState('');

    useEffect(() => {
        getUserTrainerProfile().then((res) => {
            const profile = res.success ? res.data?.profile : null;
            if (!profile) return;
            setExistingStatus(profile.status);
            if (profile.status === 'needs_info') {
                setInfoRequest(profile.infoRequest || '');
                setBio(profile.bio || '');
                setSpecialization(profile.specialization || '');
                setLinkedInUrl(profile.linkedInUrl || '');
                setWebsiteUrl(profile.websiteUrl || '');
                setCourseTitle(profile.courseTitle || '');
                setSampleVideoUrl(profile.sampleVideoUrl || '');
                if (profile.cvUrl) setCvUrl(profile.cvUrl);
            }
        });
    }, []);

    // UI state
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');
    const [uploadError, setUploadError] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleCvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.type !== 'application/pdf') {
            setUploadError(isAr ? 'يرجى رفع ملف PDF فقط.' : 'Please upload a PDF file only.');
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setUploadError(isAr ? 'حجم الملف يتجاوز 5MB.' : 'File size exceeds 5MB.');
            return;
        }

        setCvFile(file);
        setUploadError('');
        setUploading(true);

        try {
            const response = await fetch(
                `/api/blob/public-upload-cv?filename=${encodeURIComponent(file.name)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/pdf' },
                    body: file,
                }
            );

            const data = await response.json();
            if (!response.ok || !data.url) {
                throw new Error(data.error || 'Upload failed');
            }

            setCvUrl(data.url);
        } catch (err: any) {
            setUploadError(
                isAr
                    ? 'فشل رفع السيرة الذاتية. حاول مرة أخرى.'
                    : 'CV upload failed. Please try again.'
            );
            setCvFile(null);
            setCvUrl('');
        } finally {
            setUploading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!cvUrl) {
            setError(isAr ? 'يرجى رفع سيرتك الذاتية (PDF).' : 'Please upload your CV (PDF).');
            return;
        }
        if (courseTitle.trim().length < 3) {
            setError(isAr ? 'اكتب اسم الكورس اللي عايز تقدّمه.' : 'Please enter the title of the course you want to teach.');
            return;
        }
        if (!/^https:\/\/\S+$/i.test(sampleVideoUrl.trim())) {
            setError(isAr ? 'حط لينك https لفيديو تجريبي.' : 'Please add an https link to a sample video.');
            return;
        }
        if (bio.trim().length < 50) {
            setError(
                isAr
                    ? 'النبذة التعريفية يجب أن تكون 50 حرفاً على الأقل.'
                    : 'Bio must be at least 50 characters.'
            );
            return;
        }

        setSubmitting(true);

        const result = await submitTrainerApplication({
            bio: bio.trim(),
            specialization: specialization.trim(),
            linkedInUrl: linkedInUrl.trim() || undefined,
            websiteUrl: websiteUrl.trim() || undefined,
            cvUrl,
            courseTitle: courseTitle.trim(),
            sampleVideoUrl: sampleVideoUrl.trim(),
        });

        if (result.success) {
            setSubmitted(true);
        } else {
            setError(
                result.error?.message ||
                    (isAr ? 'حدث خطأ. حاول مرة أخرى.' : 'Something went wrong. Please try again.')
            );
            setSubmitting(false);
        }
    };

    // ─── Success / Pending State ─────────────────────────────────────────────
    if (submitted || existingStatus === 'new' || existingStatus === 'in_review') {
        return (
            <main
                className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-purple-50 flex items-center justify-center px-4"
                dir={isAr ? 'rtl' : 'ltr'}
            >
                <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-purple-100 p-10 text-center">
                    <div className="w-20 h-20 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-6">
                        <Clock className="w-10 h-10 text-purple-600" />
                    </div>
                    <h1 className="text-2xl font-extrabold text-gray-900 mb-3">
                        {isAr ? 'تم إرسال طلبك بنجاح! 🎉' : 'Application Submitted! 🎉'}
                    </h1>
                    <p className="text-gray-600 leading-relaxed mb-6">
                        {isAr
                            ? 'طلبك قيد المراجعة من قِبل فريق InnoAccess. سنتواصل معك عبر البريد الإلكتروني خلال 24-48 ساعة.'
                            : 'Your application is under review by the InnoAccess team. We will contact you via email within 24-48 hours.'}
                    </p>
                    <div className="flex items-center justify-center gap-2 text-sm text-purple-700 bg-purple-50 px-4 py-3 rounded-xl border border-purple-200">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                            {isAr
                                ? 'ستتلقى إشعاراً بمجرد مراجعة طلبك'
                                : 'You will be notified once your application is reviewed'}
                        </span>
                    </div>
                </div>
            </main>
        );
    }

    // ─── Application Form ────────────────────────────────────────────────────
    return (
        <main
            className="min-h-screen bg-gradient-to-br from-gray-50 via-purple-50/20 to-gray-100 py-12 px-4"
            dir={isAr ? 'rtl' : 'ltr'}
        >
            <div className="max-w-2xl mx-auto">
                {/* Header */}
                <div className="text-center mb-10">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-purple-600 shadow-lg shadow-purple-600/30 mb-4">
                        <Award className="w-8 h-8 text-white" />
                    </div>
                    <h1 className="text-3xl font-extrabold text-gray-900">
                        {isAr ? 'طلب الانضمام كمدرب' : 'Trainer Application'}
                    </h1>
                    <p className="mt-2 text-gray-500 max-w-md mx-auto">
                        {isAr
                            ? 'أكمل بياناتك أدناه وسيراجع فريقنا طلبك خلال 24-48 ساعة.'
                            : 'Fill in your details below. Our team will review your application within 24-48 hours.'}
                    </p>
                </div>

                <form
                    onSubmit={handleSubmit}
                    className="bg-white rounded-3xl shadow-xl border border-gray-200/80 p-8 space-y-6"
                >
                    {/* The reviewer asked for more information: the one thing to do now. */}
                    {existingStatus === 'needs_info' && (
                        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-sm">
                            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                            <div>
                                <p className="font-semibold mb-1">
                                    {isAr ? 'المطلوب منك: كمّل البيانات دي وابعت الطلب تاني' : 'Next step: add this information and send your application again'}
                                </p>
                                <p className="whitespace-pre-line">{infoRequest}</p>
                            </div>
                        </div>
                    )}

                    {/* Global Error */}
                    {error && (
                        <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
                            <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Specialization */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <BookOpen className="inline w-4 h-4 mr-1 text-purple-500" />
                            {isAr ? 'التخصص *' : 'Specialization *'}
                        </label>
                        <input
                            type="text"
                            required
                            value={specialization}
                            onChange={(e) => setSpecialization(e.target.value)}
                            placeholder={
                                isAr
                                    ? 'مثال: تطوير الويب، تصميم الجرافيك، البرمجة...'
                                    : 'e.g. Web Development, Graphic Design, Programming...'
                            }
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 transition-all"
                        />
                    </div>

                    {/* Course title */}
                    <div>
                        <label htmlFor="courseTitle" className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <BookOpen className="inline w-4 h-4 mr-1 text-purple-500" />
                            {isAr ? 'اسم الكورس اللي عايز تقدّمه *' : 'Title of the course you want to teach *'}
                        </label>
                        <input
                            id="courseTitle"
                            type="text"
                            required
                            maxLength={200}
                            value={courseTitle}
                            onChange={(e) => setCourseTitle(e.target.value)}
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 transition-all"
                        />
                    </div>

                    {/* Sample video */}
                    <div>
                        <label htmlFor="sampleVideoUrl" className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <Video className="inline w-4 h-4 mr-1 text-purple-500" />
                            {isAr ? 'لينك فيديو تجريبي *' : 'Sample video link *'}
                        </label>
                        <input
                            id="sampleVideoUrl"
                            type="url"
                            required
                            value={sampleVideoUrl}
                            onChange={(e) => setSampleVideoUrl(e.target.value)}
                            placeholder="https://"
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 transition-all"
                        />
                        <p className="mt-1 text-xs text-gray-500">
                            {isAr ? 'فيديو قصير بتشرح فيه أي حاجة (YouTube أو Google Drive أو غيره).' : 'A short clip of you teaching (YouTube, Google Drive or similar).'}
                        </p>
                    </div>

                    {/* Bio */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                            {isAr ? 'نبذة تعريفية * (50 حرف على الأقل)' : 'Bio * (min 50 characters)'}
                        </label>
                        <textarea
                            required
                            rows={5}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            placeholder={
                                isAr
                                    ? 'اكتب نبذة عن خبراتك وكفاءاتك التدريبية...'
                                    : 'Write about your experience, skills, and teaching background...'
                            }
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 resize-none transition-all"
                        />
                        <p className="mt-1 text-xs text-gray-400 text-right">
                            {bio.length} / 2000
                        </p>
                    </div>

                    {/* LinkedIn */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <Linkedin className="inline w-4 h-4 mr-1 text-blue-600" />
                            {isAr ? 'رابط LinkedIn (اختياري)' : 'LinkedIn URL (optional)'}
                        </label>
                        <input
                            type="url"
                            value={linkedInUrl}
                            onChange={(e) => setLinkedInUrl(e.target.value)}
                            placeholder="https://linkedin.com/in/yourprofile"
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 transition-all"
                        />
                    </div>

                    {/* Website */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <Globe className="inline w-4 h-4 mr-1 text-gray-500" />
                            {isAr ? 'الموقع الشخصي (اختياري)' : 'Personal Website (optional)'}
                        </label>
                        <input
                            type="url"
                            value={websiteUrl}
                            onChange={(e) => setWebsiteUrl(e.target.value)}
                            placeholder="https://yourwebsite.com"
                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-gray-900 placeholder:text-gray-400 transition-all"
                        />
                    </div>

                    {/* CV Upload */}
                    <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                            <FileText className="inline w-4 h-4 mr-1 text-purple-500" />
                            {isAr ? 'السيرة الذاتية * (PDF، أقصى 5MB)' : 'CV / Resume * (PDF, max 5MB)'}
                        </label>

                        <div
                            onClick={() => !uploading && fileInputRef.current?.click()}
                            className={`relative border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                                cvFile
                                    ? 'border-purple-400 bg-purple-50/60'
                                    : 'border-gray-200 hover:border-purple-300 hover:bg-purple-50/30'
                            } ${uploading ? 'opacity-70 cursor-wait' : ''}`}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="application/pdf"
                                onChange={handleCvChange}
                                className="hidden"
                            />

                            {uploading ? (
                                <div className="flex flex-col items-center gap-2">
                                    <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
                                    <p className="text-sm text-gray-500">
                                        {isAr ? 'جاري الرفع...' : 'Uploading...'}
                                    </p>
                                </div>
                            ) : cvFile && cvUrl ? (
                                <div className="flex flex-col items-center gap-2">
                                    <CheckCircle2 className="w-8 h-8 text-purple-600" />
                                    <p className="text-sm font-semibold text-purple-700">
                                        {cvFile.name}
                                    </p>
                                    <p className="text-xs text-gray-400">
                                        {isAr ? 'تم الرفع بنجاح ✓' : 'Uploaded successfully ✓'}
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center gap-2">
                                    <Upload className="w-8 h-8 text-gray-400" />
                                    <p className="text-sm font-medium text-gray-700">
                                        {isAr
                                            ? 'اضغط لرفع سيرتك الذاتية'
                                            : 'Click to upload your CV'}
                                    </p>
                                    <p className="text-xs text-gray-400">PDF • Max 5MB</p>
                                </div>
                            )}
                        </div>

                        {uploadError && (
                            <p className="mt-2 text-xs text-red-600 flex items-center gap-1">
                                <XCircle className="w-3.5 h-3.5" />
                                {uploadError}
                            </p>
                        )}
                    </div>

                    {/* Submit Button */}
                    <button
                        type="submit"
                        disabled={submitting || uploading || !cvUrl}
                        className="w-full py-4 rounded-xl font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 text-base"
                    >
                        {submitting ? (
                            <>
                                <Loader2 className="w-5 h-5 animate-spin" />
                                {isAr ? 'جاري إرسال الطلب...' : 'Submitting...'}
                            </>
                        ) : (
                            <>
                                <Award className="w-5 h-5" />
                                {isAr ? 'تقديم الطلب' : 'Submit Application'}
                            </>
                        )}
                    </button>

                    <p className="text-center text-xs text-gray-400">
                        {isAr
                            ? 'بتقديم الطلب، توافق على شروط الاستخدام وسياسة الخصوصية الخاصة بـ InnoAccess.'
                            : 'By submitting, you agree to InnoAccess Terms of Service and Privacy Policy.'}
                    </p>
                </form>
            </div>
        </main>
    );
}
