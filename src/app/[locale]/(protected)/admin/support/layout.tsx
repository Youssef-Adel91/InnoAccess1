import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** Support views (read-only): support admins and full admins. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission(['users.read', 'enrollments.read', 'orders.read'], locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
