import { Shield, UserCheck } from 'lucide-react';
import { UserProfile, UserRole } from '../types/cris.ts';

interface UserManagementViewProps {
  users: UserProfile[];
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  onRequireSignIn: () => void;
  onUpdateRole: (
    userId: number,
    payload: { role?: UserRole; zoneAccess?: string; isActive?: boolean }
  ) => Promise<void>;
}

const ZONES = ['ALL', 'CR', 'ER', 'NCR', 'NER', 'NR', 'SR', 'WR'];

export function UserManagementView({
  users,
  currentUser,
  isAuthenticated,
  onRequireSignIn,
  onUpdateRole,
}: UserManagementViewProps) {
  const isAdmin = isAuthenticated && currentUser?.role === 'ADMIN';

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            User Management & Role Governance
          </h2>
          <p className="text-xs text-slate-500">
            Assign ADMIN, OFFICER, and VIEWER permissions across Railway Zones.
          </p>
        </div>

        {!isAuthenticated && (
          <button
            type="button"
            onClick={onRequireSignIn}
            className="rounded-lg bg-[#0f2342] px-4 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
          >
            Sign in as Admin
          </button>
        )}
      </div>

      {!isAdmin ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <Shield className="mx-auto h-8 w-8 text-[#0f2342]" />
          <div className="font-display text-sm font-semibold text-slate-900">
            Administrator Privileges Required
          </div>
          <p className="mx-auto max-w-md text-xs text-slate-600">
            {isAuthenticated
              ? `You are signed in as ${currentUser?.email} (${currentUser?.role}). Only ADMIN users can modify system user roles.`
              : 'Sign in with your Google Admin account to manage PostgreSQL user roles and zone assignments.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Zone Scope</th>
                  <th className="px-4 py-3 font-semibold">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.uid === currentUser?.uid;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-[#0f2342]" />
                          {u.displayName}
                          {isSelf && (
                            <span className="text-[10px] font-mono text-blue-700">(You)</span>
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) =>
                            onUpdateRole(u.id, { role: e.target.value as UserRole })
                          }
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-mono font-semibold disabled:bg-slate-100"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="OFFICER">OFFICER</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Zone scope for ${u.email}`}
                          value={u.zoneAccess}
                          onChange={(e) =>
                            onUpdateRole(u.id, { zoneAccess: e.target.value })
                          }
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-mono"
                        >
                          {ZONES.map((z) => (
                            <option key={z} value={z}>
                              {z}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => onUpdateRole(u.id, { isActive: !u.isActive })}
                          className={`rounded border px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 cursor-pointer ${
                            u.isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-red-200 bg-red-50 text-red-800'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Suspended'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
