import { requirePageRole } from '@/lib/viewer';
import TrainerDashboardClient from './TrainerDashboardClient';

export default async function TrainerPage({
    params,
}: {
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(['trainer', 'admin'], locale);
    return <TrainerDashboardClient />;
}
