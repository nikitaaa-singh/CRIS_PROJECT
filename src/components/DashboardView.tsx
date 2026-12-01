import { useMemo, useState } from 'react';
import {
  ActivityLogRecord,
  LAND_STATUS_CONFIG,
  LandAssetRecord,
  LandStatus,
  SurveyRecord,
} from '../types/cris.ts';
import { ArrowRight, ClipboardCheck, Layers, MapPin, RotateCcw, Search, X } from 'lucide-react';

interface DashboardViewProps {
  assets: LandAssetRecord[];
  surveys: SurveyRecord[];
  activityLogs: ActivityLogRecord[];
  areaUnit: 'ha' | 'sqm' | 'acres';
  onOpenAssetOnMap: (assetId: number) => void;
  onNavigate: (
    section: 'map' | 'assets' | 'boundaries' | 'surveys' | 'reports'
  ) => void;
}

const STATUS_KEYS: LandStatus[] = [
  'ACTIVE',
  'VACANT',
  'LEASED',
  'ENCROACHED',
  'UNDER_LITIGATION',
];

const DIVISION_CHART_COLORS = [
  '#0b1f3a',
  '#1d4ed8',
  '#0284c7',
  '#0f766e',
  '#4338ca',
  '#047857',
  '#b45309',
  '#475569',
];

export function DashboardView({
  assets,
  surveys,
  activityLogs,
  areaUnit,
  onOpenAssetOnMap,
  onNavigate,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [mappingFilter, setMappingFilter] = useState<'ALL' | 'MAPPED' | 'UNMAPPED'>('ALL');
  const [specialFilter, setSpecialFilter] = useState<'NONE' | 'RLDA' | 'WATCH'>('NONE');
  const [divisionMetric, setDivisionMetric] = useState<'area' | 'count'>('area');

  const [hoveredZone, setHoveredZone] = useState<{
    zone: string;
    areaSqm: number;
    count: number;
  } | null>(null);
  const [hoveredDivision, setHoveredDivision] = useState<string | null>(null);
  const [hoveredStatus, setHoveredStatus] = useState<LandStatus | null>(null);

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
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (zoneFilter && a.zone !== zoneFilter) return false;
      if (divisionFilter && a.division !== divisionFilter) return false;
      if (stateFilter && a.state !== stateFilter) return false;
      if (statusFilter && a.landStatus !== statusFilter) return false;
      if (mappingFilter === 'MAPPED' && !a.boundary) return false;
      if (mappingFilter === 'UNMAPPED' && a.boundary) return false;
      if (specialFilter === 'RLDA' && !(a.landStatus === 'VACANT' && a.areaSqm >= 4046.8564)) {
        return false;
      }
      if (
        specialFilter === 'WATCH' &&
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
          a.division.toLowerCase().includes(q) ||
          a.zone.toLowerCase().includes(q) ||
          a.district.toLowerCase().includes(q) ||
          a.state.toLowerCase().includes(q) ||
          a.ownershipDetails.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [
    assets,
    searchQuery,
    zoneFilter,
    divisionFilter,
    stateFilter,
    statusFilter,
    mappingFilter,
    specialFilter,
  ]);

  const filteredSurveys = useMemo(() => {
    const assetIds = new Set(filteredAssets.map((a) => a.id));
    return surveys.filter((s) => assetIds.has(s.landAssetId));
  }, [surveys, filteredAssets]);

  const formatArea = (sqm: number) => {
    if (areaUnit === 'sqm') return `${Math.round(sqm).toLocaleString()} m²`;
    if (areaUnit === 'acres') return `${(sqm / 4046.8564).toFixed(2)} ac`;
    return `${(sqm / 10000).toFixed(2)} ha`;
  };

  const metrics = useMemo(() => {
    const totalAssets = filteredAssets.length;
    const mappedAssets = filteredAssets.filter((a) => a.boundary !== null).length;
    const unmappedAssets = totalAssets - mappedAssets;
    const totalAreaSqm = filteredAssets.reduce((s, a) => s + a.areaSqm, 0);
    const activeSurveys = filteredSurveys.filter((s) => s.status === 'ACTIVE').length;
    const multiPolygonCount = filteredAssets.filter(
      (a) => a.boundary?.geometryType === 'MultiPolygon'
    ).length;

    const zoneMap = new Map<string, { areaSqm: number; count: number; mapped: number }>();
    filteredAssets.forEach((a) => {
      const prev = zoneMap.get(a.zone) ?? { areaSqm: 0, count: 0, mapped: 0 };
      zoneMap.set(a.zone, {
        areaSqm: prev.areaSqm + a.areaSqm,
        count: prev.count + 1,
        mapped: prev.mapped + (a.boundary ? 1 : 0),
      });
    });
    const byZone = Array.from(zoneMap.entries())
      .map(([zone, val]) => ({
        zone,
        areaHa: Number((val.areaSqm / 10000).toFixed(2)),
        areaSqm: val.areaSqm,
        count: val.count,
        mapped: val.mapped,
      }))
      .sort((a, b) => b.areaSqm - a.areaSqm);

    const divMap = new Map<string, { areaSqm: number; count: number; mapped: number }>();
    filteredAssets.forEach((a) => {
      const prev = divMap.get(a.division) ?? { areaSqm: 0, count: 0, mapped: 0 };
      divMap.set(a.division, {
        areaSqm: prev.areaSqm + a.areaSqm,
        count: prev.count + 1,
        mapped: prev.mapped + (a.boundary ? 1 : 0),
      });
    });
    const byDivision = Array.from(divMap.entries())
      .map(([division, val]) => ({
        division,
        areaSqm: val.areaSqm,
        areaHa: Number((val.areaSqm / 10000).toFixed(2)),
        count: val.count,
        mapped: val.mapped,
        shareAreaPct: totalAreaSqm > 0 ? (val.areaSqm / totalAreaSqm) * 100 : 0,
        shareCountPct: totalAssets > 0 ? (val.count / totalAssets) * 100 : 0,
      }))
      .sort((a, b) => b.areaSqm - a.areaSqm)
      .map((item, idx) => ({
        ...item,
        color: DIVISION_CHART_COLORS[idx % DIVISION_CHART_COLORS.length],
      }));

    const byStatus = STATUS_KEYS.map((status) => {
      const list = filteredAssets.filter((a) => a.landStatus === status);
      return {
        status,
        config: LAND_STATUS_CONFIG[status],
        count: list.length,
        areaSqm: list.reduce((s, a) => s + a.areaSqm, 0),
      };
    });

    const rldaEligible = filteredAssets.filter(
      (a) => a.landStatus === 'VACANT' && a.areaSqm >= 4046.8564
    );
    const encroachmentWatch = filteredAssets.filter(
      (a) => a.landStatus === 'ENCROACHED' || a.landStatus === 'UNDER_LITIGATION'
    );

    const recentAssets = [...filteredAssets]
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, 5);

    return {
      totalAssets,
      mappedAssets,
      unmappedAssets,
      totalAreaSqm,
      activeSurveys,
      multiPolygonCount,
      rldaCount: rldaEligible.length,
      rldaAreaSqm: rldaEligible.reduce((s, a) => s + a.areaSqm, 0),
      encroachmentCount: encroachmentWatch.length,
      encroachmentAreaSqm: encroachmentWatch.reduce((s, a) => s + a.areaSqm, 0),
      byZone,
      byDivision,
      byStatus,
      recentAssets,
    };
  }, [filteredAssets, filteredSurveys]);

  const sortedByDivision = useMemo(() => {
    const list = [...metrics.byDivision];
    if (divisionMetric === 'count') {
      return list.sort((a, b) => b.count - a.count || b.areaSqm - a.areaSqm);
    }
    return list;
  }, [metrics.byDivision, divisionMetric]);

  const maxZoneSqm = Math.max(...metrics.byZone.map((z) => z.areaSqm), 1);
  const maxDivValue = Math.max(
    ...sortedByDivision.map((d) => (divisionMetric === 'area' ? d.areaSqm : d.count)),
    1
  );

  const divisionPieSlices = useMemo(() => {
    const entries = sortedByDivision
      .map((d) => ({
        key: d.division,
        division: d.division,
        value: divisionMetric === 'area' ? d.areaSqm : d.count,
        areaSqm: d.areaSqm,
        count: d.count,
        color: d.color,
        isOther: false,
      }))
      .filter((d) => d.value > 0);

    const grouped =
      entries.length <= 8
        ? entries
        : [
            ...entries.slice(0, 7),
            {
              key: '__OTHER_DIVISIONS__',
              division: `Other (${entries.length - 7} divisions)`,
              value: entries.slice(7).reduce((s, e) => s + e.value, 0),
              areaSqm: entries.slice(7).reduce((s, e) => s + e.areaSqm, 0),
              count: entries.slice(7).reduce((s, e) => s + e.count, 0),
              color: '#64748b',
              isOther: true,
            },
          ];

    const totalVal = grouped.reduce((s, e) => s + e.value, 0) || 1;
    const cx = 100;
    const cy = 100;
    const r = 84;
    let currentAngle = -Math.PI / 2;

    return grouped.map((item) => {
      const frac = item.value / totalVal;
      const angle = frac * 2 * Math.PI;
      const startAngle = currentAngle;
      const endAngle = startAngle + angle;
      const midAngle = startAngle + angle / 2;
      currentAngle = endAngle;

      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = angle > Math.PI ? 1 : 0;

      const path = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
      const labelX = cx + r * 0.62 * Math.cos(midAngle);
      const labelY = cy + r * 0.62 * Math.sin(midAngle);
      const offsetX = Math.cos(midAngle) * 5;
      const offsetY = Math.sin(midAngle) * 5;

      return {
        ...item,
        frac,
        pct: frac * 100,
        path,
        labelX,
        labelY,
        offsetX,
        offsetY,
        isFullCircle: grouped.length === 1 || frac >= 0.9995,
      };
    });
  }, [sortedByDivision, divisionMetric]);

  const activeDivisionPieInfo = useMemo(() => {
    const targetKey = hoveredDivision || divisionFilter;
    if (!targetKey) return null;
    return (
      divisionPieSlices.find((s) => s.key === targetKey) ??
      sortedByDivision
        .filter((d) => d.division === targetKey)
        .map((d) => ({
          key: d.division,
          division: d.division,
          areaSqm: d.areaSqm,
          count: d.count,
          pct: divisionMetric === 'area' ? d.shareAreaPct : d.shareCountPct,
          color: d.color,
          isOther: false,
        }))[0] ??
      null
    );
  }, [hoveredDivision, divisionFilter, divisionPieSlices, sortedByDivision, divisionMetric]);

  const donutSegments = useMemo(() => {
    const total = metrics.totalAssets || 1;
    const r = 56;
    const circ = 2 * Math.PI * r;
    let offsetAcc = 0;
    return metrics.byStatus
      .filter((s) => s.count > 0)
      .map((item) => {
        const frac = item.count / total;
        const len = Math.max(frac * circ - 2, 2);
        const offset = -offsetAcc * circ;
        offsetAcc += frac;
        return {
          ...item,
          r,
          dashArray: `${len} ${circ}`,
          dashOffset: offset,
        };
      });
  }, [metrics.byStatus, metrics.totalAssets]);

  const hasFilters = Boolean(
    searchQuery ||
      zoneFilter ||
      divisionFilter ||
      stateFilter ||
      statusFilter ||
      mappingFilter !== 'ALL' ||
      specialFilter !== 'NONE'
  );

  return (
    <div className="space-y-5">
      {/* Interactive Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search parcel, plot, station, district..."
              aria-label="Search dashboard parcels"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear dashboard search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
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
            aria-label="Filter dashboard by zone"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 focus:bg-white"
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
            aria-label="Filter dashboard by division"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 focus:bg-white"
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
            aria-label="Filter dashboard by state"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 focus:bg-white"
          >
            <option value="">All States</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter dashboard by land status"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 focus:bg-white"
          >
            <option value="">All Statuses</option>
            {STATUS_KEYS.map((k) => (
              <option key={k} value={k}>
                {LAND_STATUS_CONFIG[k].shortLabel}
              </option>
            ))}
          </select>

          <select
            value={mappingFilter}
            onChange={(e) =>
              setMappingFilter(e.target.value as 'ALL' | 'MAPPED' | 'UNMAPPED')
            }
            aria-label="Filter dashboard by boundary status"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-600 focus:bg-white"
          >
            <option value="ALL">All Records</option>
            <option value="MAPPED">Mapped Only</option>
            <option value="UNMAPPED">Unmapped Only</option>
          </select>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setZoneFilter('');
              setDivisionFilter('');
              setStateFilter('');
              setStatusFilter('');
              setMappingFilter('ALL');
              setSpecialFilter('NONE');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset filters</span>
          </button>
        )}
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Total Land Assets</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#0b1f3a]">
            {metrics.totalAssets}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Across {metrics.byZone.length} railway zones
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Mapped Boundaries</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {metrics.mappedAssets}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Includes {metrics.multiPolygonCount} MultiPolygon parcels
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Unmapped Assets</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700">
            {metrics.unmappedAssets}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('boundaries')}
            className="mt-1.5 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
          >
            Assign boundaries →
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Total Land Area</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#0b1f3a]">
            {formatArea(metrics.totalAreaSqm)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500">
            Registered railway holdings
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Active Surveys</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-blue-700">
            {metrics.activeSurveys}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('surveys')}
            className="mt-1.5 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
          >
            Open field surveys →
          </button>
        </div>
      </div>

      {/* IR-LAMS Operational Insights: RLDA Surplus & PPE Act Encroachment Watch (Click to filter) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setSpecialFilter((prev) => (prev === 'RLDA' ? 'NONE' : 'RLDA'))}
          className={`flex items-center justify-between rounded-xl border px-5 py-3.5 text-left text-xs transition-all cursor-pointer ${
            specialFilter === 'RLDA'
              ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-600/20'
              : 'border-blue-200 bg-blue-50/50 hover:border-blue-400 hover:bg-blue-50'
          }`}
        >
          <div>
            <div className="font-semibold text-[#0b1f3a] flex items-center gap-2">
              <span>RLDA Surplus / Commercial Leasing Pool (Vacant ≥ 1 Acre)</span>
              {specialFilter === 'RLDA' && (
                <span className="rounded bg-blue-700 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  Filtered
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              Vacant plots meeting the 1-acre threshold · Click to filter dashboard
            </div>
          </div>
          <div className="text-right shrink-0 pl-4">
            <div className="font-mono text-base font-semibold text-blue-800 tabular-nums">
              {metrics.rldaCount} plot{metrics.rldaCount === 1 ? '' : 's'}
            </div>
            <div className="font-mono text-[11px] text-slate-600 tabular-nums">
              {formatArea(metrics.rldaAreaSqm)}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSpecialFilter((prev) => (prev === 'WATCH' ? 'NONE' : 'WATCH'))}
          className={`flex items-center justify-between rounded-xl border px-5 py-3.5 text-left text-xs transition-all cursor-pointer ${
            specialFilter === 'WATCH'
              ? 'border-red-600 bg-red-50 ring-2 ring-red-600/20'
              : 'border-red-200 bg-red-50/50 hover:border-red-400 hover:bg-red-50'
          }`}
        >
          <div>
            <div className="font-semibold text-red-900 flex items-center gap-2">
              <span>Encroachment & Litigation Watch (PPE Act 1971 / Sec. 147)</span>
              {specialFilter === 'WATCH' && (
                <span className="rounded bg-red-700 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  Filtered
                </span>
              )}
            </div>
            <div className="text-[11px] text-red-800/80 mt-0.5">
              Parcels flagged for RPF/Engineering clearance · Click to filter dashboard
            </div>
          </div>
          <div className="text-right shrink-0 pl-4">
            <div className="font-mono text-base font-semibold text-red-700 tabular-nums">
              {metrics.encroachmentCount} plot{metrics.encroachmentCount === 1 ? '' : 's'}
            </div>
            <div className="font-mono text-[11px] text-red-800 tabular-nums">
              {formatArea(metrics.encroachmentAreaSqm)}
            </div>
          </div>
        </button>
      </div>

      {/* Charts Row 1: Zone-wise Bar Chart & Land Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Zone-wise Land Distribution */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Zone-wise Land Distribution
              </h2>
              <p className="text-[11px] text-slate-500">
                Click any zone bar to filter · {metrics.byZone.length} zones
              </p>
            </div>
            {hoveredZone && (
              <div className="rounded-md bg-[#0b1f3a] px-2.5 py-1 text-[11px] text-white font-mono tabular-nums whitespace-nowrap">
                {hoveredZone.zone}: {formatArea(hoveredZone.areaSqm)} ({hoveredZone.count})
              </div>
            )}
          </div>

          {metrics.byZone.length === 0 ? (
            <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
              No zone data matches the active filters.
            </div>
          ) : (
            <>
              <div className="flex h-52 items-end gap-2.5 border-b border-l border-slate-200 px-3 pt-4 pb-1">
                {metrics.byZone.map((z) => {
                  const hPct = Math.max((z.areaSqm / maxZoneSqm) * 100, 6);
                  const active = hoveredZone?.zone === z.zone || zoneFilter === z.zone;
                  const shortVal =
                    areaUnit === 'sqm'
                      ? `${Math.round(z.areaSqm / 1000)}k`
                      : areaUnit === 'acres'
                        ? (z.areaSqm / 4046.8564).toFixed(1)
                        : z.areaHa.toFixed(1);
                  return (
                    <button
                      type="button"
                      key={z.zone}
                      title={`Click to filter by ${z.zone} (${formatArea(z.areaSqm)})`}
                      onClick={() => {
                        setZoneFilter((prev) => (prev === z.zone ? '' : z.zone));
                        setDivisionFilter('');
                      }}
                      className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 cursor-pointer"
                      onMouseEnter={() =>
                        setHoveredZone({
                          zone: z.zone,
                          areaSqm: z.areaSqm,
                          count: z.count,
                        })
                      }
                      onMouseLeave={() => setHoveredZone(null)}
                    >
                      <span className="font-mono text-[10px] tabular-nums text-slate-500">
                        {shortVal}
                      </span>
                      <div
                        className="w-full max-w-[42px] rounded-t transition-colors"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: active ? '#2563eb' : '#0b1f3a',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2.5 px-3 pt-2">
                {metrics.byZone.map((z) => (
                  <div
                    key={z.zone}
                    className={`flex-1 text-center font-mono text-[11px] font-medium ${
                      zoneFilter === z.zone ? 'text-blue-700 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {z.zone}
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Land Status Donut */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Land Status Breakdown
              </h2>
              <p className="text-[11px] text-slate-500">
                Click any classification to filter parcels
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Full report →
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pt-3">
            <div className="relative flex items-center justify-center shrink-0">
              <svg width="160" height="160" viewBox="0 0 148 148" className="-rotate-90">
                <circle
                  cx="74"
                  cy="74"
                  r="56"
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="20"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.status}
                    cx="74"
                    cy="74"
                    r={seg.r}
                    fill="none"
                    stroke={seg.config.color}
                    strokeWidth={hoveredStatus === seg.status || statusFilter === seg.status ? 24 : 20}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    className="transition-all cursor-pointer"
                    onClick={() =>
                      setStatusFilter((prev) => (prev === seg.status ? '' : seg.status))
                    }
                    onMouseEnter={() => setHoveredStatus(seg.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                  />
                ))}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-xl font-semibold tabular-nums text-slate-900">
                  {hoveredStatus
                    ? metrics.byStatus.find((s) => s.status === hoveredStatus)?.count ?? 0
                    : metrics.totalAssets}
                </span>
                <span className="text-[10px] text-slate-500">
                  {hoveredStatus
                    ? LAND_STATUS_CONFIG[hoveredStatus].shortLabel
                    : 'Parcels'}
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2">
              {metrics.byStatus.map((item) => {
                const isSelected = statusFilter === item.status;
                const pct =
                  metrics.totalAssets > 0
                    ? Math.round((item.count / metrics.totalAssets) * 100)
                    : 0;
                return (
                  <button
                    type="button"
                    key={item.status}
                    onClick={() =>
                      setStatusFilter((prev) => (prev === item.status ? '' : item.status))
                    }
                    onMouseEnter={() => setHoveredStatus(item.status)}
                    onMouseLeave={() => setHoveredStatus(null)}
                    className={`w-full flex items-center justify-between text-xs rounded px-2 py-1 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50 font-semibold' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-slate-700 truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.config.color }}
                      />
                      <span className="truncate">{item.config.shortLabel}</span>
                    </span>
                    <span className="font-mono font-medium tabular-nums text-slate-900 whitespace-nowrap">
                      {item.count} <span className="text-slate-400 text-[11px]">({pct}%)</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Charts Row 2: Division-wise Bar Chart & Division-wise Pie Chart (Client-side aggregation from existing asset records) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Division-wise Bar Chart */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Division-wise Land Distribution — Bar Chart
              </h2>
              <p className="text-[11px] text-slate-500">
                {sortedByDivision.length} division{sortedByDivision.length === 1 ? '' : 's'} · Click a bar to filter
                {divisionFilter ? ` (Filtered: ${divisionFilter})` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDivisionMetric('area')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  divisionMetric === 'area'
                    ? 'bg-white text-[#0b1f3a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Area
              </button>
              <button
                type="button"
                onClick={() => setDivisionMetric('count')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  divisionMetric === 'count'
                    ? 'bg-white text-[#0b1f3a] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Parcels
              </button>
            </div>
          </div>

          {sortedByDivision.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
              No division records match the selected filters.
            </div>
          ) : (
            <div className="h-64 overflow-y-auto pr-1 space-y-2">
              {sortedByDivision.map((d) => {
                const rawVal = divisionMetric === 'area' ? d.areaSqm : d.count;
                const wPct = Math.max((rawVal / maxDivValue) * 100, 6);
                const sharePct =
                  divisionMetric === 'area' ? d.shareAreaPct : d.shareCountPct;
                const isSelected = divisionFilter === d.division;
                const isHovered = hoveredDivision === d.division;

                return (
                  <button
                    type="button"
                    key={d.division}
                    onClick={() =>
                      setDivisionFilter((prev) => (prev === d.division ? '' : d.division))
                    }
                    onMouseEnter={() => setHoveredDivision(d.division)}
                    onMouseLeave={() => setHoveredDivision(null)}
                    className={`w-full flex items-center gap-2.5 text-xs rounded-md px-1.5 py-1 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 ring-1 ring-blue-200'
                        : isHovered
                          ? 'bg-slate-50'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className="w-28 shrink-0 truncate text-right text-[11px] font-medium text-slate-700"
                      title={d.division}
                    >
                      {d.division}
                    </span>
                    <div className="flex-1 h-5 rounded bg-slate-100 overflow-hidden flex items-center">
                      <div
                        className="h-full rounded transition-opacity"
                        style={{
                          width: `${wPct}%`,
                          backgroundColor: d.color,
                          opacity:
                            hoveredDivision && !isHovered && !isSelected ? 0.45 : 1,
                        }}
                      />
                    </div>
                    <span className="w-28 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-700 whitespace-nowrap">
                      {divisionMetric === 'area'
                        ? formatArea(d.areaSqm)
                        : `${d.count} parcel${d.count === 1 ? '' : 's'}`}
                      <span className="text-slate-400 ml-1">
                        ({sharePct.toFixed(0)}%)
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Division-wise Pie Chart */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Division-wise Share — Pie Chart
              </h2>
              <p className="text-[11px] text-slate-500">
                Proportional {divisionMetric === 'area' ? 'registered land area' : 'parcel count'} by division
              </p>
            </div>
            <div className="flex items-center gap-2">
              {divisionFilter && (
                <button
                  type="button"
                  onClick={() => setDivisionFilter('')}
                  className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Clear filter
                </button>
              )}
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setDivisionMetric('area')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    divisionMetric === 'area'
                      ? 'bg-white text-[#0b1f3a] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  By Area
                </button>
                <button
                  type="button"
                  onClick={() => setDivisionMetric('count')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    divisionMetric === 'count'
                      ? 'bg-white text-[#0b1f3a] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  By Parcels
                </button>
              </div>
            </div>
          </div>

          {divisionPieSlices.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
              No division records available to plot.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="relative flex flex-col items-center justify-center shrink-0">
                <svg
                  width="208"
                  height="208"
                  viewBox="0 0 200 200"
                  role="img"
                  aria-label="Division-wise land distribution pie chart"
                >
                  {divisionPieSlices.map((slice) => {
                    const isSelected = divisionFilter === slice.key;
                    const isHovered = hoveredDivision === slice.key;
                    const active = isSelected || isHovered;
                    const dimmed =
                      (hoveredDivision && hoveredDivision !== slice.key) ||
                      (divisionFilter && divisionFilter !== slice.key && !hoveredDivision);

                    return (
                      <g
                        key={slice.key}
                        transform={
                          active && !slice.isFullCircle
                            ? `translate(${slice.offsetX.toFixed(2)}, ${slice.offsetY.toFixed(2)})`
                            : undefined
                        }
                        className="transition-transform duration-150"
                      >
                        {slice.isFullCircle ? (
                          <circle
                            cx="100"
                            cy="100"
                            r="84"
                            fill={slice.color}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            className={slice.isOther ? '' : 'cursor-pointer'}
                            onClick={() => {
                              if (!slice.isOther) {
                                setDivisionFilter((prev) =>
                                  prev === slice.key ? '' : slice.key
                                );
                              }
                            }}
                            onMouseEnter={() => setHoveredDivision(slice.key)}
                            onMouseLeave={() => setHoveredDivision(null)}
                          />
                        ) : (
                          <path
                            d={slice.path}
                            fill={slice.color}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            opacity={dimmed ? 0.55 : 1}
                            className={slice.isOther ? 'cursor-default' : 'cursor-pointer'}
                            onClick={() => {
                              if (!slice.isOther) {
                                setDivisionFilter((prev) =>
                                  prev === slice.key ? '' : slice.key
                                );
                              }
                            }}
                            onMouseEnter={() => setHoveredDivision(slice.key)}
                            onMouseLeave={() => setHoveredDivision(null)}
                          />
                        )}
                        {slice.pct >= 8 && (
                          <text
                            x={slice.isFullCircle ? 100 : slice.labelX}
                            y={slice.isFullCircle ? 104 : slice.labelY}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fill="#ffffff"
                            fontSize="10"
                            fontWeight="600"
                            className="pointer-events-none font-mono tabular-nums"
                          >
                            {Math.round(slice.pct)}%
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                <div className="mt-1 h-5 text-center text-[11px] font-mono tabular-nums text-slate-700">
                  {activeDivisionPieInfo ? (
                    <span>
                      <strong className="font-sans text-[#0b1f3a]">
                        {activeDivisionPieInfo.division}
                      </strong>
                      {' · '}
                      {divisionMetric === 'area'
                        ? formatArea(activeDivisionPieInfo.areaSqm)
                        : `${activeDivisionPieInfo.count} parcels`}
                      {' ('}
                      {activeDivisionPieInfo.pct.toFixed(1)}%)
                    </span>
                  ) : (
                    <span className="font-sans text-slate-400">
                      Hover or click any slice to inspect
                    </span>
                  )}
                </div>
              </div>

              <div className="flex-1 w-full max-h-56 overflow-y-auto pr-1 space-y-1.5">
                {divisionPieSlices.map((slice) => {
                  const isSelected = divisionFilter === slice.key;
                  const isHovered = hoveredDivision === slice.key;
                  return (
                    <button
                      type="button"
                      key={slice.key}
                      disabled={slice.isOther}
                      onClick={() => {
                        if (!slice.isOther) {
                          setDivisionFilter((prev) =>
                            prev === slice.key ? '' : slice.key
                          );
                        }
                      }}
                      onMouseEnter={() => setHoveredDivision(slice.key)}
                      onMouseLeave={() => setHoveredDivision(null)}
                      className={`w-full flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs transition-colors ${
                        slice.isOther ? 'cursor-default' : 'cursor-pointer'
                      } ${
                        isSelected
                          ? 'bg-blue-50 ring-1 ring-blue-200 font-semibold'
                          : isHovered
                            ? 'bg-slate-50'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="truncate text-slate-700">
                          {slice.division}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-700 whitespace-nowrap shrink-0">
                        {slice.pct.toFixed(1)}% ·{' '}
                        {divisionMetric === 'area'
                          ? formatArea(slice.areaSqm)
                          : `${slice.count}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bottom Tables: Recently Updated Records + Recent Activity Log */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Recently Updated Land Records
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('assets')}
              className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
            >
              <span>All assets</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Asset</th>
                  <th className="px-4 py-2.5 font-medium">Zone / Division</th>
                  <th className="px-4 py-2.5 font-medium text-right">Area</th>
                  <th className="px-4 py-2.5 font-medium">Boundary</th>
                  <th className="px-4 py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metrics.recentAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5">
                      <div className="font-mono font-semibold text-slate-900">
                        {asset.assetCode}
                        {asset.isDemo && (
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-slate-400">
                            · SAMPLE
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                        {asset.station} ({asset.plotNo})
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                      {asset.zone} / {asset.division}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatArea(asset.areaSqm)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {asset.boundary ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <Layers className="h-3 w-3" />
                          {asset.boundary.geometryType}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-amber-700">
                          Unmapped
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenAssetOnMap(asset.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#0b1f3a] hover:text-[#0b1f3a] cursor-pointer"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>Map</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Activity Log
            </h2>
            <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <ClipboardCheck className="h-3.5 w-3.5 text-[#0b1f3a]" />
              Audit Trail
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Entity</th>
                  <th className="px-4 py-2.5 font-medium">Summary</th>
                  <th className="px-4 py-2.5 font-medium">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activityLogs.slice(0, 6).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-[#0b1f3a] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {log.entityCode}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-[240px] truncate" title={log.summary}>
                      {log.summary}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500 whitespace-nowrap">
                      {log.actorEmail.split('@')[0]}
                    </td>
                  </tr>
                ))}
                {activityLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      No activity recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
