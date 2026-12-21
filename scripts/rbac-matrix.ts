/**
 * RBAC matrix: one command, every role x locale x surface, expected vs actual.
 *
 *   BASE_URL=https://www.innoaccess.tech \
 *   RBAC_SESSION_ADMIN=... RBAC_SESSION_STUDENT=... RBAC_SESSION_TRAINER=... RBAC_SESSION_COMPANY=... \
 *   RBAC_SESSION_CONTENT_ADMIN=... RBAC_SESSION_TRAINER_ADMIN=... RBAC_SESSION_SUPPORT_ADMIN=... \
 *   npm run test:matrix
 *
 * Each RBAC_SESSION_* is EITHER a Cookie header value (contains "=", e.g. "__session=eyJ...; __client_uat=...")
 * OR a bare Clerk session JWT (sent as `Authorization: Bearer`). Session JWTs are short-lived (~60s):
 * mint them right before running. A role with no session is reported PENDING, never silently passed.
 *
 * Safety: allowed roles only hit read-only GETs. Mutating endpoints are exercised ONLY with roles that must be
 * refused (expect 403) and anonymously (expect 401), with an empty body, so nothing is created or changed.
 * The narrower admin roles are checked on the admin area only (pages and /api/admin). An admin page they
 * may not use answers 200 with the "no access" notice, not a redirect, so that is what the matrix expects.
 * Exit code is 1 if any row fails.
 */
import fs from 'node:fs';

const BASE = (process.env.BASE_URL ?? 'https://www.innoaccess.tech').replace(/\/$/, '');
const ROLES = ['anon', 'student', 'trainer', 'company', 'admin', 'content_admin', 'trainer_admin', 'support_admin'] as const;
type R = (typeof ROLES)[number];
const LOCALES = ['en', 'ar'];
const ID = '000000000000000000000000'; // valid ObjectId that matches nothing
const LEAK = /"(paymentType|commissionRate|trainerEmail|startDate|contractAmount|iban)"\s*:/;
const LABEL: Record<string, Record<string, string>> = {
    en: { student: 'Student', trainer: 'Trainer', company: 'Company', admin: 'Admin' },
    ar: { student: 'طالب', trainer: 'مدرّب', company: 'شركة', admin: 'مشرف' },
};

const ALL: R[] = ['student', 'trainer', 'company', 'admin'];
const A: R[] = ['admin'];
const CO: R[] = ['company', 'admin'];
const TR: R[] = ['trainer', 'admin'];
const TC: R[] = ['trainer', 'company', 'admin'];
const ST: R[] = ['student', 'admin'];
// Admin area by permission (lib/permissions.ts).
const NARROW: R[] = ['content_admin', 'trainer_admin', 'support_admin'];
const ANY_ADMIN: R[] = ['admin', ...NARROW];
const CONTENT: R[] = ['admin', 'content_admin'];
const TRAINER_APPS: R[] = ['admin', 'trainer_admin'];
const SUPPORT: R[] = ['admin', 'support_admin'];
const COURSES_READ: R[] = ['admin', 'content_admin', 'support_admin'];
const TRAINERS_READ: R[] = ['admin', 'trainer_admin', 'support_admin'];
const AUDIT: R[] = ['admin', 'content_admin', 'trainer_admin'];
const isNarrow = (r: R) => NARROW.includes(r);
const NO_ACCESS = "You don&#x27;t have access to this page";

type Page = { path: string; allowed: R[] | 'public' };
const PAGES: Page[] = [
    { path: '/', allowed: 'public' }, { path: '/courses', allowed: 'public' }, { path: '/jobs', allowed: 'public' },
    { path: '/auth/login', allowed: 'public' }, { path: '/auth/register', allowed: 'public' },
    { path: '/admin', allowed: ANY_ADMIN },
    ...['/orders', '/payouts', '/finance', '/broadcast'].map((p) => ({ path: `/admin${p}`, allowed: A })),
    { path: '/admin/courses', allowed: COURSES_READ }, { path: '/admin/trainers', allowed: TRAINERS_READ },
    { path: '/admin/approvals', allowed: CONTENT }, { path: '/admin/course-approvals', allowed: CONTENT },
    { path: '/admin/video-queue', allowed: CONTENT }, { path: '/admin/trainers/requests', allowed: TRAINER_APPS },
    { path: '/admin/audit', allowed: AUDIT }, { path: '/admin/support', allowed: SUPPORT },
    ...['', '/jobs', '/jobs/new', '/courses'].map((p) => ({ path: `/company${p}`, allowed: CO })),
    { path: '/trainer', allowed: TR },
    ...['/courses', '/courses/new', '/finance'].map((p) => ({ path: `/trainer${p}`, allowed: TC })),
    ...['/dashboard', '/student/courses', '/student/applications', '/resume'].map((p) => ({ path: p, allowed: ST })),
    { path: '/join-trainer', allowed: ['student'] },
    { path: '/profile', allowed: ALL }, { path: '/notifications', allowed: ALL },
];

type Api = { method: string; path: string; allowed: R[]; mutating?: boolean };
const g = (path: string, allowed: R[]): Api => ({ method: 'GET', path, allowed });
const m = (method: string, path: string, allowed: R[]): Api => ({ method, path, allowed, mutating: true });
const APIS: Api[] = [
    ...['analytics', 'volunteers', 'companies/pending', 'orders', 'payouts',
        'finance/summary', 'finance/wallets', 'finance/ledger', 'orders/commission-debug'].map((p) => g(`/api/admin/${p}`, A)),
    g('/api/admin/stats', ANY_ADMIN), g('/api/admin/pending-courses-count', ANY_ADMIN),
    g('/api/admin/users', SUPPORT), g('/api/admin/trainers', TRAINERS_READ), g('/api/admin/trainer-requests', TRAINER_APPS),
    g('/api/admin/pending-videos', CONTENT), g('/api/admin/video-queue', CONTENT), g('/api/admin/courses/intelligence', COURSES_READ),
    g('/api/admin/audit', AUDIT), g('/api/admin/support/rejected-orders', SUPPORT), g('/api/admin/support/lookup?email=nobody@example.com', SUPPORT),
    m('GET', '/api/admin/orders/repair-commission', A), m('GET', '/api/admin/orders/revert-status', A),
    m('POST', `/api/admin/orders/${ID}/approve`, A), m('POST', `/api/admin/courses/${ID}/approve`, CONTENT), m('POST', `/api/admin/courses/${ID}/reject`, CONTENT),
    m('POST', `/api/admin/companies/${ID}/approve`, A), m('POST', '/api/admin/users/create-admin', A), m('PATCH', '/api/admin/users', A),
    m('POST', '/api/admin/broadcast', A), m('POST', '/api/admin/finance/expenses', A), m('PATCH', `/api/admin/payouts/${ID}`, A),
    m('POST', `/api/admin/finance/settle/${ID}`, A), m('POST', '/api/admin/sync-course-status', A), m('POST', '/api/admin/migrate-users', A),
    g('/api/company/jobs', CO), g(`/api/company/jobs/${ID}`, CO), g(`/api/company/jobs/${ID}/applicants`, CO),
    m('POST', '/api/company/jobs', CO), m('POST', '/api/jobs', CO), m('PATCH', `/api/jobs/${ID}`, CO), m('DELETE', `/api/jobs/${ID}`, CO),
    g(`/api/jobs/${ID}/applicants`, CO), m('POST', `/api/jobs/${ID}/apply`, ['student']), m('POST', `/api/jobs/applications/${ID}/approve`, CO),
    m('PATCH', `/api/company/applications/${ID}/status`, CO),
    g('/api/trainer/finance', TC), m('POST', '/api/trainer/payout', TR), m('POST', '/api/courses', TC), m('DELETE', `/api/courses/${ID}`, TC),
    m('POST', '/api/trainer/videos/upload', TC), m('POST', '/api/blob/upload', TC),
    ...['dashboard', 'enrollments', 'applications', 'upcoming-sessions'].map((p) => g(`/api/user/${p}`, ST)),
    g('/api/student/applications', ST), g('/api/resumes', ST),
    g('/api/user/profile', ALL), g('/api/notifications', ALL),
    ...['dashboard', 'affiliate-code', 'commissions', 'leaderboard'].map((p) => g(`/api/volunteer/${p}`, ['admin'])), // volunteer not in the 4 test roles
    m('POST', '/api/volunteer/payout', ['admin']),
    g('/api/jobs', 'public' as never), g('/api/courses', 'public' as never), g('/api/categories', 'public' as never),
];

function headers(role: R): Record<string, string> | null {
    if (role === 'anon') return {};
    const v = process.env[`RBAC_SESSION_${role.toUpperCase()}`];
    if (!v) return null;
    return v.includes('=') ? { Cookie: v } : { Authorization: `Bearer ${v}` };
}

type Row = { role: R; locale: string; surface: string; method: string; expected: string; actual: string; leak: string; result: 'PASS' | 'FAIL' | 'PENDING' | 'SKIP' };
const rows: Row[] = [];

async function hit(url: string, method: string, h: Record<string, string>) {
    const res = await fetch(url, { method, headers: { ...h, Accept: url.includes('/api/') ? 'application/json' : 'text/html', 'Sec-Fetch-Dest': url.includes('/api/') ? 'empty' : 'document' }, redirect: 'manual', ...(method !== 'GET' ? { body: '{}' } : {}) });
    const body = await res.text().catch(() => '');
    // A Clerk *development* instance answers cookie-less document requests with a handshake redirect; that is not an app decision.
    const handshake = res.status === 307 && (res.headers.get('location') ?? '').includes('/v1/client/handshake');
    return { status: res.status, body, handshake };
}

async function main() {
    for (const role of ROLES) {
        const h = headers(role);
        // PAGES
        for (const locale of LOCALES) {
            for (const p of PAGES) {
                if (isNarrow(role) && !p.path.startsWith('/admin')) continue;
                const surface = `/${locale}${p.path === '/' ? '' : p.path}`;
                const allowed = p.allowed === 'public' || (role !== 'anon' && p.allowed.includes(role));
                // A signed-in user is bounced off /auth/* to their role home by the middleware.
                const bounced = role !== 'anon' && p.path.startsWith('/auth/');
                // A narrower admin on an admin page outside its permissions gets the notice, with 200.
                const notice = isNarrow(role) && !allowed && p.path.startsWith('/admin');
                const expected = bounced ? '30x' : allowed ? '200' : notice ? '200 no-access notice' : '30x|404';
                if (!h) { rows.push({ role, locale, surface, method: 'GET', expected, actual: '-', leak: '-', result: 'PENDING' }); continue; }
                const { status, body, handshake } = await hit(`${BASE}${surface}`, 'GET', h);
                if (handshake && role === 'anon') { rows.push({ role, locale, surface, method: 'GET', expected, actual: '307 dev-handshake', leak: '-', result: allowed ? 'PENDING' : 'PASS' }); continue; }
                const ok = notice
                    ? status === 200 && body.includes(NO_ACCESS)
                    : allowed && !bounced
                      ? status === 200 && !body.includes(NO_ACCESS)
                      : [301, 302, 303, 307, 308, 404].includes(status);
                let note = '';
                if (ok && allowed && p.path === '/dashboard' && role !== 'anon' && LABEL[locale][role]) note = body.includes(LABEL[locale][role]) ? '' : ' label-mismatch';
                if (ok && allowed && p.path === '/') note += body.includes(`href="/${locale}/auth/register"`) && !body.includes('href="/auth/register"') ? '' : ' cta-link-not-localized';
                rows.push({ role, locale, surface, method: 'GET', expected, actual: status + note, leak: '-', result: ok && !note ? 'PASS' : 'FAIL' });
            }
        }
        // APIS
        for (const a of APIS) {
            if (isNarrow(role) && !a.path.startsWith('/api/admin/')) continue;
            const pub = (a.allowed as unknown) === 'public';
            const allowed = pub || (role !== 'anon' && a.allowed.includes(role));
            const expected = pub ? '200' : role === 'anon' ? '401' : allowed ? (a.mutating ? 'skipped' : '2xx/404') : '403';
            const surface = a.path;
            if (!h) { rows.push({ role, locale: '-', surface, method: a.method, expected, actual: '-', leak: '-', result: 'PENDING' }); continue; }
            if (allowed && a.mutating && !pub) { rows.push({ role, locale: '-', surface, method: a.method, expected, actual: '-', leak: '-', result: 'SKIP' }); continue; }
            const { status, body } = await hit(`${BASE}${a.path}`, a.method, h);
            let ok: boolean;
            if (pub) ok = status === 200;
            else if (role === 'anon') ok = status === 401;
            else if (allowed) ok = status !== 401 && status !== 403 && status < 500;
            else ok = status === 403;
            const leak = !ANY_ADMIN.includes(role) && status < 300 && LEAK.test(body) ? 'LEAK' : 'no';
            rows.push({ role, locale: '-', surface, method: a.method, expected, actual: String(status), leak, result: ok && leak === 'no' ? 'PASS' : 'FAIL' });
        }
    }
    const out = ['| role | locale | surface | method | expected | actual | protected field | result |', '|---|---|---|---|---|---|---|---|',
        ...rows.map((r) => `| ${r.role} | ${r.locale} | ${r.surface} | ${r.method} | ${r.expected} | ${r.actual} | ${r.leak} | ${r.result} |`)];
    console.log(out.join('\n'));
    const c = (k: string) => rows.filter((r) => r.result === k).length;
    console.log(`\nPASS ${c('PASS')}  FAIL ${c('FAIL')}  PENDING ${c('PENDING')}  SKIP(mutating, allowed role) ${c('SKIP')}`);
    if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(rows, null, 2));
    process.exit(c('FAIL') > 0 ? 1 : 0);
}
main();
