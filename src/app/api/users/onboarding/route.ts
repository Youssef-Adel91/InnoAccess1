import { legacyRouteGone } from '@/lib/legacyRoute';

// LEGACY (NextAuth onboarding) - quarantined, see lib/legacyRoute.ts. Onboarding is the setUserRole action.
export async function PUT() {
    return legacyRouteGone(true);
}
