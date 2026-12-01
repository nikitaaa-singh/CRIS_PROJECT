import { SupportedGeometry } from './geoUtils.ts';
import {
  ActivityLogRecord,
  BoundaryRecord,
  BoundaryVerificationStatus,
  LandAssetRecord,
  LandStatus,
  ParcelTimelineEvent,
  SurveyRecord,
  SurveyStatus,
  UserProfile,
  UserRole,
} from '../types/cris.ts';

async function request<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) ?? {}),
  };

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}

export type AuthChallengeResponse =
  | {
      step: 'VERIFY_CODE';
      email: string;
      message?: string;
    }
  | {
      step: 'AUTHENTICATED';
      token: string;
      user: UserProfile;
    };

export const apiClient = {
  getAuthConfig: async () => {
    try {
      const res = await fetch('/api/auth/config');
      if (!res.ok) return { emailOtpEnabled: false };
      const data = await res.json().catch(() => ({ emailOtpEnabled: false }));
      return { emailOtpEnabled: Boolean(data?.emailOtpEnabled) };
    } catch {
      return { emailOtpEnabled: false };
    }
  },

  checkEmail: async (email: string) => {
    const res = await fetch('/api/auth/check-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to verify email.');
    return data as {
      exists: boolean;
      hasPassword: boolean;
      isActive: boolean;
      emailOtpEnabled: boolean;
    };
  },

  registerAccount: async (payload: { name: string; email: string; password: string }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Registration failed.');
    return data as AuthChallengeResponse;
  },

  loginWithPassword: async (payload: { email: string; password: string }) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Sign-in failed.');
    return data as AuthChallengeResponse;
  },

  forgotPassword: async (email: string) => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to send reset code.');
    return data as AuthChallengeResponse;
  },

  resetPassword: async (payload: { email: string; code: string; newPassword: string }) => {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Password reset failed.');
    return data as { token: string; user: UserProfile };
  },

  googleChallenge: (firebaseToken: string) =>
    request<AuthChallengeResponse>('/api/auth/google-challenge', firebaseToken, {
      method: 'POST',
    }),

  verifyAuthCode: async (payload: { email: string; code: string }) => {
    const res = await fetch('/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Verification failed.');
    return data as { token: string; user: UserProfile };
  },

  resendAuthCode: async (email: string) => {
    const res = await fetch('/api/auth/resend-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Unable to resend code.');
    return data as AuthChallengeResponse;
  },

  setAccountPassword: (token: string, password: string) =>
    request<{ updated: boolean }>('/api/auth/set-password', token, {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  getMe: (token: string) =>
    request<{ user: UserProfile }>('/api/auth/me', token),

  getUsers: (token: string) =>
    request<{ users: UserProfile[] }>('/api/users', token),

  updateUserRole: (
    token: string,
    id: number,
    payload: { role?: UserRole; zoneAccess?: string; isActive?: boolean }
  ) =>
    request<{ user: UserProfile }>(`/api/users/${id}/role`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getLandAssets: (token: string) =>
    request<{ assets: LandAssetRecord[] }>('/api/land-assets', token),

  createLandAsset: (
    token: string,
    payload: {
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
    }
  ) =>
    request<{ asset: LandAssetRecord }>('/api/land-assets', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLandAsset: (
    token: string,
    id: number,
    payload: Partial<Omit<LandAssetRecord, 'id' | 'boundary'>>
  ) =>
    request<{ asset: LandAssetRecord }>(`/api/land-assets/${id}`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteLandAsset: (token: string, id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/land-assets/${id}`, token, {
      method: 'DELETE',
    }),

  createBoundary: (
    token: string,
    payload: {
      landAssetId: number;
      geojson: SupportedGeometry;
      verificationStatus: BoundaryVerificationStatus;
      surveyDate: string;
      remarks: string;
    }
  ) =>
    request<{ boundary: BoundaryRecord }>('/api/boundaries', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBoundary: (
    token: string,
    id: number,
    payload: {
      geojson?: SupportedGeometry;
      verificationStatus?: BoundaryVerificationStatus;
      surveyDate?: string;
      remarks?: string;
    }
  ) =>
    request<{ boundary: BoundaryRecord }>(`/api/boundaries/${id}`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteBoundary: (token: string, id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/boundaries/${id}`, token, {
      method: 'DELETE',
    }),

  getSurveys: (token: string) =>
    request<{ surveys: SurveyRecord[] }>('/api/surveys', token),

  createSurvey: (
    token: string,
    payload: {
      landAssetId: number;
      surveyCode: string;
      surveyType: string;
      surveyorName: string;
      surveyDate: string;
      status: SurveyStatus;
      remarks: string;
    }
  ) =>
    request<{ survey: SurveyRecord }>('/api/surveys', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSurvey: (
    token: string,
    id: number,
    payload: { status?: SurveyStatus; remarks?: string; surveyDate?: string; surveyorName?: string }
  ) =>
    request<{ survey: SurveyRecord }>(`/api/surveys/${id}`, token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteSurvey: (token: string, id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/surveys/${id}`, token, {
      method: 'DELETE',
    }),

  getActivityLogs: (token: string) =>
    request<{ logs: ActivityLogRecord[] }>('/api/activity-logs', token),

  validateBoundaryGeoJson: (token: string, geojson: unknown) =>
    request<{ valid: boolean; geometry: SupportedGeometry; metrics: Record<string, number | string> }>(
      '/api/boundaries/validate',
      token,
      { method: 'POST', body: JSON.stringify({ geojson }) }
    ),

  getAssetTimeline: (token: string, assetId: number) =>
    request<{ timeline: ParcelTimelineEvent[] }>(
      `/api/land-assets/${assetId}/timeline`,
      token
    ),

  bulkImportGeoJson: (token: string, featureCollection: unknown) =>
    request<{ imported: number; skipped: number; errors: string[] }>(
      '/api/land-assets/bulk-import',
      token,
      { method: 'POST', body: JSON.stringify(featureCollection) }
    ),
};
