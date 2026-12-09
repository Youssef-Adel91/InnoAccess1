import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { LegalPage } from '@/components/legal/LegalPage';
import { legalContent } from '@/lib/legalContent';

export async function generateMetadata(): Promise<Metadata> {
    const locale = (await getLocale()) === 'ar' ? 'ar' : 'en';
    return { title: `${legalContent[locale].refund.title} | InnoAccess` };
}

export default function Page() {
    return <LegalPage slug="refund" />;
}
