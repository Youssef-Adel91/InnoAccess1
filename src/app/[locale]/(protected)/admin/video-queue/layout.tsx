import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** YouTube video queue: content admins and full admins. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission('lessons.youtube_upload', locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
