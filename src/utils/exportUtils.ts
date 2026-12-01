import { LAND_STATUS_CONFIG, LandAssetRecord } from '../types/cris.ts';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAssetsToCSV(
  assets: LandAssetRecord[],
  filename = 'cris-railway-land-assets.csv'
) {
  const headers = [
    'Asset Code',
    'Plot Number',
    'Title',
    'Zone',
    'Division',
    'Station',
    'State',
    'District',
    'Village',
    'Land Status',
    'Registered Area (sqm)',
    'Registered Area (ha)',
    'Boundary Geometry',
    'Boundary Area (sqm)',
    'Perimeter (m)',
    'Centroid Lat',
    'Centroid Lng',
    'Verification Status',
    'Survey Date',
    'Ownership Details',
    'Demo Flag',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = assets.map((a) => [
    a.assetCode,
    a.plotNo,
    a.title,
    a.zone,
    a.division,
    a.station,
    a.state,
    a.district,
    a.village,
    LAND_STATUS_CONFIG[a.landStatus].label,
    a.areaSqm,
    (a.areaSqm / 10000).toFixed(4),
    a.boundary ? a.boundary.geometryType : 'UNMAPPED',
    a.boundary ? a.boundary.calculatedAreaSqm : 0,
    a.boundary ? a.boundary.perimeterMeters : 0,
    a.boundary ? a.boundary.centroidLat : a.latitude,
    a.boundary ? a.boundary.centroidLng : a.longitude,
    a.boundary ? a.boundary.verificationStatus : 'NONE',
    a.boundary?.surveyDate ?? '',
    a.ownershipDetails,
    a.isDemo ? 'DEMO DATA' : 'LIVE',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n') +
    '\n';

  downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function exportAssetsToExcel(assets: LandAssetRecord[]) {
  exportAssetsToCSV(assets, 'cris-railway-land-assets-excel.csv');
}

export function exportReportRowsToCSV(
  headers: string[],
  rows: (string | number)[][],
  filename: string
) {
  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n') +
    '\n';
  downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function exportBoundariesToGeoJSON(
  assets: LandAssetRecord[],
  filename = 'cris-railway-boundaries.geojson'
) {
  const mapped = assets.filter((a) => a.boundary !== null);
  const fc = {
    type: 'FeatureCollection',
    name: 'CRIS_Railway_Land_Boundaries',
    generatedAt: new Date().toISOString(),
    features: mapped.map((a) => ({
      type: 'Feature',
      id: a.boundary!.id,
      properties: {
        assetCode: a.assetCode,
        plotNo: a.plotNo,
        title: a.title,
        zone: a.zone,
        division: a.division,
        station: a.station,
        state: a.state,
        district: a.district,
        landStatus: a.landStatus,
        calculatedAreaSqm: a.boundary!.calculatedAreaSqm,
        perimeterMeters: a.boundary!.perimeterMeters,
        verificationStatus: a.boundary!.verificationStatus,
        surveyDate: a.boundary!.surveyDate,
        remarks: a.boundary!.remarks,
        isDemo: a.isDemo,
      },
      geometry: a.boundary!.geojson,
    })),
  };

  downloadBlob(
    new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' }),
    filename
  );
}
