import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet-draw';
import {
  Crosshair,
  Download,
  Edit3,
  Layers,
  LocateFixed,
  MapPin,
  Maximize2,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BoundaryVerificationStatus,
  LAND_STATUS_CONFIG,
  LandAssetRecord,
  UserRole,
} from '../types/cris.ts';
import { SupportedGeometry, validateAndComputeGeoJson } from '../lib/geoUtils.ts';
import { exportBoundariesToGeoJSON } from '../utils/exportUtils.ts';

interface GisMapViewProps {
  assets: LandAssetRecord[];
  selectedAssetId: number | null;
  onSelectAsset: (id: number | null) => void;
  userRole: UserRole;
  isAuthenticated: boolean;
  onRequireSignIn: () => void;
  onSaveBoundary: (
    asset: LandAssetRecord,
    geojson: SupportedGeometry,
    verificationStatus: BoundaryVerificationStatus,
    surveyDate: string,
    remarks: string
  ) => Promise<void>;
  onDeleteBoundary: (asset: LandAssetRecord) => Promise<void>;
  defaultCenter?: [number, number];
  defaultZoom?: number;
}

type BasemapMode = 'OSM' | 'SATELLITE' | 'TOPO';

const BASEMAPS: Record<
  BasemapMode,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  OSM: {
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  },
  SATELLITE: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery',
    maxZoom: 19,
  },
  TOPO: {
    label: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17,
  },
};

export function GisMapView({
  assets,
  selectedAssetId,
  onSelectAsset,
  userRole,
  isAuthenticated,
  onRequireSignIn,
  onSaveBoundary,
  onDeleteBoundary,
  defaultCenter = [22.5, 79.0],
  defaultZoom = 5,
}: GisMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const railOverlayRef = useRef<L.TileLayer | null>(null);
  const parcelLayerGroupRef = useRef<L.FeatureGroup | null>(null);
  const drawLayerRef = useRef<L.FeatureGroup | null>(null);
  const activeDrawHandlerRef = useRef<{ disable: () => void } | null>(null);

  const [search, setSearch] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [quickChip, setQuickChip] = useState<'ALL' | 'MAPPED' | 'UNMAPPED' | 'RLDA' | 'WATCH'>('ALL');
  const [basemap, setBasemap] = useState<BasemapMode>('OSM');
  const [showRailOverlay, setShowRailOverlay] = useState(true);
  const [cursorCoords, setCursorCoords] = useState<[number, number] | null>(null);
  const [coordJumpOpen, setCoordJumpOpen] = useState(false);
  const [coordInput, setCoordInput] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);

  // Drawing / Editing states
  const [drawMode, setDrawMode] = useState<'IDLE' | 'DRAWING' | 'EDITING'>('IDLE');
  const [pendingGeometry, setPendingGeometry] = useState<SupportedGeometry | null>(null);
  const [surveyDate, setSurveyDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [verificationStatus, setVerificationStatus] =
    useState<BoundaryVerificationStatus>('VERIFIED');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const canModify = isAuthenticated && (userRole === 'ADMIN' || userRole === 'OFFICER');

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
    return assets.filter((a) => {
      if (zoneFilter && a.zone !== zoneFilter) return false;
      if (divisionFilter && a.division !== divisionFilter) return false;
      if (stateFilter && a.state !== stateFilter) return false;
      if (statusFilter && a.landStatus !== statusFilter) return false;
      if (quickChip === 'MAPPED' && !a.boundary) return false;
      if (quickChip === 'UNMAPPED' && a.boundary) return false;
      if (quickChip === 'RLDA' && !(a.landStatus === 'VACANT' && a.areaSqm >= 4046.8564)) {
        return false;
      }
      if (
        quickChip === 'WATCH' &&
        a.landStatus !== 'ENCROACHED' &&
        a.landStatus !== 'UNDER_LITIGATION'
      ) {
        return false;
      }
      if (q) {
        const matches =
          a.assetCode.toLowerCase().includes(q) ||
          a.plotNo.toLowerCase().includes(q) ||
          a.station.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.zone.toLowerCase().includes(q) ||
          a.division.toLowerCase().includes(q) ||
          a.district.toLowerCase().includes(q) ||
          a.state.toLowerCase().includes(q) ||
          a.landUse.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [assets, search, zoneFilter, divisionFilter, stateFilter, statusFilter, quickChip]);

  const selectedAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? null,
    [assets, selectedAssetId]
  );

  // Sync side panel fields when selected asset changes
  useEffect(() => {
    if (selectedAsset?.boundary) {
      setSurveyDate(
        selectedAsset.boundary.surveyDate || new Date().toISOString().slice(0, 10)
      );
      setVerificationStatus(selectedAsset.boundary.verificationStatus);
      setRemarks(selectedAsset.boundary.remarks || '');
    } else {
      setSurveyDate(new Date().toISOString().slice(0, 10));
      setVerificationStatus('VERIFIED');
      setRemarks('');
    }
    setPendingGeometry(null);
    setMapError(null);
    if (drawMode !== 'IDLE') {
      cancelDrawing();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAssetId]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: defaultCenter,
      zoom: defaultZoom,
      zoomControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);

    const tile = L.tileLayer(BASEMAPS.OSM.url, {
      attribution: BASEMAPS.OSM.attribution,
      maxZoom: BASEMAPS.OSM.maxZoom,
    }).addTo(map);

    const parcelGroup = new L.FeatureGroup().addTo(map);
    const drawGroup = new L.FeatureGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords([
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
      ]);
    });

    // Listen to Leaflet Draw CREATED event
    const LAny = L as unknown as {
      Draw: {
        Event: { CREATED: string; EDITED: string };
      };
    };

    map.on(LAny.Draw.Event.CREATED, (event: L.LeafletEvent) => {
      const layer = (event as unknown as { layer: L.Polygon }).layer;
      drawGroup.clearLayers();
      drawGroup.addLayer(layer);
      const geojson = layer.toGeoJSON();
      const validation = validateAndComputeGeoJson(geojson);
      if (validation.valid && validation.geometry) {
        setPendingGeometry(validation.geometry);
        setMapError(null);
      } else {
        setMapError(validation.error || 'Invalid drawn polygon.');
      }
      setDrawMode('EDITING');
      activeDrawHandlerRef.current = null;
    });

    mapRef.current = map;
    tileLayerRef.current = tile;
    parcelLayerGroupRef.current = parcelGroup;
    drawLayerRef.current = drawGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      railOverlayRef.current = null;
      parcelLayerGroupRef.current = null;
      drawLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap tiles dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = BASEMAPS[basemap];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [basemap]);

  // Toggle live Indian Railways track corridor overlay (OpenRailwayMap)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (railOverlayRef.current) {
      map.removeLayer(railOverlayRef.current);
      railOverlayRef.current = null;
    }
    if (showRailOverlay) {
      railOverlayRef.current = L.tileLayer(
        'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
        {
          attribution: '&copy; OpenRailwayMap',
          maxZoom: 19,
          opacity: 0.78,
        }
      ).addTo(map);
    }
  }, [showRailOverlay]);

  // Render filtered parcels onto Leaflet map
  useEffect(() => {
    const map = mapRef.current;
    const group = parcelLayerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    filteredAssets.forEach((asset) => {
      const cfg = LAND_STATUS_CONFIG[asset.landStatus];
      const isSelected = asset.id === selectedAssetId;

      if (asset.boundary?.geojson) {
        try {
          const geoLayer = L.geoJSON(asset.boundary.geojson as GeoJSON.GeoJsonObject, {
            style: () => ({
              color: isSelected ? '#0f2342' : cfg.color,
              weight: isSelected ? 3.5 : 2,
              opacity: 1,
              fillColor: cfg.color,
              fillOpacity: isSelected ? 0.52 : cfg.fillOpacity,
              dashArray:
                asset.boundary?.verificationStatus === 'PENDING' ? '6 4' : undefined,
            }),
          });

          geoLayer.on('click', () => {
            onSelectAsset(asset.id);
            const bounds = geoLayer.getBounds();
            if (bounds.isValid()) {
              map.fitBounds(bounds, { padding: [70, 70], maxZoom: 16 });
            }
          });

          geoLayer.bindTooltip(
            `<div style="font-family: monospace; font-size: 11px;">
              <strong>${asset.assetCode}</strong> (${asset.plotNo})<br/>
              <span>${asset.station} · ${cfg.shortLabel}</span><br/>
              <span>${(asset.boundary.calculatedAreaSqm / 10000).toFixed(2)} ha (${asset.boundary.geometryType})</span>
            </div>`,
            { sticky: true }
          );

          group.addLayer(geoLayer);
        } catch {
          // Gracefully skip invalid geometry and place centroid pin instead
          const fallbackPin = L.circleMarker([asset.latitude, asset.longitude], {
            radius: 6,
            color: '#dc2626',
            fillColor: '#fca5a5',
            fillOpacity: 0.9,
            weight: 2,
          });
          fallbackPin.on('click', () => onSelectAsset(asset.id));
          group.addLayer(fallbackPin);
        }
      } else {
        // Unmapped asset: show clean dashed circle marker at station coordinates
        const unmappedMarker = L.circleMarker([asset.latitude, asset.longitude], {
          radius: isSelected ? 8 : 6,
          color: '#0f2342',
          fillColor: '#f59e0b',
          fillOpacity: 0.85,
          weight: isSelected ? 3 : 1.5,
          dashArray: '3 3',
        });
        unmappedMarker.bindTooltip(
          `<div style="font-family: monospace; font-size: 11px;">
            <strong>${asset.assetCode}</strong> · UNMAPPED<br/>
            <span>${asset.station}</span>
          </div>`,
          { sticky: true }
        );
        unmappedMarker.on('click', () => {
          onSelectAsset(asset.id);
          map.setView([asset.latitude, asset.longitude], 15);
        });
        group.addLayer(unmappedMarker);
      }
    });
  }, [filteredAssets, selectedAssetId, onSelectAsset]);

  // Auto-fit all boundaries on initial load or when clicking Fit All
  const fitAllBoundaries = () => {
    const map = mapRef.current;
    const group = parcelLayerGroupRef.current;
    if (!map || !group) return;
    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    } else {
      map.setView(defaultCenter, defaultZoom);
    }
  };

  useEffect(() => {
    if (selectedAssetId !== null) {
      const target = assets.find((a) => a.id === selectedAssetId);
      const map = mapRef.current;
      if (target && map) {
        if (target.boundary?.geojson) {
          try {
            const tempLayer = L.geoJSON(
              target.boundary.geojson as GeoJSON.GeoJsonObject
            );
            const b = tempLayer.getBounds();
            if (b.isValid()) {
              map.fitBounds(b, { padding: [80, 80], maxZoom: 16 });
              return;
            }
          } catch {
            // fallback to centroid
          }
        }
        map.setView([target.latitude, target.longitude], 15);
      }
    } else {
      const timer = setTimeout(fitAllBoundaries, 120);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAssetId]);

  const cancelDrawing = () => {
    if (activeDrawHandlerRef.current) {
      try {
        activeDrawHandlerRef.current.disable();
      } catch {
        // ignore
      }
      activeDrawHandlerRef.current = null;
    }
    drawLayerRef.current?.clearLayers();
    setDrawMode('IDLE');
    setPendingGeometry(null);
    setMapError(null);
  };

  const startDrawPolygon = () => {
    if (!canModify) {
      onRequireSignIn();
      return;
    }
    if (!selectedAsset || !mapRef.current) return;

    cancelDrawing();
    mapRef.current.setView([selectedAsset.latitude, selectedAsset.longitude], 16);

    const LAny = L as unknown as {
      Draw: {
        Polygon: new (
          map: L.Map,
          options?: Record<string, unknown>
        ) => { enable: () => void; disable: () => void };
      };
    };

    const handler = new LAny.Draw.Polygon(mapRef.current, {
      allowIntersection: false,
      showArea: true,
      shapeOptions: {
        color: '#0f2342',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 0.35,
      },
    });
    handler.enable();
    activeDrawHandlerRef.current = handler;
    setDrawMode('DRAWING');
    setMapError(null);
  };

  const handleSaveDrawnBoundary = async () => {
    if (!selectedAsset || !pendingGeometry) return;
    setSaving(true);
    setMapError(null);
    try {
      await onSaveBoundary(
        selectedAsset,
        pendingGeometry,
        verificationStatus,
        surveyDate,
        remarks
      );
      cancelDrawing();
    } catch (err: unknown) {
      setMapError(
        err instanceof Error ? err.message : 'Failed to save boundary.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSelectedBoundary = async () => {
    if (!selectedAsset?.boundary) return;
    if (!canModify) {
      onRequireSignIn();
      return;
    }
    setSaving(true);
    setMapError(null);
    try {
      await onDeleteBoundary(selectedAsset);
      cancelDrawing();
    } catch (err: unknown) {
      setMapError(
        err instanceof Error ? err.message : 'Failed to delete boundary.'
      );
    } finally {
      setSaving(false);
    }
  };

  const mappedCount = filteredAssets.filter((a) => a.boundary !== null).length;

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[580px] rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
      {/* Left Filter & Parcel List Sidebar */}
      <div className="w-80 shrink-0 border-r border-slate-200 flex flex-col bg-white">
        <div className="border-b border-slate-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Railway Parcels
              </h2>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                {mappedCount}/{filteredAssets.length} mapped
              </p>
            </div>
            {(zoneFilter || divisionFilter || stateFilter || statusFilter || search || quickChip !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setZoneFilter('');
                  setDivisionFilter('');
                  setStateFilter('');
                  setStatusFilter('');
                  setQuickChip('ALL');
                }}
                className="flex items-center gap-1 text-[11px] text-[#0f2342] hover:underline cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, plot, station, district..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs text-slate-900 outline-none focus:border-[#0f2342] focus:bg-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear map search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                ['ALL', 'All'],
                ['MAPPED', 'Mapped'],
                ['UNMAPPED', 'Unmapped'],
                ['RLDA', 'RLDA ≥1ac'],
                ['WATCH', 'Watch'],
              ] as const
            ).map(([chipId, chipLabel]) => (
              <button
                key={chipId}
                type="button"
                onClick={() => setQuickChip(chipId)}
                className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                  quickChip === chipId
                    ? 'bg-[#0b1f3a] text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {chipLabel}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={zoneFilter}
              onChange={(e) => {
                setZoneFilter(e.target.value);
                setDivisionFilter('');
              }}
              aria-label="Filter map by zone"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-[#0f2342]"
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
              aria-label="Filter map by division"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-[#0f2342]"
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
              aria-label="Filter map by state"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-[#0f2342]"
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
              aria-label="Filter map by status"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-[#0f2342]"
            >
              <option value="">All Statuses</option>
              {Object.entries(LAND_STATUS_CONFIG).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scrollable Parcel List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredAssets.map((asset) => {
            const cfg = LAND_STATUS_CONFIG[asset.landStatus];
            const active = asset.id === selectedAssetId;
            return (
              <button
                key={asset.id}
                type="button"
                onClick={() => onSelectAsset(asset.id)}
                className={`w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50/90'
                    : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-900">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cfg.color }}
                    />
                    {asset.assetCode}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {asset.boundary ? asset.boundary.geometryType : 'UNMAPPED'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 truncate">
                  {asset.plotNo} · {asset.station} · {asset.state}
                </div>
              </button>
            );
          })}
          {filteredAssets.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">
              No parcels match the current filters.
            </div>
          )}
        </div>
      </div>

      {/* Main Map Canvas */}
      <div className="relative flex-1 bg-slate-100">
        <div ref={mapContainerRef} className="h-full w-full" />

        {/* Floating Top-Left Toolbar */}
        <div className="pointer-events-none absolute left-3 top-3 z-[400] flex flex-wrap items-center gap-2">
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur-xs">
            {(Object.keys(BASEMAPS) as BasemapMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBasemap(mode)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  basemap === mode
                    ? 'bg-[#0f2342] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {BASEMAPS[mode].label}
              </button>
            ))}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur-xs">
            <button
              type="button"
              onClick={() => setShowRailOverlay((v) => !v)}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                showRailOverlay
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Rail Tracks</span>
            </button>
            <button
              type="button"
              onClick={fitAllBoundaries}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#0f2342]" />
              <span>Fit All</span>
            </button>
            <button
              type="button"
              onClick={() => exportBoundariesToGeoJSON(filteredAssets)}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#0f2342]" />
              <span>Export GeoJSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCoordJumpOpen((v) => !v);
                setCoordError(null);
              }}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                coordJumpOpen
                  ? 'bg-[#0f2342] text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span>Go to Coords</span>
            </button>
          </div>

          {coordJumpOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parts = coordInput
                  .split(/[,\s]+/)
                  .map((p) => p.trim())
                  .filter(Boolean);
                if (parts.length !== 2) {
                  setCoordError('Enter lat, lng (e.g. 28.6419, 77.2194)');
                  return;
                }
                const lat = Number(parts[0]);
                const lng = Number(parts[1]);
                if (
                  !Number.isFinite(lat) ||
                  !Number.isFinite(lng) ||
                  lat < -90 ||
                  lat > 90 ||
                  lng < -180 ||
                  lng > 180
                ) {
                  setCoordError('Coordinates out of valid WGS84 range.');
                  return;
                }
                setCoordError(null);
                mapRef.current?.setView([lat, lng], 16);
                setCoordJumpOpen(false);
              }}
              className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 p-1.5 shadow-md backdrop-blur-xs"
            >
              <input
                type="text"
                value={coordInput}
                onChange={(e) => setCoordInput(e.target.value)}
                placeholder="28.6419, 77.2194"
                aria-label="Latitude and Longitude"
                className="w-36 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
              <button
                type="submit"
                className="rounded bg-[#0f2342] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#173563] cursor-pointer"
              >
                Fly
              </button>
              {coordError && (
                <span className="text-[10px] text-red-600 px-1">{coordError}</span>
              )}
            </form>
          )}
        </div>

        {/* Drawing Active Banner */}
        {drawMode === 'DRAWING' && (
          <div className="absolute left-1/2 top-14 z-[400] -translate-x-1/2 rounded-lg border border-blue-200 bg-[#0f2342] px-4 py-2 text-xs text-white shadow-lg flex items-center gap-3">
            <span>
              Click on the map to place polygon vertices for{' '}
              <strong className="font-mono">{selectedAsset?.assetCode}</strong>.
              Double-click or click the first point to finish.
            </span>
            <button
              type="button"
              onClick={cancelDrawing}
              className="rounded bg-white/15 px-2 py-0.5 text-[11px] hover:bg-white/25 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Bottom-Left Interactive Map Legend */}
        <div className="pointer-events-auto absolute bottom-3 left-3 z-[400] rounded-lg border border-slate-200 bg-white/95 p-3 shadow-md backdrop-blur-xs min-w-[195px]">
          <div className="text-[10px] font-semibold tracking-wider uppercase text-slate-500 mb-2">
            Land Status (Click to filter)
          </div>
          <div className="space-y-1 text-[11px]">
            {Object.entries(LAND_STATUS_CONFIG).map(([key, cfg]) => {
              const count = filteredAssets.filter((a) => a.landStatus === key).length;
              const active = statusFilter === key;
              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setStatusFilter((prev) => (prev === key ? '' : key))}
                  className={`w-full flex items-center justify-between gap-3 rounded px-1.5 py-0.5 text-left transition-colors cursor-pointer ${
                    active ? 'bg-blue-50 font-semibold text-[#0b1f3a]' : 'hover:bg-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2 text-slate-700">
                    <span
                      className="h-2.5 w-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cfg.color }}
                    />
                    <span>{cfg.shortLabel}</span>
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between">
            <span>WGS84 [Lat, Lng]</span>
            {cursorCoords && (
              <span className="font-mono tabular-nums text-slate-700">
                {cursorCoords[0]}, {cursorCoords[1]}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Parcel & Boundary Side Panel */}
      {selectedAsset && (
        <div className="w-80 shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-y-auto">
          <div className="flex items-start justify-between border-b border-slate-200 p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-[#0f2342]">
                  {selectedAsset.assetCode}
                </span>
                {selectedAsset.isDemo && (
                  <span className="text-[10px] font-medium text-slate-500">
                    DEMO DATA
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">{selectedAsset.title}</p>
            </div>
            <button
              type="button"
              onClick={() => onSelectAsset(null)}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Close boundary details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 space-y-4 text-xs flex-1">
            {/* Asset Metadata */}
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div>
                <div className="text-[10px] text-slate-500">Plot Number</div>
                <div className="font-mono font-medium text-slate-900">
                  {selectedAsset.plotNo}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Status</div>
                <div className="font-medium text-slate-900">
                  {LAND_STATUS_CONFIG[selectedAsset.landStatus].shortLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Zone / Division</div>
                <div className="text-slate-900">
                  {selectedAsset.zone} / {selectedAsset.division}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Station</div>
                <div className="text-slate-900">{selectedAsset.station}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">State / District</div>
                <div className="text-slate-900">
                  {selectedAsset.state}, {selectedAsset.district}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Registered Area</div>
                <div className="font-mono text-slate-900 tabular-nums">
                  {(selectedAsset.areaSqm / 10000).toFixed(2)} ha
                </div>
              </div>
            </div>

            {/* Boundary Details */}
            {selectedAsset.boundary && drawMode === 'IDLE' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-[#0f2342]" />
                    Mapped Boundary
                  </span>
                  <span className="font-mono text-[11px] font-medium text-emerald-700">
                    {selectedAsset.boundary.verificationStatus}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3">
                  <div>
                    <div className="text-[10px] text-slate-500">Geometry</div>
                    <div className="font-mono font-medium text-slate-900">
                      {selectedAsset.boundary.geometryType}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Vertices</div>
                    <div className="font-mono font-medium text-slate-900 tabular-nums">
                      {selectedAsset.boundary.vertexCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Computed Area</div>
                    <div className="font-mono font-medium text-slate-900 tabular-nums">
                      {(selectedAsset.boundary.calculatedAreaSqm / 10000).toFixed(2)} ha
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Perimeter</div>
                    <div className="font-mono font-medium text-slate-900 tabular-nums">
                      {Math.round(selectedAsset.boundary.perimeterMeters)} m
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[10px] text-slate-500">Centroid (WGS84)</div>
                    <div className="font-mono text-[11px] text-slate-800 tabular-nums">
                      {selectedAsset.boundary.centroidLng},{' '}
                      {selectedAsset.boundary.centroidLat}
                    </div>
                  </div>
                  {selectedAsset.boundary.surveyDate && (
                    <div className="col-span-2">
                      <div className="text-[10px] text-slate-500">Survey Date</div>
                      <div className="font-mono text-slate-800">
                        {selectedAsset.boundary.surveyDate}
                      </div>
                    </div>
                  )}
                  {selectedAsset.boundary.remarks && (
                    <div className="col-span-2">
                      <div className="text-[10px] text-slate-500">Remarks</div>
                      <div className="text-slate-700">
                        {selectedAsset.boundary.remarks}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={startDrawPolygon}
                    className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[#0f2342] px-3 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Redraw Polygon</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedBoundary}
                    disabled={saving}
                    title="Delete boundary"
                    className="flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : drawMode !== 'IDLE' ? (
              <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                <div className="font-semibold text-[#0f2342] flex items-center gap-1.5">
                  <Edit3 className="h-3.5 w-3.5" />
                  {pendingGeometry
                    ? 'Polygon Ready to Save'
                    : 'Draw Polygon on Map'}
                </div>

                {pendingGeometry && (
                  <>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Verification Status
                      </label>
                      <select
                        value={verificationStatus}
                        onChange={(e) =>
                          setVerificationStatus(
                            e.target.value as BoundaryVerificationStatus
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="VERIFIED">VERIFIED</option>
                        <option value="PENDING">PENDING</option>
                        <option value="DRAFT">DRAFT</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Survey Date
                      </label>
                      <input
                        type="date"
                        value={surveyDate}
                        onChange={(e) => setSurveyDate(e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Survey Remarks
                      </label>
                      <textarea
                        rows={2}
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="DGPS survey reference or perimeter note..."
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleSaveDrawnBoundary}
                        className="flex-1 rounded-lg bg-[#0f2342] px-3 py-2 text-xs font-medium text-white hover:bg-[#173563] disabled:opacity-60 cursor-pointer"
                      >
                        {saving ? 'Saving...' : 'Save Boundary'}
                      </button>
                      <button
                        type="button"
                        onClick={cancelDrawing}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}

                {mapError && (
                  <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded p-2">
                    {mapError}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/70 p-4 text-center space-y-2.5">
                <MapPin className="mx-auto h-5 w-5 text-amber-600" />
                <div className="font-medium text-slate-800">
                  No GIS Boundary Mapped
                </div>
                <p className="text-[11px] text-slate-600">
                  This land parcel currently has station point coordinates only.
                  Draw a polygon boundary directly on the map.
                </p>
                <button
                  type="button"
                  onClick={startDrawPolygon}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2342] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173563] cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>Draw Boundary on Map</span>
                </button>
              </div>
            )}

            {mapError && drawMode === 'IDLE' && (
              <div className="rounded border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-700">
                {mapError}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
