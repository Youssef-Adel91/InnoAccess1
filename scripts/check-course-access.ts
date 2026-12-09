// Read-only: checks hasActiveEnrollment against real enrollments/orders. Writes nothing.
// Run: npx tsx scripts/check-course-access.ts
import { config } from 'dotenv';
config({ path: '.env.local' });
import mongoose from 'mongoose';
import { hasActiveEnrollment } from '../src/lib/courseAccess';

(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    const db = mongoose.connection.db!;
    const enrollments = await db.collection('enrollments').find({}).toArray();
    const courses = new Map((await db.collection('courses').find({}).toArray()).map((c) => [String(c._id), c]));
    let failures = 0;
    const check = (name: string, got: boolean, want: boolean) => {
        const ok = got === want;
        if (!ok) failures++;
        console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${got} (expected ${want})`);
    };

    for (const e of enrollments) {
        const course: any = courses.get(String(e.courseId));
        if (!course || typeof e.userId !== 'string') continue;
        const label = `${String(course.title).slice(0, 18)} (${course.isFree ? 'free' : 'paid'})`;
        check(`enrolled user -> ${label}`, await hasActiveEnrollment([e.userId], course), true);

        // Same user on a course they are NOT enrolled in must be denied.
        for (const other of courses.values()) {
            if (String(other._id) === String(e.courseId)) continue;
            const enrolledThere = enrollments.some(
                (x) => x.userId === e.userId && String(x.courseId) === String(other._id)
            );
            if (!enrolledThere && !other.isFree) {
                check(`same user, not enrolled -> ${String(other.title).slice(0, 18)}`,
                    await hasActiveEnrollment([e.userId], other as any), false);
                break;
            }
        }
    }

    const paid: any = [...courses.values()].find((c: any) => !c.isFree);
    check('stranger id -> paid course', await hasActiveEnrollment(['000000000000000000000000'], paid), false);
    check('empty key -> paid course', await hasActiveEnrollment([''], paid), false);

    await mongoose.disconnect();
    process.exit(failures ? 1 : 0);
})();
