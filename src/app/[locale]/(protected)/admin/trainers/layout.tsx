import { checkPagePermission } from '@/lib/viewer';
import { NoPermission } from '@/components/admin/NoPermission';

/** Trainer roster. */
export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const { allowed } = await checkPagePermission('trainers.read', locale);
    return allowed ? <>{children}</> : <NoPermission />;
}
