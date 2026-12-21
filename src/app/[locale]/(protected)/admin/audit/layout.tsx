import { checkPagePermission } from '@/lib/viewer';
import { hasAnyPermission } from '@/lib/permissions';
import { NoPermission } from '@/components/admin/NoPermission';

/** Approval trail: any admin who may read lesson or application history. The API scopes rows. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { viewer } = await checkPagePermission('admin.access', locale);
    const allowed = hasAnyPermission(viewer.permissions, ['audit.read_lessons', 'audit.read_applications']);
    return allowed ? <>{children}</> : <NoPermission />;
}
