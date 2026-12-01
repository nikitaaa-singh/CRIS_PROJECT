import { type SupportedGeometry, computeGeometryMetrics } from '../lib/geoUtils.ts';
import type {
  ActivityLogRecord,
  LandAssetRecord,
  LandStatus,
  SurveyRecord,
  SurveyStatus,
} from '../types/cris.ts';

function createPolygonGeometry(
  lat: number,
  lng: number,
  areaSqm: number,
  angleDeg = 18,
  aspect = 2.3
): SupportedGeometry {
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);

  const halfH = Math.sqrt(areaSqm / aspect) / 2;
  const halfW = halfH * aspect;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rawCorners: [number, number][] = [
    [-halfW, -halfH],
    [halfW * 0.94, -halfH * 1.05],
    [halfW, halfH * 0.9],
    [-halfW * 0.9, halfH],
  ];

  const ring: [number, number][] = rawCorners.map(([x, y]) => {
    const rx = x * cos - y * sin;
    const ry = x * sin + y * cos;
    return [
      Number((lng + rx / metersPerDegLng).toFixed(6)),
      Number((lat + ry / metersPerDegLat).toFixed(6)),
    ];
  });
  ring.push([ring[0][0], ring[0][1]]);

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
}

function createMultiPolygonGeometry(
  lat: number,
  lng: number,
  areaSqm: number,
  angleDeg = 12
): SupportedGeometry {
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const offsetLat = 160 / metersPerDegLat;
  const offsetLng = 210 / metersPerDegLng;

  const p1 = createPolygonGeometry(
    lat + offsetLat * 0.5,
    lng - offsetLng * 0.4,
    areaSqm * 0.58,
    angleDeg,
    2.4
  );
  const p2 = createPolygonGeometry(
    lat - offsetLat * 0.55,
    lng + offsetLng * 0.45,
    areaSqm * 0.42,
    angleDeg - 6,
    2.1
  );

  return {
    type: 'MultiPolygon',
    coordinates: [
      (p1 as { type: 'Polygon'; coordinates: [number, number][][] }).coordinates,
      (p2 as { type: 'Polygon'; coordinates: [number, number][][] }).coordinates,
    ],
  };
}

interface RawDemoSeed {
  assetCode: string;
  plotNo: string;
  title: string;
  zone: string;
  division: string;
  station: string;
  state: string;
  district: string;
  village: string;
  address: string;
  areaSqm: number;
  landStatus: LandStatus;
  ownershipDetails: string;
  landUse: string;
  latitude: number;
  longitude: number;
  geometryMode: 'Polygon' | 'MultiPolygon' | 'NONE';
  angleDeg: number;
  surveyDate: string;
  remarks: string;
  verificationStatus: 'VERIFIED' | 'PENDING';
}

export const RAW_DEMO_PARCELS: RawDemoSeed[] = [
  {
    assetCode: 'CR-CSMT-003',
    plotNo: 'P-812',
    title: 'Wadi Bunder Commercial & Freight Terminal Land',
    zone: 'CR',
    division: 'Mumbai',
    station: 'Wadi Bunder',
    state: 'Maharashtra',
    district: 'Mumbai City',
    village: 'Mazgaon',
    address: 'Wadi Bunder Goods Yard Approach, Mazgaon, Mumbai 400010',
    areaSqm: 125880,
    landStatus: 'LEASED',
    ownershipDetails: 'Indian Railways (Central Railway) · Gazette 1984',
    landUse: 'Commercial Leasing',
    latitude: 18.958,
    longitude: 72.8423,
    geometryMode: 'MultiPolygon',
    angleDeg: 26,
    surveyDate: '2026-10-14',
    remarks: 'DEMO DATA: Split twin parcels flanking main freight siding.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'CR-PUNE-004',
    plotNo: 'P-347',
    title: 'Pune Junction Station Circulating Parcel',
    zone: 'CR',
    division: 'Pune',
    station: 'Pune Junction',
    state: 'Maharashtra',
    district: 'Pune',
    village: 'Agarkar Nagar',
    address: 'Agarkar Nagar Station Road, Pune 411001',
    areaSqm: 99800,
    landStatus: 'LEASED',
    ownershipDetails: 'Indian Railways (Central Railway) · RLDA Pool',
    landUse: 'Commercial',
    latitude: 18.5289,
    longitude: 73.8743,
    geometryMode: 'Polygon',
    angleDeg: -14,
    surveyDate: '2026-09-28',
    remarks: 'DEMO DATA: Boundary surveyed via DGPS total station.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'ER-ASN-018',
    plotNo: 'P-512',
    title: 'Asansol East Marshalling Yard Reserve',
    zone: 'ER',
    division: 'Asansol',
    station: 'Asansol Junction',
    state: 'West Bengal',
    district: 'Paschim Bardhaman',
    village: 'Asansol',
    address: 'Asansol Marshalling Yard East Sector, Asansol 713301',
    areaSqm: 140880,
    landStatus: 'UNDER_LITIGATION',
    ownershipDetails: 'Indian Railways (Eastern Railway) · Mutation Record 1965',
    landUse: 'Yard / Sidings',
    latitude: 23.6889,
    longitude: 86.9746,
    geometryMode: 'Polygon',
    angleDeg: 12,
    surveyDate: '2026-09-19',
    remarks: 'DEMO DATA: Eastern perimeter boundary under civil court stay.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'ER-HWH-017',
    plotNo: 'P-458',
    title: 'Howrah Coaching Approach Corridor Strip',
    zone: 'ER',
    division: 'Howrah',
    station: 'Howrah',
    state: 'West Bengal',
    district: 'Howrah',
    village: 'Shibpur',
    address: 'Howrah Coaching Approach Corridor, Howrah 711101',
    areaSqm: 52640,
    landStatus: 'ENCROACHED',
    ownershipDetails: 'Indian Railways (Eastern Railway) · Vesting 1958',
    landUse: 'Operational Strip',
    latitude: 22.5833,
    longitude: 88.3426,
    geometryMode: 'Polygon',
    angleDeg: -34,
    surveyDate: '2026-10-03',
    remarks: 'DEMO DATA: Encroachment flagged along northern boundary wall.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'ER-SDAH-006',
    plotNo: 'P-133',
    title: 'Sealdah South Vacant Buffer Land',
    zone: 'ER',
    division: 'Sealdah',
    station: 'Sealdah',
    state: 'West Bengal',
    district: 'Kolkata',
    village: 'Entally',
    address: 'Sealdah South Approach Strip, Entally, Kolkata 700014',
    areaSqm: 34000,
    landStatus: 'VACANT',
    ownershipDetails: 'Indian Railways (Eastern Railway)',
    landUse: 'Vacant Reserve',
    latitude: 22.5675,
    longitude: 88.3702,
    geometryMode: 'NONE',
    angleDeg: 0,
    surveyDate: '',
    remarks: 'DEMO DATA: Awaiting DGPS polygon boundary survey.',
    verificationStatus: 'PENDING',
  },
  {
    assetCode: 'NCR-AGC-002',
    plotNo: 'P-217',
    title: 'Agra Cantt Maintenance & Freight Complex',
    zone: 'NCR',
    division: 'Agra',
    station: 'Agra Cantt',
    state: 'Uttar Pradesh',
    district: 'Agra',
    village: 'Kajra',
    address: 'Agra Cantt Maintenance & Freight Complex, Agra 282001',
    areaSqm: 128280,
    landStatus: 'ACTIVE',
    ownershipDetails: 'Indian Railways (North Central Railway)',
    landUse: 'Operational',
    latitude: 27.1559,
    longitude: 77.9918,
    geometryMode: 'Polygon',
    angleDeg: 38,
    surveyDate: '2026-11-02',
    remarks: 'DEMO DATA: Verified active operational boundary.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'NCR-PRYJ-009',
    plotNo: 'P-352',
    title: 'Prayagraj Junction Civil Lines Holding',
    zone: 'NCR',
    division: 'Prayagraj',
    station: 'Prayagraj',
    state: 'Uttar Pradesh',
    district: 'Prayagraj',
    village: 'Khandari',
    address: 'Prayagraj Junction Civil Lines Side, Prayagraj 211001',
    areaSqm: 164220,
    landStatus: 'UNDER_LITIGATION',
    ownershipDetails: 'Indian Railways (North Central Railway)',
    landUse: 'Siding / Holding',
    latitude: 25.447,
    longitude: 81.8312,
    geometryMode: 'Polygon',
    angleDeg: -10,
    surveyDate: '2026-08-25',
    remarks: 'DEMO DATA: Title dispute recorded with district revenue office.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'NER-GKP-003',
    plotNo: 'P-288',
    title: 'Gorakhpur East Railway Colony Perimeter',
    zone: 'NER',
    division: 'Lucknow (NER)',
    station: 'Gorakhpur Junction',
    state: 'Uttar Pradesh',
    district: 'Gorakhpur',
    village: 'Basharatpur',
    address: 'East Railway Colony Perimeter, Gorakhpur 273012',
    areaSqm: 70920,
    landStatus: 'ENCROACHED',
    ownershipDetails: 'Indian Railways (North Eastern Railway)',
    landUse: 'Staff Colony',
    latitude: 26.759,
    longitude: 83.3821,
    geometryMode: 'Polygon',
    angleDeg: 8,
    surveyDate: '2026-10-16',
    remarks: 'DEMO DATA: Eviction notice issued for 0.42 ha strip.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'NR-DLI-002',
    plotNo: 'P-154',
    title: 'New Delhi Ajmeri Gate Goods & Coaching Yard',
    zone: 'NR',
    division: 'Delhi',
    station: 'New Delhi',
    state: 'Delhi',
    district: 'Central Delhi',
    village: 'Paharganj',
    address: 'Ajmeri Gate Side Goods & Coaching Yard, New Delhi 110002',
    areaSqm: 201800,
    landStatus: 'ACTIVE',
    ownershipDetails: 'Indian Railways (Northern Railway) · Central Govt Transfer',
    landUse: 'Goods Yard',
    latitude: 28.6415,
    longitude: 77.2195,
    geometryMode: 'MultiPolygon',
    angleDeg: -8,
    surveyDate: '2026-11-10',
    remarks: 'DEMO DATA: MultiPolygon covering North & South yard wings.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'NR-LKO-016',
    plotNo: 'P-902',
    title: 'Lucknow Charbagh Commercial Station Block',
    zone: 'NR',
    division: 'Lucknow',
    station: 'Lucknow Charbagh',
    state: 'Uttar Pradesh',
    district: 'Lucknow',
    village: 'Charbagh',
    address: 'Charbagh Station Circulating Commercial Block, Lucknow 226004',
    areaSqm: 125350,
    landStatus: 'LEASED',
    ownershipDetails: 'Indian Railways (Northern Railway) · RLDA Pool',
    landUse: 'Commercial',
    latitude: 26.832,
    longitude: 80.9212,
    geometryMode: 'Polygon',
    angleDeg: -22,
    surveyDate: '2026-11-12',
    remarks: 'DEMO DATA: Commercial transit hub lease parcel.',
    verificationStatus: 'VERIFIED',
  },
  {
    assetCode: 'SR-MAS-008',
    plotNo: 'P-223',
    title: 'Chennai Egmore North Reserve Parcel',
    zone: 'SR',
    division: 'Chennai',
    station: 'Chennai Egmore',
    state: 'Tamil Nadu',
    district: 'Chennai',
    village: 'Egmore',
    address: 'Egmore Station North Reserve Parcel, Chennai 600008',
    areaSqm: 74007,
    landStatus: 'VACANT',
    ownershipDetails: 'Indian Railways (Southern Railway)',
    landUse: 'Vacant Reserve',
    latitude: 13.078,
    longitude: 80.2615,
    geometryMode: 'Polygon',
    angleDeg: 5,
    surveyDate: '2026-10-29',
    remarks: 'DEMO DATA: Clear vacant parcel slated for coaching terminal.',
    verificationStatus: 'PENDING',
  },
  {
    assetCode: 'SR-MDU-001',
    plotNo: 'P-831',
    title: 'Madurai Loco Shed Maintenance Complex',
    zone: 'SR',
    division: 'Madurai',
    station: 'Madurai Junction',
    state: 'Tamil Nadu',
    district: 'Madurai',
    village: 'Ellis Nagar',
    address: 'Madurai Loco Shed Maintenance Complex, Madurai 625001',
    areaSqm: 27900,
    landStatus: 'ACTIVE',
    ownershipDetails: 'Indian Railways (Southern Railway)',
    landUse: 'Loco Shed',
    latitude: 9.9195,
    longitude: 78.1103,
    geometryMode: 'NONE',
    angleDeg: 0,
    surveyDate: '',
    remarks: 'DEMO DATA: Unmapped asset pending GIS boundary capture.',
    verificationStatus: 'PENDING',
  },
  {
    assetCode: 'WR-ADI-005',
    plotNo: 'P-358',
    title: 'Sabarmati BG Coaching Hub Reserve',
    zone: 'WR',
    division: 'Ahmedabad',
    station: 'Sabarmati',
    state: 'Gujarat',
    district: 'Ahmedabad',
    village: 'Sabarmati',
    address: 'Sabarmati BG Coaching Hub Reserve, Ahmedabad 380005',
    areaSqm: 77310,
    landStatus: 'VACANT',
    ownershipDetails: 'Indian Railways (Western Railway)',
    landUse: 'Vacant Reserve',
    latitude: 23.079,
    longitude: 72.5896,
    geometryMode: 'Polygon',
    angleDeg: 31,
    surveyDate: '2026-11-05',
    remarks: 'DEMO DATA: Verified vacant reserve near Sabarmati hub.',
    verificationStatus: 'VERIFIED',
  },
];

export function buildDemoClientRecords(): {
  assets: LandAssetRecord[];
  surveys: SurveyRecord[];
  logs: ActivityLogRecord[];
} {
  const assets: LandAssetRecord[] = RAW_DEMO_PARCELS.map((raw, idx) => {
    const id = idx + 1;
    let boundary = null;
    if (raw.geometryMode !== 'NONE') {
      const geojson =
        raw.geometryMode === 'MultiPolygon'
          ? createMultiPolygonGeometry(
              raw.latitude,
              raw.longitude,
              raw.areaSqm,
              raw.angleDeg
            )
          : createPolygonGeometry(
              raw.latitude,
              raw.longitude,
              raw.areaSqm,
              raw.angleDeg
            );
      const metrics = computeGeometryMetrics(geojson);
      boundary = {
        id,
        landAssetId: id,
        geometryType: metrics.geometryType,
        geojson,
        centroidLat: metrics.centroidLat,
        centroidLng: metrics.centroidLng,
        calculatedAreaSqm: metrics.calculatedAreaSqm,
        perimeterMeters: metrics.perimeterMeters,
        vertexCount: metrics.vertexCount,
        verificationStatus: raw.verificationStatus,
        surveyDate: raw.surveyDate,
        remarks: raw.remarks,
        isDemo: true,
        updatedAt: '2026-11-20T10:00:00Z',
      };
    }

    return {
      id,
      assetCode: raw.assetCode,
      plotNo: raw.plotNo,
      title: raw.title,
      zone: raw.zone,
      division: raw.division,
      station: raw.station,
      state: raw.state,
      district: raw.district,
      village: raw.village,
      address: raw.address,
      areaSqm: raw.areaSqm,
      landStatus: raw.landStatus,
      ownershipDetails: raw.ownershipDetails,
      landUse: raw.landUse,
      latitude: raw.latitude,
      longitude: raw.longitude,
      isDemo: true,
      createdAt: '2026-11-01T09:00:00Z',
      updatedAt: '2026-11-20T10:00:00Z',
      boundary,
    };
  });

  const surveyTemplates: {
    assetCode: string;
    surveyCode: string;
    surveyType: string;
    surveyorName: string;
    surveyDate: string;
    status: SurveyStatus;
    remarks: string;
  }[] = [
    {
      assetCode: 'CR-CSMT-003',
      surveyCode: 'SRV-2026-101',
      surveyType: 'DGPS_RESURVEY',
      surveyorName: 'R. K. Deshmukh (SSE/Works)',
      surveyDate: '2026-10-14',
      status: 'COMPLETED',
      remarks: 'DEMO DATA: MultiPolygon perimeter pillars geo-tagged.',
    },
    {
      assetCode: 'ER-HWH-017',
      surveyCode: 'SRV-2026-104',
      surveyType: 'ENCROACHMENT_CHECK',
      surveyorName: 'S. Chatterjee (ADEN/HWH)',
      surveyDate: '2026-10-03',
      status: 'FLAGGED',
      remarks: 'DEMO DATA: Temporary structures detected along north fence.',
    },
    {
      assetCode: 'ER-SDAH-006',
      surveyCode: 'SRV-2026-109',
      surveyType: 'BOUNDARY_DEMARCATION',
      surveyorName: 'A. Sen (JE/Land)',
      surveyDate: '2026-11-24',
      status: 'ACTIVE',
      remarks: 'DEMO DATA: Field team scheduled for DGPS boundary capture.',
    },
    {
      assetCode: 'NR-DLI-002',
      surveyCode: 'SRV-2026-112',
      surveyType: 'DGPS_RESURVEY',
      surveyorName: 'V. Sharma (DEN/Land)',
      surveyDate: '2026-11-10',
      status: 'COMPLETED',
      remarks: 'DEMO DATA: Verified Ajmeri Gate dual yard polygons.',
    },
    {
      assetCode: 'SR-MAS-008',
      surveyCode: 'SRV-2026-115',
      surveyType: 'REVENUE_MUTATION',
      surveyorName: 'K. Sundaram (SSE/MAS)',
      surveyDate: '2026-10-29',
      status: 'ACTIVE',
      remarks: 'DEMO DATA: Pending joint revenue verification signature.',
    },
    {
      assetCode: 'SR-MDU-001',
      surveyCode: 'SRV-2026-118',
      surveyType: 'BOUNDARY_DEMARCATION',
      surveyorName: 'M. Karthik (JE/MDU)',
      surveyDate: '2026-11-27',
      status: 'ACTIVE',
      remarks: 'DEMO DATA: Initial boundary demarcation underway.',
    },
  ];

  const surveys: SurveyRecord[] = surveyTemplates.map((s, i) => {
    const asset = assets.find((a) => a.assetCode === s.assetCode)!;
    return {
      id: i + 1,
      landAssetId: asset.id,
      assetCode: asset.assetCode,
      station: asset.station,
      zone: asset.zone,
      surveyCode: s.surveyCode,
      surveyType: s.surveyType,
      surveyorName: s.surveyorName,
      surveyDate: s.surveyDate,
      status: s.status,
      remarks: s.remarks,
      isDemo: true,
      createdAt: '2026-11-15T08:30:00Z',
    };
  });

  const logs: ActivityLogRecord[] = [
    {
      id: 1,
      actorEmail: 'gis.admin@cris.indianrail.gov.in',
      actorRole: 'ADMIN',
      action: 'IMPORT',
      entityType: 'LAND_ASSET',
      entityCode: 'DEMO-BATCH-01',
      summary: 'DEMO DATA: Seeded 13 sample railway parcels across 7 zones.',
      createdAt: '2026-11-20T09:15:00Z',
    },
    {
      id: 2,
      actorEmail: 'den.delhi@cris.indianrail.gov.in',
      actorRole: 'OFFICER',
      action: 'UPDATE',
      entityType: 'BOUNDARY',
      entityCode: 'NR-DLI-002',
      summary: 'DEMO DATA: Verified MultiPolygon boundary for New Delhi yard.',
      createdAt: '2026-11-19T14:40:00Z',
    },
    {
      id: 3,
      actorEmail: 'aden.howrah@cris.indianrail.gov.in',
      actorRole: 'OFFICER',
      action: 'SURVEY',
      entityType: 'SURVEY',
      entityCode: 'SRV-2026-104',
      summary: 'DEMO DATA: Flagged encroachment inspection on ER-HWH-017.',
      createdAt: '2026-11-18T11:22:00Z',
    },
    {
      id: 4,
      actorEmail: 'sse.mumbai@cris.indianrail.gov.in',
      actorRole: 'OFFICER',
      action: 'CREATE',
      entityType: 'BOUNDARY',
      entityCode: 'CR-CSMT-003',
      summary: 'DEMO DATA: Recorded Wadi Bunder MultiPolygon GeoJSON boundary.',
      createdAt: '2026-11-17T16:05:00Z',
    },
  ];

  return { assets, surveys, logs };
}
