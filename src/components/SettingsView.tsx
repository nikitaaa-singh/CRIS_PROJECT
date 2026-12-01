import { Database, ExternalLink, Globe, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../types/cris.ts';

interface SettingsViewProps {
  areaUnit: 'ha' | 'sqm' | 'acres';
  onChangeAreaUnit: (unit: 'ha' | 'sqm' | 'acres') => void;
  fontScale: 90 | 100 | 110;
  onChangeFontScale: (scale: 90 | 100 | 110) => void;
  currentUser: UserProfile | null;
  isAuthenticated: boolean;
  onRefreshData: () => Promise<void>;
}

const OFFICIAL_PORTALS = [
  {
    name: 'CRIS — Centre for Railway Information Systems',
    detail: 'Nodal IT & GIS software agency for Indian Railways (IR-LAMS, TMS, BMS)',
    url: 'https://cris.org.in',
  },
  {
    name: 'IRCEP — Indian Railways Civil Engineering Portal',
    detail: 'Land Management Module (LMM), Track Management System & engineering works',
    url: 'https://ircep.gov.in',
  },
  {
    name: 'RLDA — Rail Land Development Authority',
    detail: 'Commercial leasing, vacant plot monetization & station redevelopment',
    url: 'https://rlda.indianrailways.gov.in',
  },
  {
    name: 'Indian Railways Portal (Ministry of Railways)',
    detail: 'Official zonal engineering, land policy & public notifications',
    url: 'https://indianrailways.gov.in',
  },
];

export function SettingsView({
  areaUnit,
  onChangeAreaUnit,
  fontScale,
  onChangeFontScale,
  currentUser,
  isAuthenticated,
  onRefreshData,
}: SettingsViewProps) {
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          System & GIS Preferences
        </h2>
        <p className="text-xs text-slate-500">
          Configure measurement units, coordinate standards, and portal references.
        </p>
      </div>

      {/* Measurement Units */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Globe className="h-4 w-4 text-blue-700" />
          Display Units & Spatial Reference
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Land Area Measurement Unit
            </label>
            <select
              value={areaUnit}
              onChange={(e) =>
                onChangeAreaUnit(e.target.value as 'ha' | 'sqm' | 'acres')
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="ha">Hectares (ha)</option>
              <option value="sqm">Square Meters (m²)</option>
              <option value="acres">Acres (ac)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1.5">
              Coordinate Reference System
            </label>
            <input
              type="text"
              readOnly
              value="EPSG:4326 — WGS 84 [Longitude, Latitude]"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div>
              <div className="font-medium text-slate-700">Interface Text Size (GIGW 3.0 / WCAG 2.1)</div>
              <div className="text-[11px] text-slate-500">
                Adjust display text scale for screen readability across maps and registers.
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  [90, 'A- (90%)'],
                  [100, 'A (100%)'],
                  [110, 'A+ (110%)'],
                ] as const
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  type="button"
                  onClick={() => onChangeFontScale(scale)}
                  className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium cursor-pointer ${
                    fontScale === scale
                      ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Session & Account */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#0b1f3a]">
          <Database className="h-4 w-4 text-blue-700" />
          Workspace & Account Status
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div>
            <div className="text-[10px] text-slate-500">Session Mode</div>
            <div className="font-semibold text-[#0b1f3a]">
              {isAuthenticated ? 'Authenticated Session' : 'Signed Out'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Active Role</div>
            <div className="font-mono font-semibold text-blue-700">
              {currentUser?.role ?? 'VIEWER'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Zone Scope</div>
            <div className="font-mono font-semibold text-[#0b1f3a]">
              {currentUser?.zoneAccess ?? 'ALL'}
            </div>
          </div>
        </div>
        {isAuthenticated && (
          <button
            type="button"
            onClick={onRefreshData}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-[#0b1f3a] hover:bg-slate-50 cursor-pointer"
          >
            Refresh Land Register
          </button>
        )}
      </section>

      {/* RBAC Policy Matrix */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldCheck className="h-4 w-4 text-[#0b1f3a]" />
          Role Permissions & Security Controls
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-4 font-medium">Capability</th>
                <th className="py-2 px-3 font-medium">ADMIN</th>
                <th className="py-2 px-3 font-medium">OFFICER</th>
                <th className="py-2 px-3 font-medium">VIEWER</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-2 pr-4">View Overview, GIS Map & Reports</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">Create & Update Land Assets / Boundaries / Surveys</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
                <td className="py-2 px-3 text-slate-400">No</td>
              </tr>
              <tr>
                <td className="py-2 pr-4">Delete Land Assets & Manage User Roles</td>
                <td className="py-2 px-3 text-emerald-700 font-medium">Yes</td>
                <td className="py-2 px-3 text-slate-400">No</td>
                <td className="py-2 px-3 text-slate-400">No</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
          <div className="font-semibold text-slate-800">
            Indian Railways Web Security & Standards
          </div>
          <p>
            Aligned with GIGW 3.0 & CERT-In guidelines: role-scoped REST endpoints, rate-limited
            authentication, volatile in-memory session tokens, no-store API headers, and
            masked PII in non-admin audit logs.
          </p>
        </div>
      </section>

      {/* Official Indian Railways Portal Links */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3 text-xs">
        <div className="text-sm font-semibold text-slate-900">
          Indian Railways Reference Portals & CRIS Modules
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {OFFICIAL_PORTALS.map((portal) => (
            <a
              key={portal.url}
              href={portal.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 hover:border-blue-300 hover:bg-blue-50/40 transition-colors"
            >
              <div>
                <div className="font-semibold text-[#0b1f3a]">{portal.name}</div>
                <div className="mt-0.5 text-[11px] text-slate-600">{portal.detail}</div>
              </div>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-blue-700 mt-0.5" />
            </a>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-slate-600">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <strong className="text-[#0b1f3a]">LAMS / LSPS:</strong> Land Asset Management & Commercial Licensing
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <strong className="text-[#0b1f3a]">TMS / RBCS:</strong> Track Corridor Overlay & Wayleave Crossings
          </div>
        </div>
      </section>
    </div>
  );
}
