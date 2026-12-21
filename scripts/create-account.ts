/**
 * Create a dedicated account (email + password, no Google) with one of the narrower admin
 * roles, without opening the Clerk dashboard.
 *
 *   npm run account:create -- --email ops@example.com --role content_admin [--name "Mona Ali"]
 *
 * - The password is asked for on the terminal, hidden, twice. It is never read from an
 *   argument or an env var, so it doesn't end up in shell history or CI logs.
 * - Only content_admin, trainer_admin and support_admin are accepted. `admin` is refused:
 *   full admins are made in the Clerk dashboard by someone who is already one.
 * - An email that already has an account is refused; this script never changes an account.
 * - Role and permissions go to Clerk publicMetadata, the same shape lib/roleWriter writes.
 *   The MongoDB mirror row is created by the app on the account's first sign-in.
 *
 * Needs CLERK_SECRET_KEY in .env.local (or the environment). Talks to the Clerk Backend
 * REST API directly, so it adds no dependency.
 */
import { config } from 'dotenv';
config({ path: '.env.local' });

import { NARROW_ADMIN_ROLES, isNarrowAdminRole, permissionsForRole } from '../src/lib/permissions';

const CLERK_API = 'https://api.clerk.com/v1';

function parseArgs(argv: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) continue;
        const [key, inline] = a.slice(2).split('=', 2);
        out[key] = inline ?? argv[++i] ?? '';
    }
    return out;
}

function fail(message: string): never {
    console.error(`✖ ${message}`);
    process.exit(1);
}

/** Read a line from the terminal without echoing it. */
function askHidden(prompt: string): Promise<string> {
    const stdin = process.stdin;
    if (!stdin.isTTY) fail('Run this in an interactive terminal: the password is typed, not piped.');
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    return new Promise((resolve) => {
        let value = '';
        const onData = (chunk: string) => {
            for (const ch of chunk) {
                if (ch === '\r' || ch === '\n') {
                    stdin.setRawMode(false);
                    stdin.pause();
                    stdin.off('data', onData);
                    process.stdout.write('\n');
                    resolve(value);
                    return;
                }
                if (ch === '\u0003') {
                    stdin.setRawMode(false);
                    process.stdout.write('\n');
                    process.exit(130);
                }
                if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
                else value += ch;
            }
        };
        stdin.on('data', onData);
    });
}

async function clerk(path: string, init: RequestInit = {}) {
    const key = process.env.CLERK_SECRET_KEY;
    if (!key) fail('CLERK_SECRET_KEY is not set (.env.local or the environment).');
    const res = await fetch(`${CLERK_API}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const email = (args.email ?? '').trim().toLowerCase();
    const role = (args.role ?? '').trim();
    const name = (args.name ?? '').trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Give a valid --email.');
    if (role === 'admin') fail('This script never creates a full admin. Use the Clerk dashboard for that.');
    if (!isNarrowAdminRole(role)) fail(`--role must be one of: ${NARROW_ADMIN_ROLES.join(', ')}.`);

    const existing = await clerk(`/users?email_address=${encodeURIComponent(email)}`);
    if (!existing.ok) fail(`Could not check for an existing account (Clerk answered ${existing.status}).`);
    if (Array.isArray(existing.body) && existing.body.length > 0) {
        fail('An account with this email already exists. This script does not change existing accounts.');
    }

    const password = await askHidden('Password (hidden): ');
    if (password.length < 8) fail('Use at least 8 characters.');
    const again = await askHidden('Repeat password: ');
    if (again !== password) fail('The two passwords do not match.');

    const [firstName, ...rest] = name ? name.split(/\s+/) : [];
    const created = await clerk('/users', {
        method: 'POST',
        body: JSON.stringify({
            email_address: [email],
            password,
            first_name: firstName || undefined,
            last_name: rest.join(' ') || undefined,
            public_metadata: { role, permissions: permissionsForRole(role) },
        }),
    });
    if (!created.ok) {
        const msg = created.body?.errors?.[0]?.long_message ?? created.body?.errors?.[0]?.message ?? `HTTP ${created.status}`;
        fail(`Clerk refused the account: ${msg}`);
    }

    console.log(`✔ Created ${email} as ${role} (Clerk user ${created.body.id}).`);
    console.log('  Permissions:', permissionsForRole(role).join(', '));
    console.log('  They sign in with this email and password; Google sign-in is not linked.');
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
