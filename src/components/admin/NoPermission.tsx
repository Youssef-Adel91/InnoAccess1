import { Link } from '@/i18n/navigation';

/** Rendered in place of an admin page the signed-in admin role can't use. Loads no data. */
export function NoPermission() {
    return (
        <main id="main-content" className="min-h-[60vh] flex items-center justify-center px-4">
            <div className="max-w-md text-center bg-white rounded-xl border border-gray-200 shadow-sm p-8" role="alert">
                <h1 className="text-xl font-semibold text-gray-900 mb-2">You don&apos;t have access to this page</h1>
                <p className="text-gray-600 mb-6">Your admin role doesn&apos;t include this area. Ask a full admin if you need it.</p>
                <Link href="/admin" className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                    Back to the admin dashboard
                </Link>
            </div>
        </main>
    );
}
