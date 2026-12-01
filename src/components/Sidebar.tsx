import {
  ClipboardCheck,
  FileBarChart2,
  Home,
  LayoutDashboard,
  Layers,
  Map as MapIcon,
  Settings,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { SidebarSection, UserRole } from '../types/cris.ts';

interface SidebarProps {
  activeSection: SidebarSection;
  onSelect: (section: SidebarSection) => void;
  onReturnHome: () => void;
  userRole: UserRole;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const BASE_NAV_ITEMS: {
  id: SidebarSection;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'map', label: 'GIS Map', icon: MapIcon },
  { id: 'assets', label: 'Land Assets', icon: Table2 },
  { id: 'boundaries', label: 'Boundary Management', icon: Layers },
  { id: 'surveys', label: 'Surveys', icon: ClipboardCheck },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'users', label: 'User Management', icon: Users, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  onReturnHome,
  userRole,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const visibleItems = BASE_NAV_ITEMS.filter(
    (item) => !item.adminOnly || userRole === 'ADMIN'
  );

  const navContent = (
    <div className="flex h-full w-64 flex-col bg-[#0b1f3a] text-slate-100 select-none border-r border-slate-800">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5"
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
          <div>
            <div className="text-sm font-semibold tracking-tight text-white whitespace-nowrap">
              CRIS Land GIS
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap">
              Indian Railways
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded p-1 text-slate-300 hover:bg-white/10 lg:hidden cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Home Return */}
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            onReturnHome();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <Home className="h-3.5 w-3.5 text-blue-400" />
          <span>Portal Home</span>
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Main navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-[#0b1f3a] shadow-sm font-semibold'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? 'text-blue-700' : 'text-slate-400'
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Role Summary Footer */}
      <div className="border-t border-white/10 px-4 py-3.5 text-xs text-slate-300">
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Active Role</span>
          <span className="font-mono font-semibold text-white">{userRole}</span>
        </div>
        <div className="mt-1 text-[11px] text-slate-400">
          {userRole === 'ADMIN'
            ? 'Admin · Full Access'
            : userRole === 'OFFICER'
              ? 'Officer · Create & Edit'
              : 'Viewer · Read-Only'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0b1f3a]/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full shadow-2xl">{navContent}</aside>
        </div>
      )}
    </>
  );
}
