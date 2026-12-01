import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BoundaryVerificationStatus,
  LAND_STATUS_CONFIG,
  LandAssetRecord,
  UserRole,
} from '../types/cris.ts';
import {
  SupportedGeometry,
  validateAndComputeGeoJson,
} from '../lib/geoUtils.ts';
import { exportBoundariesToGeoJSON } from '../utils/exportUtils.ts';

interface BoundaryManagementViewProps {
  assets: LandAssetRecord[];
  userRole: UserRole;
  isAuthenticated: boolean;
  preselectedAssetId: number | null;
  onRequireSignIn: () => void;
  onSaveBoundary: (
    asset: LandAssetRecord,
    geojson: SupportedGeometry,
    verificationStatus: BoundaryVerificationStatus,
    surveyDate: string,
    remarks: string
  ) => Promise<void>;
  onDeleteBoundary: (asset: LandAssetRecord) => Promise<void>;
  onOpenOnMap: (assetId: number) => void;
}

export function BoundaryManagementView({
  assets,
  userRole,
  isAuthenticated,
  preselectedAssetId,
  onRequireSignIn,
  onSaveBoundary,
  onDeleteBoundary,
  onOpenOnMap,
}: BoundaryManagementViewProps) {
  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [filterMapped, setFilterMapped] = useState<'ALL' | 'MAPPED' | 'UNMAPPED'>('ALL');
  const [editingAsset, setEditingAsset] = useState<LandAssetRecord | null>(() =>
    preselectedAssetId
      ? assets.find((a) => a.id === preselectedAssetId) ?? null
      : null
  );
  const [geojsonText, setGeojsonText] = useState(() => {
    if (!preselectedAssetId) return '';
    const found = assets.find((a) => a.id === preselectedAssetId);
    return found?.boundary ? JSON.stringify(found.boundary.geojson, null, 2) : '';
  });
  const [verificationStatus, setVerificationStatus] =
    useState<BoundaryVerificationStatus>('VERIFIED');
  const [surveyDate, setSurveyDate] = useState(new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteAsset, setConfirmDeleteAsset] = useState<LandAssetRecord | null>(null);

  const canModify = isAuthenticated && (userRole === 'ADMIN' || userRole === 'OFFICER');

  const zones = useMemo(
    () => Array.from(new Set(assets.map((a) => a.zone))).sort(),
    [assets]
  );

  const visibleAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (filterMapped === 'MAPPED' && a.boundary === null) return false;
      if (filterMapped === 'UNMAPPED' && a.boundary !== null) return false;
      if (zoneFilter && a.zone !== zoneFilter) return false;
      if (q) {
        const hit =
          a.assetCode.toLowerCase().includes(q) ||
          a.plotNo.toLowerCase().includes(q) ||
          a.station.toLowerCase().includes(q) ||
          a.division.toLowerCase().includes(q) ||
          a.zone.toLowerCase().includes(q) ||
          (a.boundary?.remarks ?? '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [assets, filterMapped, search, zoneFilter]);

  const liveValidation = useMemo(() => {
    if (!geojsonText.trim()) return null;
    try {
      const parsed = JSON.parse(geojsonText);
      return validateAndComputeGeoJson(parsed);
    } catch {
      return {
        valid: false,
        error: 'Invalid JSON syntax. Paste valid GeoJSON Polygon or MultiPolygon.',
      };
    }
  }, [geojsonText]);

  const openBoundaryEditor = (asset: LandAssetRecord) => {
    if (!canModify) {
      onRequireSignIn();
      return;
    }
    setEditingAsset(asset);
    if (asset.boundary) {
      setGeojsonText(JSON.stringify(asset.boundary.geojson, null, 2));
      setVerificationStatus(asset.boundary.verificationStatus);
      setSurveyDate(
        asset.boundary.surveyDate || new Date().toISOString().slice(0, 10)
      );
      setRemarks(asset.boundary.remarks || '');
    } else {
      // Seed an editable sample Polygon around the parcel's coordinates
      const dLat = 0.0012;
      const dLng = 0.0018;
      const starter: SupportedGeometry = {
        type: 'Polygon',
        coordinates: [
          [
            [Number((asset.longitude - dLng).toFixed(6)), Number((asset.latitude - dLat).toFixed(6))],
            [Number((asset.longitude + dLng).toFixed(6)), Number((asset.latitude - dLat).toFixed(6))],
            [Number((asset.longitude + dLng).toFixed(6)), Number((asset.latitude + dLat).toFixed(6))],
            [Number((asset.longitude - dLng).toFixed(6)), Number((asset.latitude + dLat).toFixed(6))],
            [Number((asset.longitude - dLng).toFixed(6)), Number((asset.latitude - dLat).toFixed(6))],
          ],
        ],
      };
      setGeojsonText(JSON.stringify(starter, null, 2));
      setVerificationStatus('VERIFIED');
      setSurveyDate(new Date().toISOString().slice(0, 10));
      setRemarks('');
    }
    setErrorMsg(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setGeojsonText(text);
    setErrorMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    if (!liveValidation?.valid || !liveValidation.geometry) {
      setErrorMsg(liveValidation?.error || 'Provide valid GeoJSON before saving.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveBoundary(
        editingAsset,
        liveValidation.geometry,
        verificationStatus,
        surveyDate,
        remarks
      );
      setEditingAsset(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save boundary.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDeleteAsset) return;
    setSaving(true);
    try {
      await onDeleteBoundary(confirmDeleteAsset);
      setConfirmDeleteAsset(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Boundary Management (WGS84 GeoJSON)
          </h2>
          <p className="text-xs text-slate-500">
            Manage Polygon & MultiPolygon geometries, import/export GeoJSON, and validate WGS84 coordinates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            {(['ALL', 'MAPPED', 'UNMAPPED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterMapped(tab)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                  filterMapped === tab
                    ? 'bg-[#0f2342] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All Parcels' : tab === 'MAPPED' ? 'Mapped' : 'Unmapped'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => exportBoundariesToGeoJSON(visibleAssets)}
            className="flex items-center gap-1.5 rounded-lg bg-[#0f2342] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export GeoJSON</span>
          </button>
        </div>
      </div>

      {/* Search & Zone Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search parcel code, plot no., station, division, remarks..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-[#0f2342] focus:bg-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear boundary search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          aria-label="Filter boundaries by zone"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
        >
          <option value="">All Zones</option>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
        <span className="text-[11px] font-mono text-slate-500 px-1">
          {visibleAssets.length} parcel{visibleAssets.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Boundaries Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Land Asset</th>
                <th className="px-4 py-3 font-semibold">Geometry</th>
                <th className="px-4 py-3 font-semibold text-right">Calculated Area</th>
                <th className="px-4 py-3 font-semibold text-right">Perimeter</th>
                <th className="px-4 py-3 font-semibold">Centroid (Lng, Lat)</th>
                <th className="px-4 py-3 font-semibold">Verification & Survey</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleAssets.map((asset) => {
                const b = asset.boundary;
                const statusCfg = LAND_STATUS_CONFIG[asset.landStatus];
                return (
                  <tr key={asset.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-[#0f2342]">
                        {asset.assetCode}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {asset.station} · {asset.zone}/{asset.division} · {statusCfg.shortLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {b ? (
                        <span className="inline-flex items-center gap-1.5 font-mono text-slate-800">
                          <Layers className="h-3.5 w-3.5 text-[#0f2342]" />
                          {b.geometryType} ({b.vertexCount} pts)
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">No Boundary</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {b ? `${(b.calculatedAreaSqm / 10000).toFixed(2)} ha` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {b ? `${Math.round(b.perimeterMeters)} m` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {b ? `${b.centroidLng}, ${b.centroidLat}` : `${asset.longitude}, ${asset.latitude}`}
                    </td>
                    <td className="px-4 py-3">
                      {b ? (
                        <div>
                          <div className="font-mono text-[11px] font-semibold text-emerald-700">
                            {b.verificationStatus}
                            {b.surveyDate && (
                              <span className="ml-1.5 font-normal text-slate-500">
                                · {b.surveyDate}
                              </span>
                            )}
                          </div>
                          {b.remarks && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[210px]">
                              {b.remarks}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Pending boundary capture</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenOnMap(asset.id)}
                          title="Open / Draw on GIS Map"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0f2342] cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openBoundaryEditor(asset)}
                          title={b ? 'Edit GeoJSON Boundary' : 'Create / Import GeoJSON Boundary'}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0f2342] hover:text-[#0f2342] cursor-pointer"
                        >
                          {b ? <Pencil className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          <span>{b ? 'Edit GeoJSON' : 'Add Boundary'}</span>
                        </button>
                        {b && (
                          <button
                            type="button"
                            onClick={() =>
                              canModify ? setConfirmDeleteAsset(asset) : onRequireSignIn()
                            }
                            title="Delete boundary"
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* GeoJSON Boundary Editor / Importer Modal */}
      {editingAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#0f2342] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-blue-300" />
                <div>
                  <h3 className="font-display text-sm font-semibold">
                    {editingAsset.boundary ? 'Edit Boundary Geometry' : 'Create / Import Boundary'} —{' '}
                    <span className="font-mono">{editingAsset.assetCode}</span>
                  </h3>
                  <p className="text-[11px] text-blue-200">
                    WGS84 [longitude, latitude] · Supports Polygon & MultiPolygon
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="rounded p-1 text-blue-200 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between">
                <label className="font-medium text-slate-700">
                  GeoJSON Geometry / Feature / FeatureCollection
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-[#0f2342] hover:bg-slate-100 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import .geojson File</span>
                  <input
                    type="file"
                    accept=".geojson,.json"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </label>
              </div>

              <textarea
                rows={9}
                value={geojsonText}
                onChange={(e) => setGeojsonText(e.target.value)}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300 outline-none focus:border-blue-500"
              />

              {/* Live Validation Preview */}
              {liveValidation && (
                <div
                  className={`rounded-lg border p-3 ${
                    liveValidation.valid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {liveValidation.valid && liveValidation.metrics ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Valid {liveValidation.metrics.geometryType}
                      </span>
                      <span className="font-mono text-[11px]">
                        Area: {(liveValidation.metrics.calculatedAreaSqm / 10000).toFixed(2)} ha ·
                        Perimeter: {Math.round(liveValidation.metrics.perimeterMeters)} m ·
                        Vertices: {liveValidation.metrics.vertexCount}
                      </span>
                    </div>
                  ) : (
                    <span>{liveValidation.error}</span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Verification Status
                  </label>
                  <select
                    value={verificationStatus}
                    onChange={(e) =>
                      setVerificationStatus(e.target.value as BoundaryVerificationStatus)
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="VERIFIED">VERIFIED</option>
                    <option value="PENDING">PENDING</option>
                    <option value="DRAFT">DRAFT</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Survey Date
                  </label>
                  <input
                    type="date"
                    value={surveyDate}
                    onChange={(e) => setSurveyDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Survey Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="DGPS survey reference, encroachment status, or pillar remarks..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingAsset(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !liveValidation?.valid}
                  className="rounded-lg bg-[#0f2342] px-4 py-2 font-medium text-white hover:bg-[#173563] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving to PostgreSQL...' : 'Save GeoJSON Boundary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Boundary Confirmation */}
      {confirmDeleteAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Delete GIS Boundary
            </h3>
            <p className="text-xs text-slate-600">
              Remove the mapped boundary geometry for{' '}
              <strong className="font-mono">{confirmDeleteAsset.assetCode}</strong>? The land asset record will remain as unmapped.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAsset(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                {saving ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
