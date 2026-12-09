import { requirePageRole } from '@/lib/viewer';
import { TRAINER_OR_COMPANY_ROLES } from '@/lib/roles';

export default async function TrainerCoursesLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(TRAINER_OR_COMPANY_ROLES, locale);
    return <>{children}</>;
}
