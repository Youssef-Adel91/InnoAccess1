import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions';

/** Every admin-area role gets in here; each section's own layout checks its permission. */
export default async function AdminLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { viewer, allowed } = await checkPagePermission('admin.access', locale);
    if (!allowed) return <NoPermission />;
    return <AdminPermissionsProvider permissions={viewer.permissions}>{children}</AdminPermissionsProvider>;
}
