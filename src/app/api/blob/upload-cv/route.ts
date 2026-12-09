import { put } from '@vercel/blob';
import { requireRole } from '@/lib/authz';
import type { Role } from '@/lib/roles';

// Trainer applicants (student / pending_trainer) upload CVs; staff may too.
const CV_UPLOAD_ROLES: readonly Role[] = ['trainer', 'pending_trainer', 'company', 'admin', 'student'];
import { NextResponse } from 'next/server';

/**
 * POST /api/blob/upload-cv?filename=<name>
 *
 * Edge Runtime route — streams a PDF CV directly to Vercel Blob.
 */
export const runtime = 'edge';

export async function POST(request: Request): Promise<Response> {
    const { viewer, errorResponse } = await requireRole(CV_UPLOAD_ROLES);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const filename = searchParams.get('filename');

    if (!filename) {
        return NextResponse.json(
            { error: '"filename" query param is required.' },
            { status: 400 }
        );
    }

    // Strict content-type check — PDFs only
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.startsWith('application/pdf')) {
        return NextResponse.json(
            { error: 'Only PDF files are accepted for CV uploads.' },
            { status: 415 } // 415 Unsupported Media Type
        );
    }

    // Sanitise filename: strip path separators, limit length
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const blobPath = `trainer-cvs/${Date.now()}-${safeName}`;

    try {
        const blob = await put(blobPath, request.body!, {
            access: 'public',
            contentType: 'application/pdf',
        });

        return NextResponse.json({ url: blob.url });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Upload failed';
        console.error('❌ CV Blob upload error:', error);
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
