import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static guard so inline role checks cannot come back. Every API handler must
 * either call a shared guard (requireRole family) or declare itself with an
 * `// access: <kind>` comment. Nothing may rely on middleware for authorization.
 */
const API = path.resolve(__dirname, '../../src/app/api');
const SRC = path.resolve(__dirname, '../../src');

const ROLE_GUARD = /\b(requireRole|requireRoleWithMongoUser|getViewerWithRole|assertRole|requirePermission)\(/;
const SIGNED_IN_GUARD = /\brequireViewer\(/;
const LEGACY = /\blegacyRouteGone\(/;
const MARKER = /\/\/\s*access:\s*(public|webhook|cron|self)\b/;
// Prefixes where every handler must be role-gated.
const GATED = ['admin', 'trainer', 'company', 'volunteer', 'student', 'resumes', 'user', 'blob/upload'];
// Signed-in-only self-service routes inside gated prefixes / on public prefixes.
const SIGNED_IN_ONLY = new Set(['user/profile', 'notifications', 'notifications/[id]/read']);
const FORBIDDEN_IN_ROUTES = [/\bcurrentUser\(/, /\bpublicMetadata\b/, /\bsessionClaims\b/, /getServerSession/, /isSuperAdmin/];

function walk(dir: string, out: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
    }
    return out;
}

const routes = walk(API).filter((f) => f.endsWith('route.ts'));

test('found the API surface', () => {
    expect(routes.length).toBeGreaterThan(50);
});

for (const file of routes) {
    const rel = path.relative(API, file).replace(/\\/g, '/').replace(/\/route\.ts$/, '');
    const src = fs.readFileSync(file, 'utf8');

    test(`api/${rel}: every handler declares its access`, () => {
        // Pure re-export of a handler that is checked in its own file.
        if (/^export \{[^}]*\} from '@\/app\/api\//m.test(src) && !/export (async )?function/.test(src)) return;
        // NextAuth alias export (legacy session endpoint, no app data).
        if (rel === 'auth/[...nextauth]') return;

        const re = /export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\b/g;
        const handlers: { name: string; body: string; head: string }[] = [];
        let m: RegExpExecArray | null;
        const starts: { name: string; at: number }[] = [];
        while ((m = re.exec(src))) starts.push({ name: m[1], at: m.index });
        starts.forEach((s, i) => {
            const end = i + 1 < starts.length ? starts[i + 1].at : src.length;
            handlers.push({ name: s.name, body: src.slice(s.at, end), head: src.slice(Math.max(0, s.at - 200), s.at) });
        });
        expect(handlers.length, 'no exported handlers found').toBeGreaterThan(0);

        const gated = GATED.some((g) => rel === g || rel.startsWith(g + '/')) && !SIGNED_IN_ONLY.has(rel);
        const fileHasGuard = ROLE_GUARD.test(src);

        for (const h of handlers) {
            const delegates = h.body.length < 220 && (fileHasGuard || SIGNED_IN_GUARD.test(src)); // thin wrapper over a guarded helper
            const hasRole = ROLE_GUARD.test(h.body) || delegates;
            const hasSignedIn = SIGNED_IN_GUARD.test(h.body);
            const hasMarker = MARKER.test(h.head) || MARKER.test(h.body);
            const legacy = LEGACY.test(h.body);
            const label = `${h.name} /api/${rel}`;
            if (gated) expect(hasRole || legacy, `${label} is under a gated prefix and must call requireRole`).toBe(true);
            else expect(hasRole || hasSignedIn || hasMarker || legacy, `${label} must call a guard or carry "// access: ..."`).toBe(true);
        }
    });

    test(`api/${rel}: no hand-rolled auth`, () => {
        for (const bad of FORBIDDEN_IN_ROUTES) {
            // One-off admin migration legitimately seeds Clerk role metadata for the users it creates.
            if (rel === 'admin/migrate-users' && /publicMetadata/.test(bad.source)) continue;
            expect(bad.test(src), `${rel} matches ${bad} (use lib/authz instead)`).toBe(false);
        }
    });
}

test('server actions: no role reads outside lib/authz and the role writer', () => {
    const actions = walk(path.join(SRC, 'app/actions'));
    for (const f of actions) {
        const s = fs.readFileSync(f, 'utf8');
        const rel = path.relative(SRC, f).replace(/\\/g, '/');
        expect(/isSuperAdmin|youssef\.adel/.test(s), `${rel} has an email bypass`).toBe(false);
        if (!rel.endsWith('userRole.ts')) expect(/publicMetadata/.test(s), `${rel} reads publicMetadata directly`).toBe(false);
        expect(/role.*\.toLowerCase\(\)/.test(s), `${rel} lowercases a role itself`).toBe(false);
    }
});

test('only the role writer writes Clerk role metadata', () => {
    for (const f of walk(SRC)) {
        const rel = path.relative(SRC, f).replace(/\\/g, '/');
        const s = fs.readFileSync(f, 'utf8');
        if (rel === 'lib/roleWriter.ts' || rel.startsWith('app/api/admin/migrate-users')) continue;
        expect(/updateUserMetadata\(/.test(s), `${rel} writes Clerk metadata; use lib/roleWriter`).toBe(false);
    }
});
