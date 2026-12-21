import { test, expect } from '@playwright/test';
import { ROLES } from '../../src/lib/roles';
import {
    PERMISSIONS,
    ROLE_PERMISSIONS,
    NARROW_ADMIN_ROLES,
    effectivePermissions,
    hasPermission,
    hasAnyPermission,
    isAdminRole,
    isNarrowAdminRole,
    permissionsForRole,
} from '../../src/lib/permissions';
import {
    LESSON_STATUSES,
    SUBMISSION_PATHS,
    canTransitionLesson,
    readLessonStatus,
    isLessonPublished,
    readSubmissionPath,
    trainerNextAction,
    adminNextAction,
    storedLessonValues,
} from '../../src/lib/lessonStatus';
import {
    APPLICATION_STATUSES,
    findApplicationTransition,
    decidableFrom,
    readApplicationStatus,
    canReapply,
} from '../../src/lib/applicationStatus';
import { parseYoutubeVideoId, parseDriveFileId, youtubeWatchUrl, driveFileUrl } from '../../src/lib/videoLinks';

test.describe('permission matrix', () => {
    test('admin keeps every permission, so no existing admin loses access', () => {
        expect([...effectivePermissions('admin', [])].sort()).toEqual([...PERMISSIONS].sort());
        expect(effectivePermissions('admin', undefined)).toHaveLength(PERMISSIONS.length);
    });

    test('non-admin roles get no admin permission', () => {
        for (const role of ['student', 'trainer', 'pending_trainer', 'volunteer', 'company'] as const) {
            expect(effectivePermissions(role, PERMISSIONS)).toEqual([]);
            expect(isAdminRole(role)).toBe(false);
        }
        expect(effectivePermissions(null, PERMISSIONS)).toEqual([]);
    });

    test('a stored array can only narrow a role, never widen it', () => {
        const widened = effectivePermissions('support_admin', [...PERMISSIONS, 'made.up']);
        expect(widened.sort()).toEqual([...ROLE_PERMISSIONS.support_admin].sort());
        expect(effectivePermissions('content_admin', ['lessons.review'])).toEqual(['lessons.review']);
        expect(effectivePermissions('content_admin', 'lessons.review')).toEqual([...ROLE_PERMISSIONS.content_admin]);
    });

    test('narrow roles get what the plan says and nothing on payments', () => {
        const c = permissionsForRole('content_admin');
        const t = permissionsForRole('trainer_admin');
        const s = permissionsForRole('support_admin');
        expect(c).toEqual(expect.arrayContaining(['courses.review', 'lessons.review', 'lessons.youtube_upload']));
        expect(t).toEqual(expect.arrayContaining(['trainer_apps.read', 'trainer_apps.decide']));
        expect(s).toEqual(expect.arrayContaining(['users.read', 'enrollments.read', 'orders.read']));
        for (const narrow of [c, t, s]) {
            expect(narrow).not.toContain('platform.manage');
            expect(narrow).not.toContain('courses.review_paid');
        }
        expect(t).not.toContain('courses.read'); // a trainer_admin can't open a course page
        expect(s.some((p) => /decide|review|upload|manage/.test(p))).toBe(false); // support is read-only
    });

    test('every role in roles.ts has a row in the matrix', () => {
        for (const r of ROLES) expect(ROLE_PERMISSIONS[r], r).toBeDefined();
    });

    test('hasPermission needs all, hasAnyPermission needs one', () => {
        const p = permissionsForRole('content_admin');
        expect(hasPermission(p, 'lessons.review')).toBe(true);
        expect(hasPermission(p, ['lessons.review', 'users.read'])).toBe(false);
        expect(hasAnyPermission(p, ['lessons.review', 'users.read'])).toBe(true);
        expect(hasAnyPermission(p, ['users.read', 'platform.manage'])).toBe(false);
    });

    test('the account script can only create narrow roles', () => {
        expect(isNarrowAdminRole('admin')).toBe(false);
        expect(isNarrowAdminRole('student')).toBe(false);
        for (const r of NARROW_ADMIN_ROLES) expect(isNarrowAdminRole(r)).toBe(true);
    });
});

test.describe('lesson pipeline', () => {
    test('only published lessons are visible, old approved ones included', () => {
        for (const s of LESSON_STATUSES) expect(isLessonPublished({ status: s })).toBe(s === 'published');
        expect(isLessonPublished({ status: 'approved' })).toBe(true);
        for (const s of ['pending', 'rejected', undefined, 'garbage']) expect(isLessonPublished({ status: s })).toBe(false);
    });

    test('old values read as the new states; unknown reads as hidden', () => {
        expect(readLessonStatus('pending')).toBe('submitted');
        expect(readLessonStatus('approved')).toBe('published');
        expect(readLessonStatus('rejected')).toBe('needs_edit');
        expect(readLessonStatus('nonsense')).toBe('submitted');
        expect(readSubmissionPath(undefined)).toBe('platform');
        expect(storedLessonValues('published')).toEqual(expect.arrayContaining(['published', 'approved']));
    });

    test('a trainer can never publish on the platform path or skip the admin', () => {
        expect(canTransitionLesson('platform', 'submitted', 'published', 'trainer')).toBe(false);
        expect(canTransitionLesson('platform', 'in_review', 'published', 'trainer')).toBe(false);
        expect(canTransitionLesson('youtube', 'submitted', 'published', 'trainer')).toBe(false);
        expect(canTransitionLesson('youtube', 'in_review', 'awaiting_trainer_link', 'admin')).toBe(false);
    });

    test('path B runs submit, review, upload, link, publish', () => {
        expect(canTransitionLesson('youtube', null, 'submitted', 'trainer')).toBe(true);
        expect(canTransitionLesson('youtube', 'submitted', 'in_review', 'admin')).toBe(true);
        expect(canTransitionLesson('youtube', 'in_review', 'uploaded', 'admin')).toBe(true);
        expect(canTransitionLesson('youtube', 'uploaded', 'awaiting_trainer_link', 'system')).toBe(true);
        expect(canTransitionLesson('youtube', 'awaiting_trainer_link', 'published', 'trainer')).toBe(true);
    });

    test('a new Drive link after needs_edit goes back to review', () => {
        expect(canTransitionLesson('youtube', 'needs_edit', 'submitted', 'trainer')).toBe(true);
        expect(canTransitionLesson('youtube', 'needs_edit', 'published', 'trainer')).toBe(false);
    });

    test('a changed video after publication hides the lesson again', () => {
        for (const p of SUBMISSION_PATHS) expect(canTransitionLesson(p, 'published', 'submitted', 'trainer')).toBe(true);
    });

    test('every state has exactly one next action for each side', () => {
        for (const p of SUBMISSION_PATHS) {
            for (const s of LESSON_STATUSES) {
                expect(typeof trainerNextAction(p, s), `${p}/${s}`).toBe('string');
                expect(typeof adminNextAction(p, s), `${p}/${s}`).toBe('string');
            }
        }
    });
});

test.describe('trainer applications', () => {
    test('accepting twice is not a move', () => {
        expect(findApplicationTransition('accepted', 'accepted', 'admin')).toBeNull();
        expect(decidableFrom('accepted')).not.toContain('accepted');
        expect(decidableFrom('accepted')).not.toContain('rejected');
    });

    test('reject and needs_info require a reason', () => {
        expect(findApplicationTransition('in_review', 'rejected', 'admin')?.requiresReason).toBe(true);
        expect(findApplicationTransition('in_review', 'needs_info', 'admin')?.requiresReason).toBe(true);
    });

    test('old values read as the new states', () => {
        expect(readApplicationStatus('pending')).toBe('new');
        expect(readApplicationStatus('approved')).toBe('accepted');
        for (const s of APPLICATION_STATUSES) expect(readApplicationStatus(s)).toBe(s);
    });

    test('reapply waits 24 hours after a rejection', () => {
        const now = new Date('2026-12-21T12:00:00Z');
        expect(canReapply(new Date('2026-12-21T00:00:00Z'), now)).toBe(false);
        expect(canReapply(new Date('2026-12-20T11:00:00Z'), now)).toBe(true);
        expect(canReapply(null, now)).toBe(true);
    });
});

test.describe('video links', () => {
    const ID = 'dQw4w9WgXcQ';
    test('YouTube links of one video give its id', () => {
        for (const u of [
            `https://www.youtube.com/watch?v=${ID}`,
            `https://youtube.com/watch?v=${ID}&t=10s`,
            `https://youtu.be/${ID}`,
            `youtu.be/${ID}`,
            `https://www.youtube.com/embed/${ID}`,
            `https://www.youtube.com/shorts/${ID}`,
            `https://www.youtube-nocookie.com/embed/${ID}`,
        ]) {
            expect(parseYoutubeVideoId(u), u).toBe(ID);
        }
        expect(youtubeWatchUrl(ID)).toBe(`https://www.youtube.com/watch?v=${ID}`);
    });

    test('look-alikes, channels and playlists are refused', () => {
        for (const u of [
            `https://www.youtube.com.evil.com/watch?v=${ID}`,
            `https://evil.com/youtu.be/${ID}`,
            'https://www.youtube.com/@channel',
            'https://www.youtube.com/playlist?list=PL123',
            `https://user:pass@www.youtube.com/watch?v=${ID}`,
            `javascript:alert(1)//youtu.be/${ID}`,
            'https://youtu.be/short',
            '',
            null,
            42,
        ]) {
            expect(parseYoutubeVideoId(u), String(u)).toBeNull();
        }
    });

    test('Drive file links give the file id; folders and other hosts are refused', () => {
        const F = '1AbCdEfGhIjKlMnOpQrStUv';
        expect(parseDriveFileId(`https://drive.google.com/file/d/${F}/view?usp=sharing`)).toBe(F);
        expect(parseDriveFileId(`https://drive.google.com/open?id=${F}`)).toBe(F);
        expect(driveFileUrl(F)).toBe(`https://drive.google.com/file/d/${F}/view`);
        expect(parseDriveFileId(`https://drive.google.com/drive/folders/${F}`)).toBeNull();
        expect(parseDriveFileId(`http://drive.google.com/file/d/${F}/view`)).toBeNull();
        expect(parseDriveFileId(`https://drive.google.com.evil.com/file/d/${F}/view`)).toBeNull();
        expect(parseDriveFileId(`https://docs.google.com/file/d/${F}/view`)).toBeNull();
    });
});
