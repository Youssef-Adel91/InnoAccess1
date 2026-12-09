import { requirePageRole } from '@/lib/viewer';
import { VOLUNTEER_ROLES } from '@/lib/roles';

export default async function VolunteerLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(VOLUNTEER_ROLES, locale);
    return <>{children}</>;
}
