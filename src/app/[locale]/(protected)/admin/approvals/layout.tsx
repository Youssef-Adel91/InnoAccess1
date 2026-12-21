import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** Lesson review: content admins and full admins. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission('lessons.review', locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
