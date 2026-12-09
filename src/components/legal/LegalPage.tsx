import { getLocale } from 'next-intl/server';
import { legalContent, LEGAL_UPDATED, type LegalSlug } from '@/lib/legalContent';

/** Shared layout for /terms, /privacy and /refund. Headings are a real h1 > h2 outline. */
export async function LegalPage({ slug }: { slug: LegalSlug }) {
    const locale = (await getLocale()) === 'ar' ? 'ar' : 'en';
    const doc = legalContent[locale][slug];
    const updated = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'long' }).format(
        new Date(LEGAL_UPDATED)
    );

    return (
        <main id="main-content" tabIndex={-1} className="min-h-screen bg-gray-50 py-16">
            <article className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
                <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 md:p-12">
                    <h1 className="text-4xl font-bold text-gray-900 mb-2">{doc.title}</h1>
                    <p className="text-sm text-gray-700 mb-6">
                        {locale === 'ar' ? 'آخر تحديث: ' : 'Last updated: '}
                        <time dateTime={LEGAL_UPDATED}>{updated}</time>
                    </p>
                    <p className="text-lg text-gray-800 mb-8">{doc.intro}</p>
                    {doc.sections.map((s) => (
                        <section key={s.heading} className="mb-8">
                            <h2 className="text-2xl font-bold text-gray-900 mb-3">{s.heading}</h2>
                            {s.paragraphs?.map((p) => (
                                <p key={p} className="text-gray-800 leading-relaxed mb-3">
                                    {p}
                                </p>
                            ))}
                            {s.items && (
                                <ul className="list-disc ps-6 space-y-2 text-gray-800">
                                    {s.items.map((i) => (
                                        <li key={i}>{i}</li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    ))}
                </div>
            </article>
        </main>
    );
}
