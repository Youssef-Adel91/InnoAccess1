import { NextResponse } from 'next/server';

const INT = /^-?\d+$/;
const MAX_LIMIT = 100;
const MAX_PAGE = 1_000_000; // keeps (page - 1) * limit a safe integer

/**
 * Shared ?page= / ?limit= parser for list endpoints.
 * Missing/empty -> default. Integers are clamped (page >= 1, limit 1..100).
 * Anything else ("abc", "1.5", "1e3", " 2 ") returns null -> respond with
 * invalidPaginationResponse(). Only clamped integers ever reach the database.
 */
export function parsePagination(searchParams: URLSearchParams, defaultLimit: number) {
    const read = (key: string, fallback: number) => {
        const raw = searchParams.get(key);
        if (raw === null || raw === '') return fallback;
        if (!INT.test(raw)) return null;
        return Number(raw);
    };

    const page = read('page', 1);
    const limit = read('limit', defaultLimit);
    if (page === null || limit === null) return null;

    const p = Math.min(Math.max(page, 1), MAX_PAGE);
    const l = Math.min(Math.max(limit, 1), MAX_LIMIT);
    return { page: p, limit: l, skip: (p - 1) * l };
}

export function invalidPaginationResponse() {
    return NextResponse.json(
        {
            success: false,
            error: { message: 'Invalid pagination parameters', code: 'INVALID_PAGINATION' },
        },
        { status: 400 }
    );
}
