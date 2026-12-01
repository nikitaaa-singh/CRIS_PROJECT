import type { SupportedGeometry } from '../lib/geoUtils.ts';

export type LandStatus =
  | 'ACTIVE'
  | 'VACANT'
  | 'LEASED'
  | 'ENCROACHED'
  | 'UNDER_LITIGATION';

export type UserRole = 'ADMIN' | 'OFFICER' | 'VIEWER';

export type BoundaryVerificationStatus = 'VERIFIED' | 'PENDING' | 'DRAFT';

export type SurveyStatus = 'ACTIVE' | 'COMPLETED' | 'FLAGGED';

export type SidebarSection =
  | 'dashboard'
  | 'map'
  | 'assets'
  | 'boundaries'
  | 'surveys'
  | 'reports'
  | 'users'
  | 'settings';

export interface ParcelTimelineEvent {
  id: string;
  timestamp: string;
  category: 'ASSET' | 'BOUNDARY' | 'SURVEY' | 'GOV_VERIFY' | 'AUDIT';
  title: string;
  detail: string;
  actor: string;
}

export interface BoundaryRecord {
  id: number;
  landAssetId: number;
  geometryType: 'Polygon' | 'MultiPolygon';
  geojson: SupportedGeometry;
  centroidLat: number;
  centroidLng: number;
  calculatedAreaSqm: number;
  perimeterMeters: number;
  vertexCount: number;
  verificationStatus: BoundaryVerificationStatus;
  surveyDate: string;
  remarks: string;
  isDemo: boolean;
  updatedByUid?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface LandAssetRecord {
  id: number;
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
  isDemo: boolean;
  createdAt?: string;
  updatedAt?: string;
  boundary: BoundaryRecord | null;
}

export interface SurveyRecord {
  id: number;
  landAssetId: number;
  assetCode?: string;
  station?: string;
  zone?: string;
  surveyCode: string;
  surveyType: string;
  surveyorName: string;
  surveyDate: string;
  status: SurveyStatus;
  remarks: string;
  isDemo: boolean;
  createdAt?: string;
}

export interface ActivityLogRecord {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityCode: string;
  summary: string;
  createdAt: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  zoneAccess: string;
  isActive: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

export const LAND_STATUS_CONFIG: Record<
  LandStatus,
  {
    label: string;
    shortLabel: string;
    color: string;
    fillOpacity: number;
    badgeBg: string;
    badgeText: string;
    badgeBorder: string;
  }
> = {
  ACTIVE: {
    label: 'Operational / Active',
    shortLabel: 'ACTIVE',
    color: '#0f766e',
    fillOpacity: 0.34,
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-800',
    badgeBorder: 'border-emerald-200',
  },
  VACANT: {
    label: 'Vacant / Available',
    shortLabel: 'VACANT',
    color: '#1d4ed8',
    fillOpacity: 0.3,
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-800',
    badgeBorder: 'border-blue-200',
  },
  LEASED: {
    label: 'Commercial Leased',
    shortLabel: 'LEASED',
    color: '#b45309',
    fillOpacity: 0.34,
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-800',
    badgeBorder: 'border-amber-200',
  },
  ENCROACHED: {
    label: 'Encroached',
    shortLabel: 'ENCROACHED',
    color: '#dc2626',
    fillOpacity: 0.4,
    badgeBg: 'bg-red-50',
    badgeText: 'text-red-800',
    badgeBorder: 'border-red-200',
  },
  UNDER_LITIGATION: {
    label: 'Under Litigation',
    shortLabel: 'LITIGATION',
    color: '#7c3aed',
    fillOpacity: 0.36,
    badgeBg: 'bg-violet-50',
    badgeText: 'text-violet-800',
    badgeBorder: 'border-violet-200',
  },
};
