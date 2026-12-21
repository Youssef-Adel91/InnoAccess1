import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** Course data: content, support and full admins. A trainer admin gets the no-access notice, including on a course edit page. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission('courses.read', locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
