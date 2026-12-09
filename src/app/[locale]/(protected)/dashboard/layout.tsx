import { requirePageRole } from '@/lib/viewer';
import { STUDENT_ROLES } from '@/lib/roles';

export default async function DashboardLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(STUDENT_ROLES, locale);
    return <>{children}</>;
}
