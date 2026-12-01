import { useState } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  Layers,
  Map as MapIcon,
  Table2,
  X,
} from 'lucide-react';
import { SidebarSection } from '../types/cris.ts';

interface FrontPageProps {
  isAuthenticated: boolean;
  userDisplayName?: string;
  fontScale: 90 | 100 | 110;
  onChangeFontScale: (scale: 90 | 100 | 110) => void;
  onEnterWorkspace: (section?: SidebarSection) => void;
  onOpenSignIn: (mode?: 'signin' | 'signup') => void;
}

export function FrontPage({
  isAuthenticated,
  userDisplayName,
  fontScale,
  onChangeFontScale,
  onEnterWorkspace,
  onOpenSignIn,
}: FrontPageProps) {
  const [screenReaderOpen, setScreenReaderOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* GIGW 3.0 Accessibility Utility Strip */}
      <div className="border-b border-slate-200 bg-[#0b1f3a] text-slate-200 text-[11px]">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-2 px-6 py-1.5">
          <div className="flex items-center gap-3">
            <a
              href="#main-content"
              className="hover:text-white hover:underline focus:underline outline-none"
            >
              Skip to Main Content
            </a>
            <span className="text-slate-500">|</span>
            <button
              type="button"
              onClick={() => setScreenReaderOpen(true)}
              className="hover:text-white hover:underline cursor-pointer"
            >
              Screen Reader Access
            </button>
          </div>

          <div className="flex items-center gap-1.5" aria-label="Text size controls">
            <span className="text-slate-400 mr-1">Text Size:</span>
            {(
              [
                [90, 'A-'],
                [100, 'A'],
                [110, 'A+'],
              ] as const
            ).map(([scale, label]) => (
              <button
                key={scale}
                type="button"
                onClick={() => onChangeFontScale(scale)}
                aria-pressed={fontScale === scale}
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                  fontScale === scale
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between gap-6 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b1f3a] text-white">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="h-4 w-4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                <line x1="9" y1="3" x2="9" y2="18" />
                <line x1="15" y1="6" x2="15" y2="21" />
              </svg>
            </div>
            <span className="text-base font-bold tracking-tight text-[#0b1f3a] whitespace-nowrap">
              CRIS · Railway Land GIS
            </span>
          </div>

          <div className="text-xs font-medium text-slate-500 hidden sm:block">
            Indian Railways · Geospatial Estate Portal
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main id="main-content" className="flex-1">
        <section className="mx-auto max-w-[1180px] px-6 pt-12 pb-10">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-11 shadow-2xs">
            <div className="max-w-3xl space-y-5">
              <div className="text-xs sm:text-sm font-semibold tracking-wide uppercase text-blue-700">
                Centre for Railway Information Systems (CRIS)
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold leading-tight tracking-tight text-[#0b1f3a]">
                Railway Land Asset & GIS Boundary Management Platform
              </h1>

              <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 max-w-2xl">
                Enterprise GIS workspace for Indian Railways zones and divisions to index land
                parcels, map cadastral boundaries, track field surveys, and export spatial reports.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => onEnterWorkspace('dashboard')}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0b1f3a] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] cursor-pointer"
                  >
                    <span>Open Dashboard ({userDisplayName ?? 'Signed In'})</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenSignIn('signin')}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#0b1f3a] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#173563] cursor-pointer"
                    >
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSignIn('signup')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-[#0b1f3a] transition-colors hover:bg-slate-50 cursor-pointer"
                    >
                      <span>Create Account</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Application Modules */}
        <section className="mx-auto max-w-[1180px] px-6 pb-14 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#0b1f3a]">
              Application Modules
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 shadow-2xs">
              <MapIcon className="h-4 w-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-[#0b1f3a]">
                GIS Map & Boundaries
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Interactive Leaflet map to draw, edit, validate, and export railway parcel boundaries.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 shadow-2xs">
              <Table2 className="h-4 w-4 text-[#0b1f3a]" />
              <h3 className="text-sm font-semibold text-[#0b1f3a]">
                Land Asset Register
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Manage railway plots by zone, division, station, area, and status with inline map preview.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 shadow-2xs">
              <Layers className="h-4 w-4 text-blue-700" />
              <h3 className="text-sm font-semibold text-[#0b1f3a]">
                Boundary Management
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Import GeoJSON geometry, verify topology metrics, and track boundary demarcation status.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 shadow-2xs">
              <ClipboardCheck className="h-4 w-4 text-[#0b1f3a]" />
              <h3 className="text-sm font-semibold text-[#0b1f3a]">
                Surveys & Reports
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Track field inspections, review parcel activity, and export structured CSV or GeoJSON reports.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto flex max-w-[1180px] flex-col sm:flex-row items-center justify-between gap-3 px-6 text-xs text-slate-500">
          <span>Centre for Railway Information Systems (CRIS) · Indian Railways</span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://cris.org.in"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0b1f3a] hover:underline"
            >
              CRIS Portal
            </a>
            <a
              href="https://ircep.gov.in"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0b1f3a] hover:underline"
            >
              IRCEP
            </a>
            <a
              href="https://rlda.indianrailways.gov.in"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0b1f3a] hover:underline"
            >
              RLDA
            </a>
            <a
              href="https://indianrailways.gov.in"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#0b1f3a] hover:underline"
            >
              Indian Railways
            </a>
          </div>
        </div>
      </footer>
      {/* Screen Reader Access Modal (GIGW 3.0 / RPwD 2016) */}
      {screenReaderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f3a]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between bg-[#0b1f3a] px-5 py-3.5 text-white">
              <h3 className="text-sm font-semibold">Screen Reader Access (GIGW 3.0)</h3>
              <button
                type="button"
                onClick={() => setScreenReaderOpen(false)}
                aria-label="Close screen reader info"
                className="rounded p-1 text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700 leading-relaxed">
              <p>
                This portal aligns with the Guidelines for Indian Government Websites (GIGW 3.0)
                and WCAG 2.1 Level AA for keyboard navigation and assistive technologies.
              </p>
              <table className="w-full text-left border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Screen Reader</th>
                    <th className="px-3 py-2 font-semibold">Platform</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-3 py-2 font-medium">NVDA / JAWS</td>
                    <td className="px-3 py-2">Windows (Chrome, Edge, Firefox)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">VoiceOver</td>
                    <td className="px-3 py-2">macOS / iOS</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-medium">TalkBack</td>
                    <td className="px-3 py-2">Android</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-[11px] text-slate-500">
                Keyboard shortcuts: <kbd className="font-mono px-1 py-0.5 rounded bg-slate-100 border">Tab</kbd> to navigate controls,{' '}
                <kbd className="font-mono px-1 py-0.5 rounded bg-slate-100 border">Ctrl+K</kbd> inside the workspace for Global Search.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
