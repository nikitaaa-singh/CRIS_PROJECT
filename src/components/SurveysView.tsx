import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Plus, Search, Trash2, X } from 'lucide-react';
import {
  LandAssetRecord,
  SurveyRecord,
  SurveyStatus,
  UserRole,
} from '../types/cris.ts';

interface SurveysViewProps {
  surveys: SurveyRecord[];
  assets: LandAssetRecord[];
  userRole: UserRole;
  isAuthenticated: boolean;
  externalSearch?: string;
  onRequireSignIn: () => void;
  onCreateSurvey: (payload: {
    landAssetId: number;
    surveyCode: string;
    surveyType: string;
    surveyorName: string;
    surveyDate: string;
    status: SurveyStatus;
    remarks: string;
  }) => Promise<void>;
  onUpdateSurveyStatus: (id: number, status: SurveyStatus) => Promise<void>;
  onDeleteSurvey: (id: number) => Promise<void>;
}

export function SurveysView({
  surveys,
  assets,
  userRole,
  isAuthenticated,
  externalSearch,
  onRequireSignIn,
  onCreateSurvey,
  onUpdateSurveyStatus,
  onDeleteSurvey,
}: SurveysViewProps) {
  const [search, setSearch] = useState(externalSearch ?? '');
  const [statusFilter, setStatusFilter] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => {
    if (externalSearch !== undefined) {
      setSearch(externalSearch);
    }
  }, [externalSearch]);

  const [form, setForm] = useState({
    landAssetId: assets[0]?.id ?? 0,
    surveyCode: `SRV-2026-${Math.floor(200 + Math.random() * 700)}`,
    surveyType: 'BOUNDARY_DEMARCATION',
    surveyorName: '',
    surveyDate: new Date().toISOString().slice(0, 10),
    status: 'ACTIVE' as SurveyStatus,
    remarks: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canModify = isAuthenticated && (userRole === 'ADMIN' || userRole === 'OFFICER');
  const canDelete = isAuthenticated && userRole === 'ADMIN';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return surveys.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (q) {
        const hit =
          s.surveyCode.toLowerCase().includes(q) ||
          (s.assetCode ?? '').toLowerCase().includes(q) ||
          (s.station ?? '').toLowerCase().includes(q) ||
          (s.zone ?? '').toLowerCase().includes(q) ||
          s.surveyorName.toLowerCase().includes(q) ||
          s.surveyType.toLowerCase().includes(q) ||
          s.remarks.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [surveys, statusFilter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.landAssetId || !form.surveyCode.trim() || !form.surveyorName.trim()) {
      setError('Select a parcel, survey code, and surveyor name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreateSurvey(form);
      setShowAdd(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create survey.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Field Surveys & DGPS Demarcation
          </h2>
          <p className="text-xs text-slate-500">
            Track parcel boundary demarcations, encroachment inspections, and revenue mutations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search survey code, parcel, surveyor..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-2 text-xs text-slate-900 outline-none focus:border-[#0f2342]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear survey search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter surveys by status"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="">All Survey Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
            <option value="FLAGGED">Flagged</option>
          </select>

          <button
            type="button"
            onClick={() => {
              if (!canModify) {
                onRequireSignIn();
                return;
              }
              setForm({
                landAssetId: assets[0]?.id ?? 0,
                surveyCode: `SRV-2026-${Math.floor(200 + Math.random() * 700)}`,
                surveyType: 'BOUNDARY_DEMARCATION',
                surveyorName: '',
                surveyDate: new Date().toISOString().slice(0, 10),
                status: 'ACTIVE',
                remarks: '',
              });
              setError(null);
              setShowAdd(true);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-[#0f2342] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Schedule Survey</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Survey Code</th>
                <th className="px-4 py-3 font-semibold">Land Asset</th>
                <th className="px-4 py-3 font-semibold">Survey Type</th>
                <th className="px-4 py-3 font-semibold">Surveyor</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Remarks</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((srv) => (
                <tr key={srv.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-[#0f2342] whitespace-nowrap">
                    {srv.surveyCode}
                    {srv.isDemo && (
                      <span className="ml-1.5 font-sans text-[10px] font-medium text-slate-400">
                        DEMO DATA
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-mono font-medium text-slate-800">
                      {srv.assetCode ?? `#${srv.landAssetId}`}
                    </span>
                    <div className="text-[11px] text-slate-500">
                      {srv.station} {srv.zone ? `(${srv.zone})` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                    {srv.surveyType}
                  </td>
                  <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                    {srv.surveyorName}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                    {srv.surveyDate}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <select
                      aria-label={`Survey status for ${srv.surveyCode}`}
                      value={srv.status}
                      disabled={!canModify}
                      onChange={(e) =>
                        onUpdateSurveyStatus(srv.id, e.target.value as SurveyStatus)
                      }
                      className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                        srv.status === 'COMPLETED'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : srv.status === 'FLAGGED'
                            ? 'border-red-200 bg-red-50 text-red-800'
                            : 'border-blue-200 bg-blue-50 text-blue-800'
                      }`}
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="COMPLETED">COMPLETED</option>
                      <option value="FLAGGED">FLAGGED</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-slate-600 max-w-[240px] truncate" title={srv.remarks}>
                    {srv.remarks || '—'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        canDelete ? onDeleteSurvey(srv.id) : onRequireSignIn()
                      }
                      title={canDelete ? 'Delete survey' : 'Admin required'}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No surveys found for the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between bg-[#0f2342] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-blue-300" />
                <h3 className="font-display text-sm font-semibold">
                  Schedule Field Land Survey
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded p-1 text-blue-200 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3.5 text-xs">
              {error && (
                <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Survey Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.surveyCode}
                    onChange={(e) => setForm({ ...form, surveyCode: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Land Asset *
                  </label>
                  <select
                    value={form.landAssetId}
                    onChange={(e) =>
                      setForm({ ...form, landAssetId: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  >
                    {assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.assetCode} ({a.station})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Survey Type
                  </label>
                  <select
                    value={form.surveyType}
                    onChange={(e) => setForm({ ...form, surveyType: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="BOUNDARY_DEMARCATION">Boundary Demarcation</option>
                    <option value="DGPS_RESURVEY">DGPS Resurvey</option>
                    <option value="ENCROACHMENT_CHECK">Encroachment Check</option>
                    <option value="REVENUE_MUTATION">Revenue Mutation</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Survey Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.surveyDate}
                    onChange={(e) => setForm({ ...form, surveyDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Assigned Surveyor / Officer *
                </label>
                <input
                  type="text"
                  required
                  value={form.surveyorName}
                  onChange={(e) => setForm({ ...form, surveyorName: e.target.value })}
                  placeholder="e.g. R. K. Verma (SSE / Land)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Remarks</label>
                <textarea
                  rows={2}
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#0f2342] px-4 py-2 font-medium text-white hover:bg-[#173563] cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Create Survey'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
