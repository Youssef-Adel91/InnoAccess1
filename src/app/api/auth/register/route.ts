import { legacyRouteGone } from '@/lib/legacyRoute';

// LEGACY (NextAuth credentials sign-up) - quarantined, see lib/legacyRoute.ts. Sign-up is Clerk.
export async function POST() {
    return legacyRouteGone(false);
}
