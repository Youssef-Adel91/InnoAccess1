import { requirePageRole } from '@/lib/viewer';
import { ROLES } from '@/lib/roles';

/**
 * Base gate for every route in the (protected) group: signed in (else login),
 * has a role (else onboarding). Nested layouts narrow it to the roles allowed
 * for their subtree. Role is read server-side from the same viewer helper the
 * API uses, so no page renders before this has run.
 */
export default async function ProtectedLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    await requirePageRole(ROLES, locale);
    return <>{children}</>;
}
