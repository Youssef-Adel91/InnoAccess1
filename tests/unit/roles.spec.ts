import { test, expect } from '@playwright/test';
import { normalizeRole, authorize, ROLES, type Role } from '../../src/lib/roles';

const ALLOWED_SETS: Role[][] = [['admin'], ['company', 'admin'], ['trainer', 'admin'], ['student', 'admin'], ['student'], ['volunteer', 'admin']];

test.describe('normalizeRole (single normalization point)', () => {
    test('canonical roles pass through', () => {
        for (const r of ROLES) expect(normalizeRole(r)).toBe(r);
    });
    test('legacy alias user maps to student', () => {
        expect(normalizeRole('user')).toBe('student');
    });
    test('case and whitespace are normalized', () => {
        expect(normalizeRole('ADMIN')).toBe('admin');
        expect(normalizeRole('  Trainer ')).toBe('trainer');
        expect(normalizeRole('User')).toBe('student');
    });
    test('missing or junk metadata is null', () => {
        for (const v of [undefined, null, '', '   ', 'superadmin', 'admin ;', 42, {}, ['admin']]) {
            expect(normalizeRole(v)).toBeNull();
        }
    });
});

test.describe('authorize', () => {
    test('anonymous is always 401, whatever the allowed set', () => {
        for (const set of ALLOWED_SETS) {
            expect(authorize(false, null, set)).toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
        }
    });
    test('every role against every allowed set', () => {
        for (const set of ALLOWED_SETS) {
            for (const role of ROLES) {
                const res = authorize(true, role, set);
                if (set.includes(role)) expect(res, `${role} in ${set}`).toBeNull();
                else expect(res, `${role} not in ${set}`).toMatchObject({ status: 403, code: 'FORBIDDEN' });
            }
        }
    });
    test('signed in with no/unknown role is 403, never allowed', () => {
        for (const set of ALLOWED_SETS) {
            expect(authorize(true, null, set)).toMatchObject({ status: 403 });
            expect(authorize(true, normalizeRole('Admn'), set)).toMatchObject({ status: 403 });
        }
    });
    test('legacy user and wrong case reach the same decision as student/admin', () => {
        expect(authorize(true, normalizeRole('user'), ['student'])).toBeNull();
        expect(authorize(true, normalizeRole('ADMIN'), ['admin'])).toBeNull();
        expect(authorize(true, normalizeRole('user'), ['admin'])).toMatchObject({ status: 403 });
    });
});
