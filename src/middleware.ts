import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { normalizeRole, roleHomePath } from './lib/roles';
import { isAdminRole } from './lib/permissions';

const intlMiddleware = createMiddleware(routing);

const isPublicRoute = createRouteMatcher([
    '/',
    '/:locale',
    '/:locale/auth/(.*)',
    '/:locale/courses',
    '/:locale/courses/(.*)',
    '/:locale/jobs',
    '/:locale/jobs/(.*)',
    '/:locale/about',
    '/:locale/features',
    '/:locale/contact',
    '/:locale/privacy',
    '/:locale/terms',
    '/:locale/refund',
    '/api/webhooks/(.*)',
    '/api/public/(.*)',
    '/api/notifications/(.*)',
    '/api/auth/(.*)',
    '/api/courses',
    '/api/courses/(.*)',
    '/api/jobs',
    '/api/jobs/(.*)',
    '/api/categories',
    '/api/categories/(.*)',
    '/api/contact',
]);

const isOnboardingRoute = createRouteMatcher(['/:locale/onboarding']);
const isTrainerApplyRoute = createRouteMatcher(['/:locale/trainer/apply', '/:locale/trainer/pending']);
const isAuthRoute = createRouteMatcher([
    '/:locale/auth/login(.*)',
    '/:locale/auth/register(.*)',
]);

function extractLocale(pathname: string): string {
    const segments = pathname.split('/');
    const maybeLocale = segments[1];
    if (routing.locales.includes(maybeLocale as any)) {
        return maybeLocale;
    }
    return routing.defaultLocale;
}

export default clerkMiddleware(async (auth, req: NextRequest) => {
    const { userId, sessionClaims } = await auth();
    const path = req.nextUrl.pathname;
    const locale = extractLocale(path);

    // Check for affiliate referral query param ?ref=...
    const refParam = req.nextUrl.searchParams.get('ref');
    const validRef = refParam && refParam.trim().length >= 3 ? refParam.trim().toUpperCase() : undefined;

    const attachRefCookie = (res: NextResponse) => {
        if (validRef) {
            res.cookies.set('innoaccess_ref', validRef, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                maxAge: 30 * 24 * 60 * 60, // 30 days
                path: '/',
            });
        }
        return res;
    };

    // 1. STRICTLY IGNORE API/TRPC routes from being processed by next-intl localization
    //    We return early so intlMiddleware is never called for API routes.
    if (path.startsWith('/api') || path.startsWith('/trpc')) {
        // First gate only: handlers authorize for themselves (lib/viewer requireRole).
        if (!isPublicRoute(req) && !userId) {
            return NextResponse.json(
                { success: false, error: { message: 'Authentication required', code: 'UNAUTHORIZED' } },
                { status: 401 }
            );
        }
        return NextResponse.next();
    }

    // FAST PATH ONLY. The role claim exists only when the Clerk session-token template
    // adds `metadata`, and it can lag a role change by a token lifetime. When it is
    // absent (null) middleware makes no role decision at all; the server layouts and
    // route handlers (lib/viewer) read publicMetadata.role and are the real gate.
    const userRole = normalizeRole((sessionClaims?.metadata as { role?: string } | undefined)?.role);

    // 2. A signed-in user with no role is sent to onboarding by the (protected) layout, which
    //    reads the real role server-side. Middleware cannot tell "no role" from "no claim".

    // 2b. pending_trainer can only access /trainer/apply and /trainer/pending
    if (
        userId &&
        userRole === 'pending_trainer' &&
        !isTrainerApplyRoute(req) &&
        !isOnboardingRoute(req) &&
        !isAuthRoute(req) &&
        !path.startsWith('/api')
    ) {
        const applyUrl = new URL(`/${locale}/trainer/apply`, req.url);
        return attachRefCookie(NextResponse.redirect(applyUrl));
    }

    // 3. If logged in WITH a role and trying to visit /onboarding OR an auth route,
    //    redirect them directly to their specific role dashboard
    if (userId && userRole && (isOnboardingRoute(req) || isAuthRoute(req))) {
        return attachRefCookie(NextResponse.redirect(new URL(roleHomePath(userRole, locale), req.url)));
    }

    // 4. Protect non-public routes (require authentication)
    if (!isPublicRoute(req)) {
        await auth.protect();
    }

    // 4b. First-gate role check for role-scoped page prefixes (authoritative checks also run in layouts/routes)
    if (userId && userRole) {
        const homeForRole = roleHomePath(userRole, locale);

        // Any admin-area role passes this first gate; each admin page checks its own permission.
        if (path.startsWith(`/${locale}/admin`) && !isAdminRole(userRole)) {
            return attachRefCookie(NextResponse.redirect(new URL(homeForRole, req.url)));
        }
        if (
            path.startsWith(`/${locale}/trainer`) &&
            !isTrainerApplyRoute(req) &&
            userRole !== 'trainer' &&
            userRole !== 'company' && // company manages its courses via /trainer/courses/[id]/manage; layouts are the real gate
            userRole !== 'admin'
        ) {
            return attachRefCookie(NextResponse.redirect(new URL(homeForRole, req.url)));
        }
        if (path.startsWith(`/${locale}/company`) && userRole !== 'company' && userRole !== 'admin') {
            return attachRefCookie(NextResponse.redirect(new URL(homeForRole, req.url)));
        }
        if (path.startsWith(`/${locale}/volunteer`) && userRole !== 'volunteer' && userRole !== 'admin') {
            return attachRefCookie(NextResponse.redirect(new URL(homeForRole, req.url)));
        }
        if (path.startsWith(`/${locale}/student`) && userRole !== 'student' && userRole !== 'admin') {
            return attachRefCookie(NextResponse.redirect(new URL(homeForRole, req.url)));
        }
    }

    // 5. Run next-intl middleware for localization on page routes only
    const res = intlMiddleware(req);
    return attachRefCookie(res);
});

export const config = {
    matcher: [
        // Match all page routes and API routes so clerkMiddleware runs,
        // while excluding static files and Next internals
        '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
        '/(api|trpc)(.*)',
    ],
};
