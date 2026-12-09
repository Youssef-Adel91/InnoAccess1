// Read-only: calls the real GET /api/courses/[id]/content handler against the real
// database with a stubbed signed-in viewer. Writes nothing.
// Run: npx tsx scripts/check-content-route.ts
import { config } from 'dotenv';
config({ path: '.env.local' });
import path from 'node:path';
import mongoose from 'mongoose';

type Viewer = { userId: string; email: string | null; role: string | null } | null;
let current: Viewer = null;

// Stub only the identity lookup (Clerk); everything else is the real route.
const viewerPath = require.resolve(path.resolve(__dirname, '../src/lib/viewer.ts'));
require.cache[viewerPath] = {
    id: viewerPath, filename: viewerPath, loaded: true, children: [], paths: [],
    exports: { getViewer: async () => current },
} as any;

(async () => {
    const { GET } = require('../src/app/api/courses/[id]/content/route');
    await mongoose.connect(process.env.MONGODB_URI!);
    const db = mongoose.connection.db!;
    const paid: any = await db.collection('courses').findOne({ isFree: false, isPublished: true, 'modules.videos.0': { $exists: true } });
    const enr: any = await db.collection('enrollments').findOne({ courseId: paid._id, orderId: { $exists: true } });
    const id = String(paid._id);
    let failures = 0;

    const call = async (label: string, viewer: Viewer, wantStatus: number, wantUrls: boolean) => {
        current = viewer;
        const res = await GET({} as any, { params: Promise.resolve({ id }) });
        const body = await res.json();
        const text = JSON.stringify(body);
        const hasUrls = /embedUrl":"https|youtubeUrl":"https|iframe\.mediadelivery|youtu/.test(text);
        const ok = res.status === wantStatus && hasUrls === wantUrls && (wantUrls || !/transcript|bunnyVideoId/.test(text));
        if (!ok) failures++;
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: HTTP ${res.status}, video URLs in response: ${hasUrls} (expected ${wantStatus}, ${wantUrls})`);
    };

    await call('not signed in', null, 401, false);
    await call('signed in, NOT enrolled (student)', { userId: 'user_notenrolled_test', email: null, role: 'student' }, 403, false);
    await call('signed in, not enrolled, other role (volunteer)', { userId: 'user_notenrolled_test', email: null, role: 'volunteer' }, 403, false);
    await call('enrolled student (completed order)', { userId: String(enr.userId), email: null, role: 'student' }, 200, true);
    await call('admin', { userId: 'user_admin_test', email: null, role: 'admin' }, 200, true);

    await mongoose.disconnect();
    process.exit(failures ? 1 : 0);
})();
