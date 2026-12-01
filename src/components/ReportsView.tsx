import { useMemo, useState } from 'react';
import { Download, Printer, Search, X } from 'lucide-react';
import {
  LAND_STATUS_CONFIG,
  LandAssetRecord,
  LandStatus,
  SurveyRecord,
} from '../types/cris.ts';
import { exportReportRowsToCSV } from '../utils/exportUtils.ts';

interface ReportsViewProps {
  assets: LandAssetRecord[];
  surveys: SurveyRecord[];
}

type ReportTab = 'zone' | 'division' | 'status' | 'mapping' | 'surveys';

export function ReportsView({ assets, surveys }: ReportsViewProps) {
  const [activeReport, setActiveReport] = useState<ReportTab>('zone');
  const [search, setSearch] = useState('');

  const zoneRows = useMemo(() => {
    const map = new Map<
      string,
      { count: number; mapped: number; areaHa: number; encroachedHa: number }
    >();
    assets.forEach((a) => {
      const prev = map.get(a.zone) ?? {
        count: 0,
        mapped: 0,
        areaHa: 0,
        encroachedHa: 0,
      };
      map.set(a.zone, {
        count: prev.count + 1,
        mapped: prev.mapped + (a.boundary ? 1 : 0),
        areaHa: prev.areaHa + a.areaSqm / 10000,
        encroachedHa:
          prev.encroachedHa +
          (a.landStatus === 'ENCROACHED' ? a.areaSqm / 10000 : 0),
      });
    });
    return Array.from(map.entries())
      .map(([zone, v]) => ({
        zone,
        count: v.count,
        mapped: v.mapped,
        unmapped: v.count - v.mapped,
        areaHa: Number(v.areaHa.toFixed(2)),
        encroachedHa: Number(v.encroachedHa.toFixed(2)),
      }))
      .sort((a, b) => b.areaHa - a.areaHa);
  }, [assets]);

  const divisionRows = useMemo(() => {
    const map = new Map<
      string,
      { zone: string; state: string; count: number; mapped: number; areaHa: number }
    >();
    assets.forEach((a) => {
      const prev = map.get(a.division) ?? {
        zone: a.zone,
        state: a.state,
        count: 0,
        mapped: 0,
        areaHa: 0,
      };
      map.set(a.division, {
        zone: a.zone,
        state: a.state,
        count: prev.count + 1,
        mapped: prev.mapped + (a.boundary ? 1 : 0),
        areaHa: prev.areaHa + a.areaSqm / 10000,
      });
    });
    return Array.from(map.entries())
      .map(([division, v]) => ({
        division,
        zone: v.zone,
        state: v.state,
        count: v.count,
        mapped: v.mapped,
        areaHa: Number(v.areaHa.toFixed(2)),
      }))
      .sort((a, b) => b.areaHa - a.areaHa);
  }, [assets]);

  const statusRows = useMemo(() => {
    return (Object.keys(LAND_STATUS_CONFIG) as LandStatus[]).map((status) => {
      const list = assets.filter((a) => a.landStatus === status);
      const areaHa = list.reduce((s, a) => s + a.areaSqm, 0) / 10000;
      const mapped = list.filter((a) => a.boundary !== null).length;
      return {
        status,
        label: LAND_STATUS_CONFIG[status].label,
        count: list.length,
        mapped,
        unmapped: list.length - mapped,
        areaHa: Number(areaHa.toFixed(2)),
      };
    });
  }, [assets]);

  const q = search.trim().toLowerCase();

  const filteredZoneRows = useMemo(
    () => (q ? zoneRows.filter((r) => r.zone.toLowerCase().includes(q)) : zoneRows),
    [zoneRows, q]
  );

  const filteredDivisionRows = useMemo(
    () =>
      q
        ? divisionRows.filter(
            (r) =>
              r.division.toLowerCase().includes(q) ||
              r.zone.toLowerCase().includes(q) ||
              r.state.toLowerCase().includes(q)
          )
        : divisionRows,
    [divisionRows, q]
  );

  const filteredStatusRows = useMemo(
    () =>
      q
        ? statusRows.filter(
            (r) => r.label.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)
          )
        : statusRows,
    [statusRows, q]
  );

  const filteredMappingAssets = useMemo(
    () =>
      q
        ? assets.filter(
            (a) =>
              a.assetCode.toLowerCase().includes(q) ||
              a.zone.toLowerCase().includes(q) ||
              a.division.toLowerCase().includes(q) ||
              a.station.toLowerCase().includes(q) ||
              (a.boundary ? 'mapped' : 'unmapped').includes(q)
          )
        : assets,
    [assets, q]
  );

  const filteredSurveys = useMemo(
    () =>
      q
        ? surveys.filter(
            (s) =>
              s.surveyCode.toLowerCase().includes(q) ||
              (s.assetCode ?? '').toLowerCase().includes(q) ||
              s.surveyType.toLowerCase().includes(q) ||
              s.surveyorName.toLowerCase().includes(q) ||
              s.status.toLowerCase().includes(q)
          )
        : surveys,
    [surveys, q]
  );

  const handleExportCurrentCsv = () => {
    if (activeReport === 'zone') {
      exportReportRowsToCSV(
        ['Zone', 'Total Assets', 'Mapped', 'Unmapped', 'Total Area (ha)', 'Encroached Area (ha)'],
        filteredZoneRows.map((r) => [
          r.zone,
          r.count,
          r.mapped,
          r.unmapped,
          r.areaHa,
          r.encroachedHa,
        ]),
        'cris-zone-wise-report.csv'
      );
    } else if (activeReport === 'division') {
      exportReportRowsToCSV(
        ['Division', 'Zone', 'State', 'Total Assets', 'Mapped', 'Total Area (ha)'],
        filteredDivisionRows.map((r) => [
          r.division,
          r.zone,
          r.state,
          r.count,
          r.mapped,
          r.areaHa,
        ]),
        'cris-division-wise-report.csv'
      );
    } else if (activeReport === 'status') {
      exportReportRowsToCSV(
        ['Status', 'Parcels', 'Mapped', 'Unmapped', 'Total Area (ha)'],
        filteredStatusRows.map((r) => [r.label, r.count, r.mapped, r.unmapped, r.areaHa]),
        'cris-land-status-report.csv'
      );
    } else if (activeReport === 'mapping') {
      exportReportRowsToCSV(
        ['Asset Code', 'Plot No', 'Zone', 'Division', 'Station', 'Mapping Status', 'Geometry Type', 'Area (ha)'],
        filteredMappingAssets.map((a) => [
          a.assetCode,
          a.plotNo,
          a.zone,
          a.division,
          a.station,
          a.boundary ? 'MAPPED' : 'UNMAPPED',
          a.boundary?.geometryType ?? 'NONE',
          Number((a.areaSqm / 10000).toFixed(2)),
        ]),
        'cris-mapped-unmapped-report.csv'
      );
    } else {
      exportReportRowsToCSV(
        ['Survey Code', 'Asset Code', 'Type', 'Surveyor', 'Date', 'Status', 'Remarks'],
        filteredSurveys.map((s) => [
          s.surveyCode,
          s.assetCode ?? s.landAssetId,
          s.surveyType,
          s.surveyorName,
          s.surveyDate,
          s.status,
          s.remarks,
        ]),
        'cris-survey-report.csv'
      );
    }
  };

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'zone', label: 'Zone-wise' },
    { id: 'division', label: 'Division-wise' },
    { id: 'status', label: 'Land Status' },
    { id: 'mapping', label: 'Mapped / Unmapped' },
    { id: 'surveys', label: 'Surveys' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Management & GIS Compliance Reports
          </h2>
          <p className="text-xs text-slate-500">
            Export zone, division, status, boundary mapping coverage, and survey summaries.
          </p>
        </div>

        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCurrentCsv}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#0f2342]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg bg-[#0f2342] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {/* Report Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 w-fit">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveReport(t.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                activeReport === t.id
                  ? 'bg-[#0f2342] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[230px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter report rows..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 py-2 text-xs text-slate-900 outline-none focus:border-[#0f2342]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear report search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Report Content Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          {activeReport === 'zone' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Railway Zone</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Assets</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapped</th>
                  <th className="px-4 py-3 font-semibold text-right">Unmapped</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Area (ha)</th>
                  <th className="px-4 py-3 font-semibold text-right">Encroached (ha)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredZoneRows.map((r) => (
                  <tr key={r.zone} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0f2342]">{r.zone}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.count}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{r.mapped}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">{r.unmapped}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.areaHa.toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-red-700">{r.encroachedHa.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeReport === 'division' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Division</th>
                  <th className="px-4 py-3 font-semibold">Zone</th>
                  <th className="px-4 py-3 font-semibold">State</th>
                  <th className="px-4 py-3 font-semibold text-right">Assets</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapped</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Area (ha)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDivisionRows.map((r) => (
                  <tr key={r.division} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.division}</td>
                    <td className="px-4 py-3 font-mono text-[#0f2342]">{r.zone}</td>
                    <td className="px-4 py-3 text-slate-600">{r.state}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.count}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{r.mapped}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.areaHa.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeReport === 'status' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Land Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Parcels</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapped</th>
                  <th className="px-4 py-3 font-semibold text-right">Unmapped</th>
                  <th className="px-4 py-3 font-semibold text-right">Area (ha)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStatusRows.map((r) => (
                  <tr key={r.status} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{r.label}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.count}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">{r.mapped}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">{r.unmapped}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{r.areaHa.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeReport === 'mapping' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Asset Code</th>
                  <th className="px-4 py-3 font-semibold">Zone / Division</th>
                  <th className="px-4 py-3 font-semibold">Station</th>
                  <th className="px-4 py-3 font-semibold">Mapping Coverage</th>
                  <th className="px-4 py-3 font-semibold">Geometry</th>
                  <th className="px-4 py-3 font-semibold text-right">Area (ha)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMappingAssets.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0f2342]">{a.assetCode}</td>
                    <td className="px-4 py-3">{a.zone} / {a.division}</td>
                    <td className="px-4 py-3">{a.station}</td>
                    <td className="px-4 py-3 font-mono font-semibold">
                      <span className={a.boundary ? 'text-emerald-700' : 'text-amber-700'}>
                        {a.boundary ? 'MAPPED' : 'UNMAPPED'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {a.boundary?.geometryType ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {(a.areaSqm / 10000).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeReport === 'surveys' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Survey Code</th>
                  <th className="px-4 py-3 font-semibold">Asset</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Surveyor</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSurveys.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0f2342]">{s.surveyCode}</td>
                    <td className="px-4 py-3 font-mono">{s.assetCode ?? s.landAssetId}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">{s.surveyType}</td>
                    <td className="px-4 py-3">{s.surveyorName}</td>
                    <td className="px-4 py-3 font-mono">{s.surveyDate}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{s.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
