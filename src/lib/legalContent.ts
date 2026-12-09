/**
 * Legal page copy (terms, privacy, refund) in Arabic and English.
 *
 * Written to match how the platform works today: manual InstaPay / Vodafone Cash
 * transfer approved by an admin, trainers paid by revenue share, no online card
 * payment. Anything that is a business decision is deliberately NOT stated here
 * (refund window, retention periods, governing law): the text points users to
 * the contact email instead. Edit this file when those decisions are made.
 */
import { CONTACT_EMAIL } from '@/lib/constants';

export type LegalSlug = 'terms' | 'privacy' | 'refund';

interface LegalSection {
    heading: string;
    paragraphs?: string[];
    items?: string[];
}

export interface LegalDoc {
    title: string;
    intro: string;
    sections: LegalSection[];
}

type LegalContent = Record<'en' | 'ar', Record<LegalSlug, LegalDoc>>;

export const LEGAL_UPDATED = '2026-12-09';

export const legalContent: LegalContent = {
    en: {
        terms: {
            title: 'Terms of Use',
            intro:
                'These terms govern your use of InnoAccess, an accessible job board and learning platform in Egypt. By creating an account or using the site you agree to them.',
            sections: [
                {
                    heading: 'Accounts and roles',
                    paragraphs: [
                        'You choose a role when you sign up: learner, trainer, volunteer or company. Trainer and company accounts are reviewed and approved by InnoAccess before they can publish courses or jobs.',
                        'Keep your sign-in details private. You are responsible for activity on your account. Give accurate information and keep it up to date.',
                    ],
                },
                {
                    heading: 'Courses and payment',
                    paragraphs: [
                        'Course prices are shown in Egyptian pounds (EGP). Online card payment is not available at the moment. You pay by manual transfer through InstaPay or Vodafone Cash to the number shown at checkout, then upload a screenshot of the transfer.',
                        'Your payment is reviewed by an InnoAccess administrator. Until it is approved the course stays locked and your order shows as under review. When it is approved the course unlocks and you receive a notification and an email. If it is not approved you will see the reason and can submit a new transfer.',
                    ],
                },
                {
                    heading: 'Trainers and revenue share',
                    paragraphs: [
                        'Trainers publish courses on InnoAccess under an agreement with the platform. Trainers earn a share of course revenue as set in their agreement. Courses are reviewed by InnoAccess before they go live.',
                        'Trainers confirm that they own or have the right to use the content they upload and that videos include a transcript so that blind and low-vision learners can use them.',
                    ],
                },
                {
                    heading: 'Acceptable use',
                    items: [
                        'Do not share your account or the course videos with people who have not enrolled.',
                        'Do not upload unlawful, misleading or infringing content.',
                        'Do not try to disrupt the site or access data that is not yours.',
                    ],
                },
                {
                    heading: 'Jobs',
                    paragraphs: [
                        'InnoAccess lets companies post jobs and candidates apply. We do not guarantee any job offer, and companies are responsible for the accuracy of their listings and for their hiring decisions.',
                    ],
                },
                {
                    heading: 'Accessibility',
                    paragraphs: [
                        `We work to keep InnoAccess usable with a keyboard and screen readers. If you hit a barrier, tell us at ${CONTACT_EMAIL} and we will work to fix it.`,
                    ],
                },
                {
                    heading: 'Changes and contact',
                    paragraphs: [
                        `We may update these terms; the date at the top shows the latest version. Questions: ${CONTACT_EMAIL}.`,
                    ],
                },
            ],
        },
        privacy: {
            title: 'Privacy Policy',
            intro:
                'This policy explains what personal data InnoAccess collects, why, and who can see it.',
            sections: [
                {
                    heading: 'What we collect',
                    items: [
                        'Account data: your name, email address and chosen role, handled through our sign-in provider (Clerk).',
                        'Profile and CV data you choose to add, including resumes and uploaded CV files.',
                        'Job applications you send to companies.',
                        'Course activity: enrolments and learning progress.',
                        'Payment evidence: the transfer screenshot and the optional phone number you provide when paying by manual transfer.',
                        'Messages you send through the contact form.',
                    ],
                },
                {
                    heading: 'Why we use it',
                    items: [
                        'To run your account and show you the right pages for your role.',
                        'To let companies see the applications and CVs you send them.',
                        'To check payments and unlock the courses you paid for.',
                        'To send you emails and notifications about your account, applications and payments.',
                        'To pay trainers and volunteers their share and keep our financial records.',
                    ],
                },
                {
                    heading: 'Who can see it',
                    paragraphs: [
                        'InnoAccess administrators can see account, order and payment-review data. A company can see your application and CV only when you apply to its job. A trainer sees the learners enrolled in their courses.',
                        'We use service providers to run the site: hosting (Vercel), database, file storage, video hosting, email delivery and sign-in. They process data on our behalf. We do not sell your personal data.',
                    ],
                },
                {
                    heading: 'Cookies',
                    paragraphs: [
                        'We use cookies that are needed for sign-in and language, and a referral cookie when you arrive through an affiliate or partner link, so a sale can be credited correctly.',
                    ],
                },
                {
                    heading: 'Your choices',
                    paragraphs: [
                        `You can update your profile in your account. To ask for a copy of your data, a correction or deletion, write to ${CONTACT_EMAIL}.`,
                    ],
                },
                {
                    heading: 'Contact',
                    paragraphs: [`Privacy questions: ${CONTACT_EMAIL}.`],
                },
            ],
        },
        refund: {
            title: 'Refund Policy',
            intro:
                'How payments and refunds work on InnoAccess today.',
            sections: [
                {
                    heading: 'How you pay',
                    paragraphs: [
                        'Payment is by manual transfer (InstaPay or Vodafone Cash). You are only charged the course price shown at checkout in Egyptian pounds.',
                    ],
                },
                {
                    heading: 'If your payment is not approved',
                    paragraphs: [
                        'If we cannot match your transfer, the order is marked as not approved with a reason, and you can submit a new transfer. A course is never unlocked before a payment is approved.',
                    ],
                },
                {
                    heading: 'Refund requests',
                    paragraphs: [
                        `To ask for a refund, email ${CONTACT_EMAIL} from the address on your account with the course name and the date of your transfer. Each request is reviewed individually, and we will reply with the decision. Approved refunds are sent back to the number you paid from.`,
                    ],
                },
                {
                    heading: 'Trainer earnings',
                    paragraphs: [
                        'If a refund is approved, the trainer share and any affiliate commission for that sale are adjusted accordingly.',
                    ],
                },
            ],
        },
    },
    ar: {
        terms: {
            title: 'شروط الاستخدام',
            intro:
                'تنظّم هذه الشروط استخدامك لمنصة إنو أكسس، منصة الوظائف والتعلّم الميسّرة في مصر. بإنشاء حساب أو باستخدام الموقع فأنت توافق عليها.',
            sections: [
                {
                    heading: 'الحسابات والأدوار',
                    paragraphs: [
                        'تختار دورك عند التسجيل: متعلّم أو مدرّب أو متطوّع أو شركة. تتم مراجعة حسابات المدرّبين والشركات واعتمادها من إنو أكسس قبل أن تتمكن من نشر الدورات أو الوظائف.',
                        'حافظ على سرّية بيانات الدخول. أنت مسؤول عمّا يحدث في حسابك. قدّم معلومات صحيحة وحدّثها عند الحاجة.',
                    ],
                },
                {
                    heading: 'الدورات والدفع',
                    paragraphs: [
                        'تُعرض أسعار الدورات بالجنيه المصري. الدفع بالبطاقة عبر الإنترنت غير متاح حاليًا. يتم الدفع بتحويل يدوي عبر إنستاباي أو فودافون كاش إلى الرقم الظاهر في صفحة الدفع، ثم ترفع صورة لإيصال التحويل.',
                        'يراجع أحد مسؤولي إنو أكسس عملية الدفع. حتى تتم الموافقة تبقى الدورة مغلقة ويظهر طلبك قيد المراجعة. عند الموافقة تُفتح الدورة ويصلك إشعار وبريد إلكتروني. وإن لم تتم الموافقة ستظهر لك الأسباب ويمكنك إرسال تحويل جديد.',
                    ],
                },
                {
                    heading: 'المدرّبون وتقاسم الإيرادات',
                    paragraphs: [
                        'ينشر المدرّبون دوراتهم على إنو أكسس بموجب اتفاق مع المنصة، ويحصلون على نسبة من إيرادات الدورة كما ينص اتفاقهم. تُراجع الدورات من إنو أكسس قبل نشرها.',
                        'يؤكد المدرّب أنه يملك المحتوى الذي يرفعه أو لديه حق استخدامه، وأن الفيديوهات مرفقة بنص مكتوب حتى يتمكن المكفوفون وضعاف البصر من الاستفادة منها.',
                    ],
                },
                {
                    heading: 'الاستخدام المقبول',
                    items: [
                        'لا تشارك حسابك أو فيديوهات الدورات مع أشخاص لم يسجّلوا فيها.',
                        'لا ترفع محتوى مخالفًا للقانون أو مضللًا أو ينتهك حقوق الغير.',
                        'لا تحاول تعطيل الموقع أو الوصول إلى بيانات ليست لك.',
                    ],
                },
                {
                    heading: 'الوظائف',
                    paragraphs: [
                        'تتيح إنو أكسس للشركات نشر الوظائف وللمرشحين التقدّم لها. لا نضمن الحصول على أي عرض عمل، وتتحمل الشركات مسؤولية دقة إعلاناتها وقرارات التوظيف.',
                    ],
                },
                {
                    heading: 'إمكانية الوصول',
                    paragraphs: [
                        `نعمل على أن يبقى الموقع قابلًا للاستخدام بلوحة المفاتيح وقارئات الشاشة. إذا واجهت عائقًا فراسلنا على ${CONTACT_EMAIL} وسنعمل على إصلاحه.`,
                    ],
                },
                {
                    heading: 'التغييرات والتواصل',
                    paragraphs: [
                        `قد نحدّث هذه الشروط، ويُظهر التاريخ في أعلى الصفحة آخر نسخة. للاستفسار: ${CONTACT_EMAIL}.`,
                    ],
                },
            ],
        },
        privacy: {
            title: 'سياسة الخصوصية',
            intro:
                'توضح هذه السياسة البيانات الشخصية التي تجمعها إنو أكسس، ولماذا، ومن يمكنه الاطلاع عليها.',
            sections: [
                {
                    heading: 'ما الذي نجمعه',
                    items: [
                        'بيانات الحساب: الاسم والبريد الإلكتروني والدور الذي اخترته، وتتم معالجتها عبر مزوّد تسجيل الدخول (Clerk).',
                        'بيانات الملف الشخصي والسيرة الذاتية التي تضيفها، بما فيها ملفات السيرة المرفوعة.',
                        'طلبات التقديم على الوظائف التي ترسلها للشركات.',
                        'نشاط الدورات: التسجيل والتقدّم في التعلّم.',
                        'إثبات الدفع: صورة إيصال التحويل ورقم الهاتف الاختياري عند الدفع بالتحويل اليدوي.',
                        'الرسائل التي ترسلها عبر نموذج التواصل.',
                    ],
                },
                {
                    heading: 'لماذا نستخدمها',
                    items: [
                        'لتشغيل حسابك وعرض الصفحات المناسبة لدورك.',
                        'لتمكين الشركات من رؤية الطلبات والسير الذاتية التي ترسلها لها.',
                        'للتحقق من المدفوعات وفتح الدورات التي دفعت ثمنها.',
                        'لإرسال رسائل وإشعارات عن حسابك وطلباتك ومدفوعاتك.',
                        'لسداد حصص المدرّبين والمتطوّعين والاحتفاظ بسجلاتنا المالية.',
                    ],
                },
                {
                    heading: 'من يمكنه الاطلاع عليها',
                    paragraphs: [
                        'يمكن لمسؤولي إنو أكسس الاطلاع على بيانات الحساب والطلبات ومراجعة المدفوعات. تطّلع الشركة على طلبك وسيرتك الذاتية فقط عندما تتقدّم لوظيفتها. ويرى المدرّب المتعلّمين المسجّلين في دوراته.',
                        'نستعين بمزوّدي خدمات لتشغيل الموقع: الاستضافة (Vercel) وقاعدة البيانات وتخزين الملفات واستضافة الفيديو وإرسال البريد وتسجيل الدخول، ويعالجون البيانات نيابةً عنا. نحن لا نبيع بياناتك الشخصية.',
                    ],
                },
                {
                    heading: 'ملفات تعريف الارتباط',
                    paragraphs: [
                        'نستخدم ملفات لازمة لتسجيل الدخول واللغة، وملفًا للإحالة عند وصولك عبر رابط تسويقي أو رابط شريك، حتى تُنسب عملية البيع بشكل صحيح.',
                    ],
                },
                {
                    heading: 'خياراتك',
                    paragraphs: [
                        `يمكنك تحديث ملفك الشخصي من حسابك. لطلب نسخة من بياناتك أو تصحيحها أو حذفها راسلنا على ${CONTACT_EMAIL}.`,
                    ],
                },
                {
                    heading: 'التواصل',
                    paragraphs: [`استفسارات الخصوصية: ${CONTACT_EMAIL}.`],
                },
            ],
        },
        refund: {
            title: 'سياسة الاسترداد',
            intro: 'كيف تعمل المدفوعات والاسترداد في إنو أكسس حاليًا.',
            sections: [
                {
                    heading: 'كيف تدفع',
                    paragraphs: [
                        'الدفع بالتحويل اليدوي (إنستاباي أو فودافون كاش). تدفع فقط سعر الدورة الظاهر في صفحة الدفع بالجنيه المصري.',
                    ],
                },
                {
                    heading: 'إذا لم تتم الموافقة على دفعتك',
                    paragraphs: [
                        'إذا لم نتمكن من مطابقة تحويلك يُعلَّم الطلب بأنه غير مقبول مع ذكر السبب، ويمكنك إرسال تحويل جديد. لا تُفتح أي دورة قبل الموافقة على الدفع.',
                    ],
                },
                {
                    heading: 'طلبات الاسترداد',
                    paragraphs: [
                        `لطلب استرداد راسلنا على ${CONTACT_EMAIL} من البريد المسجّل في حسابك مع اسم الدورة وتاريخ التحويل. تُراجع كل حالة على حدة وسنرد عليك بالقرار. يُعاد المبلغ المقبول إلى الرقم الذي دفعت منه.`,
                    ],
                },
                {
                    heading: 'أرباح المدرّب',
                    paragraphs: [
                        'عند الموافقة على استرداد، تُعدَّل حصة المدرّب وأي عمولة تسويقية عن تلك العملية بما يناسب.',
                    ],
                },
            ],
        },
    },
};
