import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ClipboardCheck, Layers, LogOut, MapPin, Menu, Search, Table2, User, X } from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { apiClient, AuthChallengeResponse } from './lib/apiClient.ts';
import { SupportedGeometry } from './lib/geoUtils.ts';
import {
  ActivityLogRecord,
  BoundaryVerificationStatus,
  LandAssetRecord,
  ParcelTimelineEvent,
  SidebarSection,
  SurveyRecord,
  SurveyStatus,
  UserProfile,
  UserRole,
} from './types/cris.ts';
import { FrontPage } from './components/FrontPage.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GisMapView } from './components/GisMapView.tsx';
import { LandAssetsView } from './components/LandAssetsView.tsx';
import { BoundaryManagementView } from './components/BoundaryManagementView.tsx';
import { SurveysView } from './components/SurveysView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { UserManagementView } from './components/UserManagementView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { LoginModal } from './components/LoginModal.tsx';

const SECTION_TITLES: Record<SidebarSection, string> = {
  dashboard: 'Overview',
  map: 'GIS Map',
  assets: 'Land Assets',
  boundaries: 'Boundary Management',
  surveys: 'Surveys',
  reports: 'Reports',
  users: 'User Management',
  settings: 'Settings',
};

export function App() {
  const [showFrontPage, setShowFrontPage] = useState(true);
  const [activeSection, setActiveSection] = useState<SidebarSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Verified session state (JWT held strictly in memory, issued only after email code verification)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginModalMode, setLoginModalMode] = useState<'signin' | 'signup'>('signin');

  // Protected workspace data (loaded only after verification & authentication)
  const [assets, setAssets] = useState<LandAssetRecord[]>([]);
  const [surveys, setSurveys] = useState<SurveyRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);

  // Cross-view selection & preferences
  const [selectedMapAssetId, setSelectedMapAssetId] = useState<number | null>(null);
  const [boundaryAssetId, setBoundaryAssetId] = useState<number | null>(null);
  const [assetJumpSearch, setAssetJumpSearch] = useState<string | undefined>(undefined);
  const [surveyJumpSearch, setSurveyJumpSearch] = useState<string | undefined>(undefined);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const globalSearchInputRef = useRef<HTMLInputElement | null>(null);
  const globalSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const [areaUnit, setAreaUnit] = useState<'ha' | 'sqm' | 'acres'>('ha');
  const [fontScale, setFontScale] = useState<90 | 100 | 110>(100);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    document.documentElement.style.fontSize = `${fontScale}%`;
  }, [fontScale]);

  // Keyboard shortcut (Ctrl+K / Cmd+K or '/') + outside-click close for Global Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        globalSearchInputRef.current?.focus();
        setGlobalSearchOpen(true);
      } else if (e.key === 'Escape') {
        setGlobalSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        globalSearchContainerRef.current &&
        !globalSearchContainerRef.current.contains(e.target as Node)
      ) {
        setGlobalSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const globalResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { assets: [], surveys: [] };
    const matchedAssets = assets
      .filter(
        (a) =>
          a.assetCode.toLowerCase().includes(q) ||
          a.plotNo.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.station.toLowerCase().includes(q) ||
          a.division.toLowerCase().includes(q) ||
          a.zone.toLowerCase().includes(q) ||
          a.district.toLowerCase().includes(q) ||
          a.state.toLowerCase().includes(q)
      )
      .slice(0, 6);
    const matchedSurveys = surveys
      .filter(
        (s) =>
          s.surveyCode.toLowerCase().includes(q) ||
          (s.assetCode ?? '').toLowerCase().includes(q) ||
          (s.station ?? '').toLowerCase().includes(q) ||
          s.surveyorName.toLowerCase().includes(q) ||
          s.surveyType.toLowerCase().includes(q)
      )
      .slice(0, 4);
    return { assets: matchedAssets, surveys: matchedSurveys };
  }, [globalSearch, assets, surveys]);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loadWorkspaceData = useCallback(
    async (token: string) => {
      try {
        const [{ user }, { assets: dbAssets }, { surveys: dbSurveys }, { logs }] =
          await Promise.all([
            apiClient.getMe(token),
            apiClient.getLandAssets(token),
            apiClient.getSurveys(token),
            apiClient.getActivityLogs(token),
          ]);

        setCurrentUser(user);
        setAssets(dbAssets);
        setSurveys(dbSurveys);
        setActivityLogs(logs);

        if (user.role === 'ADMIN') {
          const { users } = await apiClient.getUsers(token);
          setUsersList(users);
        } else {
          setUsersList([]);
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load workspace data.';
        showToast('error', msg);
      }
    },
    [showToast]
  );

  const completeAuthenticatedSession = async (token: string, user: UserProfile) => {
    setSessionToken(token);
    setCurrentUser(user);
    await loadWorkspaceData(token);
    setLoginModalOpen(false);
    setShowFrontPage(false);
    showToast('success', 'Signed in to CRIS Railway Land GIS.');
  };

  const handlePasswordLogin = async (
    email: string,
    password: string
  ): Promise<AuthChallengeResponse> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.loginWithPassword({ email, password });
      if (res.step === 'AUTHENTICATED') {
        await completeAuthenticatedSession(res.token, res.user);
      }
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegisterAccount = async (
    name: string,
    email: string,
    password: string
  ): Promise<AuthChallengeResponse> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.registerAccount({ name, email, password });
      if (res.step === 'AUTHENTICATED') {
        await completeAuthenticatedSession(res.token, res.user);
      }
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Registration failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignIn = async (): Promise<AuthChallengeResponse> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const firebaseToken = await cred.user.getIdToken();
      const res = await apiClient.googleChallenge(firebaseToken);
      if (res.step === 'AUTHENTICATED') {
        await completeAuthenticatedSession(res.token, res.user);
      }
      return res;
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : '';
      let msg = raw || 'Google Sign-In was canceled or failed.';
      if (raw.includes('auth/popup-blocked')) {
        msg =
          'Pop-up was blocked by your browser. Allow pop-ups for this site or sign in with your email and password.';
      } else if (raw.includes('auth/popup-closed-by-user')) {
        msg = 'Google Sign-In window was closed before completing sign-in.';
      } else if (raw.includes('auth/unauthorized-domain')) {
        msg =
          'This domain is not authorized for Google OAuth pop-ups. Use email and password sign-in or Create Account.';
      }
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyCode = async (email: string, code: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { token, user } = await apiClient.verifyAuthCode({ email, code });
      setSessionToken(token);
      setCurrentUser(user);
      await loadWorkspaceData(token);
      setLoginModalOpen(false);
      setShowFrontPage(false);
      showToast('success', 'Signed in to CRIS Railway Land GIS.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Code verification failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPasswordComplete = async (
    email: string,
    code: string,
    newPassword: string
  ) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { token, user } = await apiClient.resetPassword({
        email,
        code,
        newPassword,
      });
      setSessionToken(token);
      setCurrentUser(user);
      await loadWorkspaceData(token);
      setLoginModalOpen(false);
      setShowFrontPage(false);
      showToast('success', 'Password updated and signed in.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Password reset failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendCode = async (email: string): Promise<AuthChallengeResponse> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.resendAuthCode(email);
      showToast('success', `Verification code sent to ${email}.`);
      return res;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to resend code.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth).catch(() => {});
    setSessionToken(null);
    setCurrentUser(null);
    setUsersList([]);
    setAssets([]);
    setSurveys([]);
    setActivityLogs([]);
    setActiveSection('dashboard');
    setShowFrontPage(true);
    showToast('success', 'Signed out successfully.');
  };

  const getFreshToken = (): string => {
    if (sessionToken) return sessionToken;
    throw new Error('Authentication required.');
  };

  const handleCreateAsset = async (
    payload: Omit<
      LandAssetRecord,
      'id' | 'boundary' | 'isDemo' | 'createdAt' | 'updatedAt'
    >
  ) => {
    const token = getFreshToken();
    await apiClient.createLandAsset(token, payload);
    await loadWorkspaceData(token);
    showToast('success', `Land asset ${payload.assetCode} created.`);
  };

  const handleUpdateAsset = async (
    id: number,
    payload: Partial<Omit<LandAssetRecord, 'id' | 'boundary'>>
  ) => {
    const token = getFreshToken();
    await apiClient.updateLandAsset(token, id, payload);
    await loadWorkspaceData(token);
    showToast('success', 'Land asset updated.');
  };

  const handleDeleteAsset = async (id: number) => {
    const token = getFreshToken();
    await apiClient.deleteLandAsset(token, id);
    if (selectedMapAssetId === id) setSelectedMapAssetId(null);
    await loadWorkspaceData(token);
    showToast('success', 'Land asset deleted.');
  };

  const handleSaveBoundary = async (
    asset: LandAssetRecord,
    geojson: SupportedGeometry,
    verificationStatus: BoundaryVerificationStatus,
    surveyDate: string,
    remarks: string
  ) => {
    const token = getFreshToken();
    if (asset.boundary) {
      await apiClient.updateBoundary(token, asset.boundary.id, {
        geojson,
        verificationStatus,
        surveyDate,
        remarks,
      });
      showToast('success', `Updated boundary for ${asset.assetCode}.`);
    } else {
      await apiClient.createBoundary(token, {
        landAssetId: asset.id,
        geojson,
        verificationStatus,
        surveyDate,
        remarks,
      });
      showToast('success', `Saved boundary for ${asset.assetCode}.`);
    }
    await loadWorkspaceData(token);
  };

  const handleDeleteBoundary = async (asset: LandAssetRecord) => {
    if (!asset.boundary) return;
    const token = getFreshToken();
    await apiClient.deleteBoundary(token, asset.boundary.id);
    await loadWorkspaceData(token);
    showToast('success', `Removed boundary for ${asset.assetCode}.`);
  };

  const handleCreateSurvey = async (payload: {
    landAssetId: number;
    surveyCode: string;
    surveyType: string;
    surveyorName: string;
    surveyDate: string;
    status: SurveyStatus;
    remarks: string;
  }) => {
    const token = getFreshToken();
    await apiClient.createSurvey(token, payload);
    await loadWorkspaceData(token);
    showToast('success', `Survey ${payload.surveyCode} created.`);
  };

  const handleUpdateSurveyStatus = async (id: number, status: SurveyStatus) => {
    const token = getFreshToken();
    await apiClient.updateSurvey(token, id, { status });
    await loadWorkspaceData(token);
    showToast('success', 'Survey status updated.');
  };

  const handleDeleteSurvey = async (id: number) => {
    const token = getFreshToken();
    await apiClient.deleteSurvey(token, id);
    await loadWorkspaceData(token);
    showToast('success', 'Survey deleted.');
  };

  const handleUpdateUserRole = async (
    userId: number,
    payload: { role?: UserRole; zoneAccess?: string; isActive?: boolean }
  ) => {
    const token = getFreshToken();
    await apiClient.updateUserRole(token, userId, payload);
    await loadWorkspaceData(token);
    showToast('success', 'User permissions updated.');
  };

  const handleFetchTimeline = async (assetId: number): Promise<ParcelTimelineEvent[]> => {
    const token = getFreshToken();
    const { timeline } = await apiClient.getAssetTimeline(token, assetId);
    return timeline;
  };

  const isAuthenticated = Boolean(sessionToken && currentUser);
  const activeRole: UserRole = currentUser?.role ?? 'VIEWER';

  const openSignInDialog = (mode: 'signin' | 'signup' = 'signin') => {
    setLoginModalMode(mode);
    setLoginModalOpen(true);
  };

  // Enforce strict login gate before accessing any dashboard, GIS map, or land asset records
  if (!isAuthenticated || showFrontPage) {
    return (
      <>
        <FrontPage
          isAuthenticated={isAuthenticated}
          userDisplayName={currentUser?.displayName}
          fontScale={fontScale}
          onChangeFontScale={setFontScale}
          onEnterWorkspace={(section) => {
            if (!isAuthenticated) {
              openSignInDialog('signin');
              return;
            }
            if (section) setActiveSection(section);
            setShowFrontPage(false);
          }}
          onOpenSignIn={openSignInDialog}
        />
        <LoginModal
          isOpen={loginModalOpen}
          initialMode={loginModalMode}
          onClose={() => setLoginModalOpen(false)}
          onPasswordLogin={handlePasswordLogin}
          onRegisterAccount={handleRegisterAccount}
          onGoogleSignIn={handleGoogleSignIn}
          onVerifyCode={handleVerifyCode}
          onResendCode={handleResendCode}
          onResetPasswordComplete={handleResetPasswordComplete}
          isLoading={authLoading}
          error={authError}
          onClearError={clearAuthError}
        />
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
              toast.type === 'success'
                ? 'border-blue-800/40 bg-[#0b1f3a] text-white'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {toast.text}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        onReturnHome={() => setShowFrontPage(true)}
        userRole={activeRole}
        isOpenMobile={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0">
        {/* Workspace Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 backdrop-blur-xs px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-lg border border-slate-200 bg-white p-2 text-[#0b1f3a] hover:bg-slate-50 lg:hidden cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 hidden md:block">
              <div className="text-[11px] font-medium text-blue-700 truncate">
                Centre for Railway Information Systems (CRIS)
              </div>
              <h1 className="text-base font-semibold text-[#0b1f3a] truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          {/* Global Quick Search */}
          <div
            ref={globalSearchContainerRef}
            className="relative flex-1 max-w-md"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                ref={globalSearchInputRef}
                type="text"
                value={globalSearch}
                onFocus={() => setGlobalSearchOpen(true)}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setGlobalSearchOpen(true);
                }}
                placeholder="Search parcels, plots, stations, surveys... (Ctrl+K)"
                aria-label="Global workspace search"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-8 py-1.5 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setGlobalSearch('');
                    setAssetJumpSearch(undefined);
                    setSurveyJumpSearch(undefined);
                  }}
                  aria-label="Clear global search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {globalSearchOpen && globalSearch.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden max-h-[70vh] overflow-y-auto">
                {globalResults.assets.length === 0 && globalResults.surveys.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    No matching land assets or surveys for &ldquo;{globalSearch.trim()}&rdquo;.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {globalResults.assets.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Land Assets ({globalResults.assets.length})
                        </div>
                        {globalResults.assets.map((asset) => (
                          <div
                            key={asset.id}
                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 hover:bg-slate-50"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-[#0b1f3a] truncate">
                                {asset.assetCode}{' '}
                                <span className="font-sans font-normal text-slate-500">
                                  · {asset.plotNo}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                {asset.station} ({asset.zone}/{asset.division}) · {asset.district}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMapAssetId(asset.id);
                                  setActiveSection('map');
                                  setGlobalSearchOpen(false);
                                }}
                                title="Open on GIS Map"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-[#0b1f3a] hover:bg-blue-50 cursor-pointer"
                              >
                                <MapPin className="h-3 w-3 text-blue-700" />
                                <span>Map</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAssetJumpSearch(asset.assetCode);
                                  setActiveSection('assets');
                                  setGlobalSearchOpen(false);
                                }}
                                title="View in Land Assets"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Table2 className="h-3 w-3" />
                                <span>Asset</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setBoundaryAssetId(asset.id);
                                  setActiveSection('boundaries');
                                  setGlobalSearchOpen(false);
                                }}
                                title="Manage Boundary"
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Layers className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {globalResults.surveys.length > 0 && (
                      <div className="p-2">
                        <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Field Surveys ({globalResults.surveys.length})
                        </div>
                        {globalResults.surveys.map((srv) => (
                          <button
                            type="button"
                            key={srv.id}
                            onClick={() => {
                              setSurveyJumpSearch(srv.surveyCode);
                              setActiveSection('surveys');
                              setGlobalSearchOpen(false);
                            }}
                            className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-[#0b1f3a] truncate">
                                {srv.surveyCode}{' '}
                                <span className="font-sans font-normal text-slate-500">
                                  · {srv.assetCode ?? `Asset #${srv.landAssetId}`}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                {srv.surveyorName} · {srv.surveyType} · {srv.surveyDate}
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-[#0b1f3a] shrink-0">
                              <ClipboardCheck className="h-3 w-3 text-blue-700" />
                              <span>{srv.status}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
              <User className="h-3.5 w-3.5 text-blue-700" />
              <span className="font-medium text-[#0b1f3a] max-w-[160px] truncate">
                {currentUser?.displayName}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono font-semibold text-[#0b1f3a]">
                {activeRole}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0b1f3a] hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main id="main-content" className="flex-1 p-5 max-w-[1600px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              assets={assets}
              surveys={surveys}
              activityLogs={activityLogs}
              areaUnit={areaUnit}
              onOpenAssetOnMap={(id) => {
                setSelectedMapAssetId(id);
                setActiveSection('map');
              }}
              onNavigate={(sec) => setActiveSection(sec)}
            />
          )}

          {activeSection === 'map' && (
            <GisMapView
              assets={assets}
              selectedAssetId={selectedMapAssetId}
              onSelectAsset={setSelectedMapAssetId}
              userRole={activeRole}
              isAuthenticated={isAuthenticated}
              onRequireSignIn={() => openSignInDialog('signin')}
              onSaveBoundary={handleSaveBoundary}
              onDeleteBoundary={handleDeleteBoundary}
            />
          )}

          {activeSection === 'assets' && (
            <LandAssetsView
              assets={assets}
              userRole={activeRole}
              isAuthenticated={isAuthenticated}
              areaUnit={areaUnit}
              externalSearch={assetJumpSearch}
              onRequireSignIn={() => openSignInDialog('signin')}
              onFetchTimeline={handleFetchTimeline}
              onCreateAsset={handleCreateAsset}
              onUpdateAsset={handleUpdateAsset}
              onDeleteAsset={handleDeleteAsset}
              onLocateOnMap={(id) => {
                setSelectedMapAssetId(id);
                setActiveSection('map');
              }}
              onManageBoundary={(id) => {
                setBoundaryAssetId(id);
                setActiveSection('boundaries');
              }}
            />
          )}

          {activeSection === 'boundaries' && (
            <BoundaryManagementView
              assets={assets}
              userRole={activeRole}
              isAuthenticated={isAuthenticated}
              preselectedAssetId={boundaryAssetId}
              onRequireSignIn={() => openSignInDialog('signin')}
              onSaveBoundary={handleSaveBoundary}
              onDeleteBoundary={handleDeleteBoundary}
              onOpenOnMap={(id) => {
                setSelectedMapAssetId(id);
                setActiveSection('map');
              }}
            />
          )}

          {activeSection === 'surveys' && (
            <SurveysView
              surveys={surveys}
              assets={assets}
              userRole={activeRole}
              isAuthenticated={isAuthenticated}
              externalSearch={surveyJumpSearch}
              onRequireSignIn={() => openSignInDialog('signin')}
              onCreateSurvey={handleCreateSurvey}
              onUpdateSurveyStatus={handleUpdateSurveyStatus}
              onDeleteSurvey={handleDeleteSurvey}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView assets={assets} surveys={surveys} />
          )}

          {activeSection === 'users' && activeRole === 'ADMIN' && (
            <UserManagementView
              users={usersList}
              currentUser={currentUser}
              isAuthenticated={isAuthenticated}
              onRequireSignIn={() => openSignInDialog('signin')}
              onUpdateRole={handleUpdateUserRole}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              areaUnit={areaUnit}
              onChangeAreaUnit={setAreaUnit}
              fontScale={fontScale}
              onChangeFontScale={setFontScale}
              currentUser={currentUser}
              isAuthenticated={isAuthenticated}
              onRefreshData={async () => {
                if (sessionToken) {
                  await loadWorkspaceData(sessionToken);
                  showToast('success', 'Register refreshed.');
                }
              }}
            />
          )}
        </main>
      </div>

      <LoginModal
        isOpen={loginModalOpen}
        initialMode={loginModalMode}
        onClose={() => setLoginModalOpen(false)}
        onPasswordLogin={handlePasswordLogin}
        onRegisterAccount={handleRegisterAccount}
        onGoogleSignIn={handleGoogleSignIn}
        onVerifyCode={handleVerifyCode}
        onResendCode={handleResendCode}
        onResetPasswordComplete={handleResetPasswordComplete}
        isLoading={authLoading}
        error={authError}
        onClearError={clearAuthError}
      />

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg ${
            toast.type === 'success'
              ? 'border-blue-800/40 bg-[#0b1f3a] text-white'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default App;
