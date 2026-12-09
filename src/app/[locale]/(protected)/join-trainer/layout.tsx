import { requirePageRole } from '@/lib/viewer';
import { JOB_APPLICANT_ROLES } from '@/lib/roles';

export default async function JoinTrainerLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(JOB_APPLICANT_ROLES, locale);
    return <>{children}</>;
}
