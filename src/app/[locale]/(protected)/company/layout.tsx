import { requirePageRole } from '@/lib/viewer';
import { COMPANY_ROLES } from '@/lib/roles';

export default async function CompanyLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(COMPANY_ROLES, locale);
    return <>{children}</>;
}
