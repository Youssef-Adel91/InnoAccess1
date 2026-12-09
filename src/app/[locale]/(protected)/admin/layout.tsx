import { requirePageRole } from '@/lib/viewer';
import { ADMIN_ONLY } from '@/lib/roles';

export default async function AdminLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(ADMIN_ONLY, locale);
    return <>{children}</>;
}
