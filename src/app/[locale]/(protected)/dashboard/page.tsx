import { requirePageRole } from '@/lib/viewer';
import { STUDENT_ROLES } from '@/lib/roles';
import StudentDashboardClient from './StudentDashboardClient';

// The server picks the dashboard and passes the role it enforced on; the client never guesses.
export default async function DashboardPage({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const viewer = await requirePageRole(STUDENT_ROLES, locale);
    return <StudentDashboardClient role={viewer.role!} />;
}
