import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** Course approvals: content admins and full admins (paid courses: full admins, checked by the API). */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission('courses.review', locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
