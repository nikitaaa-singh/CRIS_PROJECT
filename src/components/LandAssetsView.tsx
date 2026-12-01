import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  LAND_STATUS_CONFIG,
  LandAssetRecord,
  LandStatus,
  ParcelTimelineEvent,
  UserRole,
} from '../types/cris.ts';
import { exportAssetsToCSV, exportAssetsToExcel } from '../utils/exportUtils.ts';
import { ParcelMapPreview } from './ParcelMapPreview.tsx';

interface LandAssetsViewProps {
  assets: LandAssetRecord[];
  userRole: UserRole;
  isAuthenticated: boolean;
  areaUnit: 'ha' | 'sqm' | 'acres';
  externalSearch?: string;
  onRequireSignIn: () => void;
  onFetchTimeline?: (assetId: number) => Promise<ParcelTimelineEvent[]>;
  onCreateAsset: (
    payload: Omit<LandAssetRecord, 'id' | 'boundary' | 'isDemo' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateAsset: (
    id: number,
    payload: Partial<Omit<LandAssetRecord, 'id' | 'boundary'>>
  ) => Promise<void>;
  onDeleteAsset: (id: number) => Promise<void>;
  onLocateOnMap: (assetId: number) => void;
  onManageBoundary: (assetId: number) => void;
}

type SortKey = 'code-asc' | 'code-desc' | 'area-desc' | 'area-asc';

const EMPTY_FORM = {
  assetCode: '',
  plotNo: '',
  title: '',
  zone: 'NR',
  division: '',
  station: '',
  state: '',
  district: '',
  village: '',
  address: '',
  areaSqm: 50000,
  landStatus: 'ACTIVE' as LandStatus,
  ownershipDetails: 'Indian Railways',
  landUse: 'Operational',
  latitude: 28.6139,
  longitude: 77.209,
};

export function LandAssetsView({
  assets,
  userRole,
  isAuthenticated,
  areaUnit,
  externalSearch,
  onRequireSignIn,
  onFetchTimeline,
  onCreateAsset,
  onUpdateAsset,
  onDeleteAsset,
  onLocateOnMap,
  onManageBoundary,
}: LandAssetsViewProps) {
  const [search, setSearch] = useState(externalSearch ?? '');
  const [zoneFilter, setZoneFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [quickFilter, setQuickFilter] = useState<'ALL' | 'UNMAPPED' | 'RLDA' | 'WATCH'>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('code-asc');

  useEffect(() => {
    if (externalSearch !== undefined) {
      setSearch(externalSearch);
    }
  }, [externalSearch]);

  const [modalMode, setModalMode] = useState<'NONE' | 'ADD' | 'EDIT' | 'VIEW'>('NONE');
  const [activeAsset, setActiveAsset] = useState<LandAssetRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<LandAssetRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [timelineEvents, setTimelineEvents] = useState<ParcelTimelineEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [showInlineMap, setShowInlineMap] = useState(true);
  const [mapSelectedId, setMapSelectedId] = useState<number | null>(null);

  const canCreateOrEdit = isAuthenticated && (userRole === 'ADMIN' || userRole === 'OFFICER');
  const canDelete = isAuthenticated && userRole === 'ADMIN';

  const formatArea = (sqm: number) => {
    if (areaUnit === 'sqm') return `${Math.round(sqm).toLocaleString()} m²`;
    if (areaUnit === 'acres') return `${(sqm / 4046.8564).toFixed(2)} ac`;
    return `${(sqm / 10000).toFixed(2)} ha`;
  };

  const zones = useMemo(
    () => Array.from(new Set(assets.map((a) => a.zone))).sort(),
    [assets]
  );
  const divisions = useMemo(
    () =>
      Array.from(
        new Set(
          assets
            .filter((a) => !zoneFilter || a.zone === zoneFilter)
            .map((a) => a.division)
        )
      ).sort(),
    [assets, zoneFilter]
  );
  const states = useMemo(
    () => Array.from(new Set(assets.map((a) => a.state))).sort(),
    [assets]
  );

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = assets.filter((a) => {
      if (zoneFilter && a.zone !== zoneFilter) return false;
      if (divisionFilter && a.division !== divisionFilter) return false;
      if (stateFilter && a.state !== stateFilter) return false;
      if (statusFilter && a.landStatus !== statusFilter) return false;
      if (quickFilter === 'UNMAPPED' && a.boundary !== null) return false;
      if (quickFilter === 'RLDA' && !(a.landStatus === 'VACANT' && a.areaSqm >= 4046.8564)) {
        return false;
      }
      if (
        quickFilter === 'WATCH' &&
        a.landStatus !== 'ENCROACHED' &&
        a.landStatus !== 'UNDER_LITIGATION'
      ) {
        return false;
      }
      if (q) {
        const hit =
          a.assetCode.toLowerCase().includes(q) ||
          a.plotNo.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.station.toLowerCase().includes(q) ||
          a.district.toLowerCase().includes(q) ||
          a.zone.toLowerCase().includes(q) ||
          a.division.toLowerCase().includes(q) ||
          a.state.toLowerCase().includes(q) ||
          a.village.toLowerCase().includes(q) ||
          a.ownershipDetails.toLowerCase().includes(q) ||
          a.landUse.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'code-desc') return b.assetCode.localeCompare(a.assetCode);
      if (sortBy === 'area-desc') return b.areaSqm - a.areaSqm;
      if (sortBy === 'area-asc') return a.areaSqm - b.areaSqm;
      return a.assetCode.localeCompare(b.assetCode);
    });
    return list;
  }, [assets, search, zoneFilter, divisionFilter, stateFilter, statusFilter, quickFilter, sortBy]);

  const openAddModal = () => {
    if (!canCreateOrEdit) {
      onRequireSignIn();
      return;
    }
    setForm(EMPTY_FORM);
    setActiveAsset(null);
    setFormError(null);
    setModalMode('ADD');
  };

  const openEditModal = (asset: LandAssetRecord) => {
    if (!canCreateOrEdit) {
      onRequireSignIn();
      return;
    }
    setActiveAsset(asset);
    setForm({
      assetCode: asset.assetCode,
      plotNo: asset.plotNo,
      title: asset.title,
      zone: asset.zone,
      division: asset.division,
      station: asset.station,
      state: asset.state,
      district: asset.district,
      village: asset.village,
      address: asset.address,
      areaSqm: asset.areaSqm,
      landStatus: asset.landStatus,
      ownershipDetails: asset.ownershipDetails,
      landUse: asset.landUse,
      latitude: asset.latitude,
      longitude: asset.longitude,
    });
    setFormError(null);
    setModalMode('EDIT');
  };

  const openViewModal = async (asset: LandAssetRecord) => {
    setActiveAsset(asset);
    setModalMode('VIEW');
    setTimelineEvents([]);
    if (isAuthenticated && onFetchTimeline) {
      setTimelineLoading(true);
      try {
        const events = await onFetchTimeline(asset.id);
        setTimelineEvents(events);
      } catch {
        setTimelineEvents([]);
      } finally {
        setTimelineLoading(false);
      }
    } else {
      const localEvents: ParcelTimelineEvent[] = [
        {
          id: `asset-${asset.id}`,
          timestamp: asset.createdAt || new Date().toISOString(),
          category: 'ASSET',
          title: `Parcel Registered (${asset.assetCode})`,
          detail: `${asset.title} · Plot ${asset.plotNo} · ${asset.station} (${asset.zone}/${asset.division})`,
          actor: 'Divisional Estate Register',
        },
      ];
      if (asset.boundary) {
        localEvents.unshift({
          id: `boundary-${asset.boundary.id}`,
          timestamp: asset.boundary.surveyDate || asset.updatedAt || new Date().toISOString(),
          category: 'BOUNDARY',
          title: `${asset.boundary.geometryType} Boundary (${asset.boundary.verificationStatus})`,
          detail:
            asset.boundary.remarks ||
            `Surveyed WGS84 extent (${Math.round(asset.boundary.calculatedAreaSqm).toLocaleString()} m², ${asset.boundary.vertexCount} vertices).`,
          actor: 'Zonal GIS Survey Unit',
        });
      }
      setTimelineEvents(localEvents);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !form.assetCode.trim() ||
      !form.plotNo.trim() ||
      !form.title.trim() ||
      !form.zone.trim() ||
      !form.division.trim() ||
      !form.station.trim() ||
      !form.state.trim() ||
      !form.district.trim()
    ) {
      setFormError('Please fill in all required parcel fields.');
      return;
    }
    if (Number(form.areaSqm) <= 0) {
      setFormError('Area must be greater than 0 m².');
      return;
    }
    if (form.latitude < -90 || form.latitude > 90 || form.longitude < -180 || form.longitude > 180) {
      setFormError('Latitude must be [-90, 90] and Longitude [-180, 180].');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      if (modalMode === 'ADD') {
        await onCreateAsset({
          ...form,
          assetCode: form.assetCode.trim().toUpperCase(),
          zone: form.zone.trim().toUpperCase(),
          areaSqm: Number(form.areaSqm),
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        });
      } else if (modalMode === 'EDIT' && activeAsset) {
        await onUpdateAsset(activeAsset.id, {
          ...form,
          zone: form.zone.trim().toUpperCase(),
          areaSqm: Number(form.areaSqm),
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        });
      }
      setModalMode('NONE');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save land asset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setSubmitting(true);
    try {
      await onDeleteAsset(confirmDelete.id);
      setConfirmDelete(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Railway Land Asset Register
          </h2>
          <p className="text-xs text-slate-500">
            {filteredAssets.length} of {assets.length} parcels displayed · Linked with WGS84 GIS boundaries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInlineMap((v) => !v)}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
              showInlineMap
                ? 'border-[#0b1f3a] bg-[#0b1f3a] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>{showInlineMap ? 'Hide Map' : 'Show Map'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportAssetsToCSV(filteredAssets)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#0f2342]" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportAssetsToExcel(filteredAssets)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center gap-1.5 rounded-lg bg-[#0f2342] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Land Asset</span>
          </button>
        </div>
      </div>

      {/* Filters & Search Row */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, plot, station, division, district..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-8 py-2 text-xs text-slate-900 outline-none focus:border-[#0f2342] focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear parcel search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

        <select
          value={zoneFilter}
          onChange={(e) => {
            setZoneFilter(e.target.value);
            setDivisionFilter('');
          }}
          aria-label="Filter assets by zone"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
        >
          <option value="">All Zones</option>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>

        <select
          value={divisionFilter}
          onChange={(e) => setDivisionFilter(e.target.value)}
          aria-label="Filter assets by division"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
        >
          <option value="">All Divisions</option>
          {divisions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          aria-label="Filter assets by state"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
        >
          <option value="">All States</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter assets by status"
            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
          >
            <option value="">All Statuses</option>
            {Object.entries(LAND_STATUS_CONFIG).map(([k, v]) => (
              <option key={k} value={k}>
                {v.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort assets"
            className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700 outline-none focus:border-[#0f2342]"
          >
            <option value="code-asc">A-Z</option>
            <option value="code-desc">Z-A</option>
            <option value="area-desc">Area ↓</option>
            <option value="area-asc">Area ↑</option>
          </select>
        </div>
        </div>

        {/* Quick Preset Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['ALL', 'All Parcels'],
                ['UNMAPPED', 'Unmapped Boundaries'],
                ['RLDA', 'RLDA Eligible (Vacant ≥ 1 ac)'],
                ['WATCH', 'PPE Act / Encroachment Watch'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQuickFilter(id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  quickFilter === id
                    ? 'bg-[#0b1f3a] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {(search || zoneFilter || divisionFilter || stateFilter || statusFilter || quickFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setZoneFilter('');
                setDivisionFilter('');
                setStateFilter('');
                setStatusFilter('');
                setQuickFilter('ALL');
              }}
              className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
            >
              Clear all filters
            </button>
          )}
        </div>
      </div>

      {/* Embedded Parcel Map View */}
      {showInlineMap && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-[#0b1f3a]">
              Land Assets Spatial Map ({filteredAssets.length} parcels)
            </div>
            {mapSelectedId && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-blue-700">
                  Selected:{' '}
                  {filteredAssets.find((a) => a.id === mapSelectedId)?.assetCode ?? 'Parcel'}
                </span>
                <button
                  type="button"
                  onClick={() => setMapSelectedId(null)}
                  className="text-[11px] text-slate-500 hover:underline cursor-pointer"
                >
                  Fit All
                </button>
              </div>
            )}
          </div>
          <ParcelMapPreview
            assets={filteredAssets}
            selectedAssetId={mapSelectedId}
            onSelectAsset={(id) => setMapSelectedId(id)}
            heightClass="h-64"
          />
        </div>
      )}

      {/* Data Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Asset Code</th>
                <th className="px-4 py-3 font-semibold">Plot</th>
                <th className="px-4 py-3 font-semibold">Zone / Division</th>
                <th className="px-4 py-3 font-semibold">Station & Location</th>
                <th className="px-4 py-3 font-semibold text-right">Area</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Boundary</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssets.map((asset) => {
                const cfg = LAND_STATUS_CONFIG[asset.landStatus];
                return (
                  <tr key={asset.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-[#0f2342]">
                        {asset.assetCode}
                        {asset.isDemo && (
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-slate-500">
                            · DEMO DATA
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                        {asset.title}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                      {asset.plotNo}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      <span className="font-semibold">{asset.zone}</span> / {asset.division}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{asset.station}</div>
                      <div className="text-[11px] text-slate-500">
                        {asset.district}, {asset.state}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {formatArea(asset.areaSqm)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium ${cfg.badgeBg} ${cfg.badgeText} ${cfg.badgeBorder}`}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: cfg.color }}
                        />
                        {cfg.shortLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {asset.boundary ? (
                        <button
                          type="button"
                          onClick={() => onManageBoundary(asset.id)}
                          className="font-mono text-[11px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          {asset.boundary.geometryType} · {asset.boundary.verificationStatus}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onManageBoundary(asset.id)}
                          className="font-mono text-[11px] font-medium text-amber-700 hover:underline cursor-pointer"
                        >
                          Unmapped (Add)
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(asset.id)}
                          title="Locate on GIS Map"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0f2342] cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openViewModal(asset)}
                          title="View Details"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0f2342] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(asset)}
                          title={canCreateOrEdit ? 'Edit Asset' : 'Sign in as Officer/Admin to edit'}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0f2342] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            canDelete ? setConfirmDelete(asset) : onRequireSignIn()
                          }
                          title={canDelete ? 'Delete Asset' : 'Admin role required to delete'}
                          className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAssets.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    No railway land assets match your search or filter criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {(modalMode === 'ADD' || modalMode === 'EDIT') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#0f2342] px-5 py-3.5 text-white">
              <h3 className="font-display text-sm font-semibold">
                {modalMode === 'ADD'
                  ? 'Register New Railway Land Asset'
                  : `Edit Land Asset — ${activeAsset?.assetCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode('NONE')}
                className="rounded p-1 text-blue-200 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Asset Code *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={modalMode === 'EDIT'}
                    value={form.assetCode}
                    onChange={(e) => setForm({ ...form, assetCode: e.target.value })}
                    placeholder="e.g. NR-DLI-021"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Plot Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.plotNo}
                    onChange={(e) => setForm({ ...form, plotNo: e.target.value })}
                    placeholder="e.g. P-402"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Land Status *
                  </label>
                  <select
                    value={form.landStatus}
                    onChange={(e) =>
                      setForm({ ...form, landStatus: e.target.value as LandStatus })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    {Object.entries(LAND_STATUS_CONFIG).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Parcel Title / Description *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Delhi Sarai Rohilla Coaching Yard Extension"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Zone *</label>
                  <input
                    type="text"
                    required
                    value={form.zone}
                    onChange={(e) => setForm({ ...form, zone: e.target.value })}
                    placeholder="NR, CR, ER, WR..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Division *</label>
                  <input
                    type="text"
                    required
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    placeholder="Delhi"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Station *</label>
                  <input
                    type="text"
                    required
                    value={form.station}
                    onChange={(e) => setForm({ ...form, station: e.target.value })}
                    placeholder="New Delhi"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">State *</label>
                  <input
                    type="text"
                    required
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder="Delhi"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">District *</label>
                  <input
                    type="text"
                    required
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    placeholder="Central Delhi"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Village / Locality</label>
                  <input
                    type="text"
                    value={form.village}
                    onChange={(e) => setForm({ ...form, village: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Area (m²) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.areaSqm}
                    onChange={(e) =>
                      setForm({ ...form, areaSqm: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Latitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={form.latitude}
                    onChange={(e) =>
                      setForm({ ...form, latitude: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Longitude *</label>
                  <input
                    type="number"
                    step="0.000001"
                    required
                    value={form.longitude}
                    onChange={(e) =>
                      setForm({ ...form, longitude: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Ownership Details
                  </label>
                  <input
                    type="text"
                    value={form.ownershipDetails}
                    onChange={(e) =>
                      setForm({ ...form, ownershipDetails: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Land Use</label>
                  <input
                    type="text"
                    value={form.landUse}
                    onChange={(e) => setForm({ ...form, landUse: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalMode('NONE')}
                  className="rounded-lg border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#0f2342] px-4 py-2 font-medium text-white hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : modalMode === 'ADD'
                      ? 'Create Land Asset'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {modalMode === 'VIEW' && activeAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f3a]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between bg-[#0b1f3a] px-5 py-3.5 text-white border-b border-slate-800">
              <div>
                <h3 className="font-mono text-sm font-semibold">
                  {activeAsset.assetCode}
                </h3>
                <p className="text-[11px] text-slate-300">{activeAsset.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode('NONE')}
                className="rounded p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              <ParcelMapPreview
                assets={[activeAsset]}
                selectedAssetId={activeAsset.id}
                heightClass="h-44"
              />
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div>
                  <div className="text-[10px] text-slate-500">Plot Number</div>
                  <div className="font-mono font-semibold text-[#0b1f3a]">{activeAsset.plotNo}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Status</div>
                  <div className="font-semibold text-[#0b1f3a]">
                    {LAND_STATUS_CONFIG[activeAsset.landStatus].label}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Zone / Division</div>
                  <div className="text-slate-800">
                    {activeAsset.zone} / {activeAsset.division}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Station</div>
                  <div className="text-slate-800">{activeAsset.station}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">State / District</div>
                  <div className="text-slate-800">
                    {activeAsset.state}, {activeAsset.district}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Registered Area</div>
                  <div className="font-mono text-[#0b1f3a]">{formatArea(activeAsset.areaSqm)}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] text-slate-500">Ownership Details</div>
                  <div className="text-slate-800">{activeAsset.ownershipDetails}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] text-slate-500">Address</div>
                  <div className="text-slate-800">
                    {activeAsset.address || `${activeAsset.station}, ${activeAsset.district}`}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[10px] text-slate-500">WGS84 Coordinates</div>
                  <div className="font-mono text-[#0b1f3a]">
                    {activeAsset.longitude}, {activeAsset.latitude} (lng, lat)
                  </div>
                </div>
                <div className="col-span-2 pt-1 border-t border-slate-200">
                  <div className="text-[10px] text-slate-500">IR-LAMS / RLDA Classification</div>
                  <div className="font-medium text-[#0b1f3a] mt-0.5">
                    {activeAsset.landStatus === 'VACANT' && activeAsset.areaSqm >= 4046.8564
                      ? 'RLDA Surplus Leasing Eligible (Vacant ≥ 1 Acre)'
                      : activeAsset.landStatus === 'ENCROACHED' || activeAsset.landStatus === 'UNDER_LITIGATION'
                        ? 'PPE Act 1971 / Sec. 147 Railways Act Watch'
                        : activeAsset.landStatus === 'LEASED'
                          ? 'Commercial Land Licensing / LSPS Tracked'
                          : 'IR-LAMS Operational Railway Holding'}
                  </div>
                </div>
              </div>

              {/* Parcel Provenance Timeline */}
              <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0b1f3a]">
                  <Clock className="h-3.5 w-3.5 text-blue-700" />
                  <span>Parcel Provenance & Survey Timeline</span>
                </div>
                {timelineLoading ? (
                  <div className="text-[11px] text-slate-500 py-2">
                    Loading provenance ledger...
                  </div>
                ) : timelineEvents.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-1">
                    No recorded survey or audit events for this parcel yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {timelineEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded border border-slate-200 bg-slate-50 px-3 py-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0b1f3a] text-[11px]">
                            {ev.title}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 shrink-0">
                            {new Date(ev.timestamp).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">{ev.detail}</p>
                        <div className="text-[10px] font-mono text-blue-700">
                          {ev.category} · {ev.actor}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('NONE');
                    onLocateOnMap(activeAsset.id);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-medium text-[#0b1f3a] hover:bg-slate-50 cursor-pointer"
                >
                  Open on GIS Map
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('NONE');
                    onManageBoundary(activeAsset.id);
                  }}
                  className="rounded-lg bg-[#0b1f3a] px-3.5 py-2 font-medium text-white hover:bg-[#173563] cursor-pointer"
                >
                  Manage Boundary
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Confirm Asset Deletion
            </h3>
            <p className="text-xs text-slate-600">
              Delete <strong className="font-mono">{confirmDelete.assetCode}</strong> ({confirmDelete.title})? This also removes any linked boundary and survey records.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                {submitting ? 'Deleting...' : 'Delete Asset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
