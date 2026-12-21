'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { hasPermission, type Permission } from '@/lib/permissions';

/**
 * The signed-in admin's effective permissions, handed down by the admin layout (computed on
 * the server). Client pages use it only to hide links and skip fetches they can't use;
 * every route and action still checks on the server.
 */
const AdminPermissionsContext = createContext<readonly Permission[]>([]);

export function AdminPermissionsProvider({ permissions, children }: { permissions: readonly Permission[]; children: ReactNode }) {
    return <AdminPermissionsContext.Provider value={permissions}>{children}</AdminPermissionsContext.Provider>;
}

/** Returns can(permission | permission[]) for the current admin. */
export function useAdminPermissions() {
    const perms = useContext(AdminPermissionsContext);
    return (required: Permission | readonly Permission[]) => hasPermission(perms, required);
}
