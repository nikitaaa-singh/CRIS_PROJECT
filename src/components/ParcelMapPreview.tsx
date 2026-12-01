import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LAND_STATUS_CONFIG, LandAssetRecord } from '../types/cris.ts';

interface ParcelMapPreviewProps {
  assets: LandAssetRecord[];
  selectedAssetId?: number | null;
  onSelectAsset?: (assetId: number) => void;
  heightClass?: string;
}

export function ParcelMapPreview({
  assets,
  selectedAssetId = null,
  onSelectAsset,
  heightClass = 'h-72',
}: ParcelMapPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.FeatureGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.5, 79.0],
      zoom: 5,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.featureGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 100);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    let selectedGeoLayer: L.GeoJSON | null = null;
    let selectedMarker: L.CircleMarker | null = null;

    assets.forEach((asset) => {
      const cfg = LAND_STATUS_CONFIG[asset.landStatus];
      const isSelected = asset.id === selectedAssetId;

      if (asset.boundary?.geojson) {
        const layer = L.geoJSON(
          {
            type: 'Feature',
            properties: { id: asset.id },
            geometry: asset.boundary.geojson,
          } as GeoJSON.Feature,
          {
            style: {
              color: isSelected ? '#0b1f3a' : cfg.color,
              weight: isSelected ? 3 : 2,
              fillColor: cfg.color,
              fillOpacity: isSelected ? 0.45 : cfg.fillOpacity,
            },
          }
        );

        const tip = document.createElement('div');
        const codeEl = document.createElement('strong');
        codeEl.textContent = asset.assetCode;
        tip.appendChild(codeEl);
        tip.appendChild(document.createTextNode(` · ${asset.station} (${asset.plotNo})`));
        layer.bindTooltip(tip, { sticky: true });
        layer.on('click', () => onSelectAsset?.(asset.id));
        layer.addTo(group);
        if (isSelected) selectedGeoLayer = layer;
      } else {
        const marker = L.circleMarker([asset.latitude, asset.longitude], {
          radius: isSelected ? 9 : 6,
          color: isSelected ? '#2563eb' : '#0b1f3a',
          weight: isSelected ? 3 : 1.5,
          fillColor: cfg.color,
          fillOpacity: 0.85,
        });
        const tip = document.createElement('div');
        const codeEl = document.createElement('strong');
        codeEl.textContent = asset.assetCode;
        tip.appendChild(codeEl);
        tip.appendChild(document.createTextNode(` · ${asset.station} (Point)`));
        marker.bindTooltip(tip, { direction: 'top' });
        marker.on('click', () => onSelectAsset?.(asset.id));
        marker.addTo(group);
        if (isSelected) selectedMarker = marker;
      }
    });

    if (selectedGeoLayer) {
      const b = (selectedGeoLayer as L.GeoJSON).getBounds();
      if (b.isValid()) {
        map.fitBounds(b, { padding: [32, 32], maxZoom: 16 });
        return;
      }
    }

    if (selectedMarker) {
      map.setView((selectedMarker as L.CircleMarker).getLatLng(), 14);
      return;
    }

    const bounds = group.getBounds();
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 15 });
    }
  }, [assets, selectedAssetId, onSelectAsset]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-lg overflow-hidden border border-slate-200 z-0`}
    />
  );
}
