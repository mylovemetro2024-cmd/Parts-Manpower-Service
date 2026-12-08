import { useState } from 'react';
import {
  BarChart3,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  FileSpreadsheet,
  Menu,
  PanelLeftClose,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { AppNotification } from '../utils/notifications';
import { NotificationBell } from './NotificationBell';
import { TopRightUserMenu } from './TopRightUserMenu';

export type NavTab = 'dashboard' | 'requests' | 'directory' | 'reports' | 'settings';
export type SidebarMode = 'expanded' | 'collapsed' | 'hidden';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenNewRequest: () => void;
  pendingCount: number;
  onSelectNotification: (alert: AppNotification) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  sidebarMode: SidebarMode;
  onChangeSidebarMode: (mode: SidebarMode) => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  onOpenNewRequest,
  pendingCount,
  onSelectNotification,
  onSuccess,
  onError,
  sidebarMode,
  onChangeSidebarMode,
}: SidebarProps) {
  const { activeViewRole } = useFirebase();
  const [logoError, setLogoError] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const canCreateRequest = activeViewRole === 'hr' || activeViewRole === 'admin';

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'แดชบอร์ดภาพรวม', icon: BarChart3 },
    {
      id: 'requests',
      label: 'ติดตามคำขอ (HR ↔ SA)',
      icon: ClipboardList,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    { id: 'directory', label: 'ทำเนียบพนักงานขาย', icon: Users },
    { id: 'reports', label: 'รายงานและติดตามผล', icon: FileSpreadsheet },
  ];

  const handleNav = (id: NavTab) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  const renderFullSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 w-[264px] transition-colors">
      <div className="px-4 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-2">
        <div className="min-w-0">
          {!logoError ? (
            <div className="inline-block dark:bg-white dark:px-2 dark:py-1 dark:rounded-md mb-1.5">
              <img
                src="/assets/aistudio/Metro_Logo__fce8548f.jpg"
                alt="METRO CAT"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-8 w-auto object-contain"
              />
            </div>
          ) : (
            <div className="inline-flex items-center bg-[#FFCC00] text-black font-bold px-3 py-1 text-sm mb-1.5 rounded">
              METRO | CAT
            </div>
          )}
          <p className="text-xs text-[#696969] dark:text-neutral-400">
            ระบบกลาง HR &amp; Parts MKT SA
          </p>
        </div>

        {!isMobileDrawer && (
          <div className="flex items-center gap-1 shrink-0 pt-0.5">
            <button
              type="button"
              onClick={() => onChangeSidebarMode('collapsed')}
              title="ย่อแถบเมนูเหลือเฉพาะไอคอน"
              aria-label="ย่อแถบเมนูเหลือเฉพาะไอคอน"
              className="p-1.5 rounded-lg text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeSidebarMode('hidden')}
              title="ซ่อนแถบเมนู (แสดงผลแบบ Full Screen)"
              aria-label="ซ่อนแถบเมนูเพื่อแสดงผลแบบ Full Screen"
              className="p-1.5 rounded-lg text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="px-4 pt-4 pb-2">
        {canCreateRequest ? (
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenNewRequest();
            }}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>แจ้งเรื่องพนักงานใหม่</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleNav('requests')}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ClipboardList className="w-4 h-4 shrink-0" />
            <span>
              {activeViewRole === 'parts_sa' ? 'ดูคิวงาน Parts MKT SA' : 'ติดตามสถานะคำขอ'}
            </span>
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="เมนูหลัก">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-medium'
                  : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 font-normal'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-[#FFCC00] dark:text-black'
                      : 'text-[#696969] dark:text-neutral-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span
                  className={`text-xs tabular-nums font-semibold px-1.5 py-0.5 rounded ${
                    isActive
                      ? 'bg-[#FFCC00] dark:bg-black text-black dark:text-[#FFCC00]'
                      : 'bg-neutral-200 dark:bg-neutral-700 text-black dark:text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 text-[11px] text-[#696969] dark:text-neutral-500">
        METRO | CAT · Salesperson Lifecycle Hub
      </div>
    </div>
  );

  const collapsedSidebarBody = (
    <div className="flex flex-col items-center h-full bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 w-[68px] py-3 transition-colors">
      <button
        type="button"
        onClick={() => onChangeSidebarMode('expanded')}
        title="ขยายแถบเมนูด้านซ้าย"
        aria-label="ขยายแถบเมนูด้านซ้าย"
        className="w-10 h-10 rounded-lg bg-[#FFCC00] hover:bg-[#F0C000] text-black font-extrabold text-xs tracking-tight flex items-center justify-center cursor-pointer transition-colors"
      >
        MC
      </button>

      <div className="flex flex-col items-center gap-1 mt-2 pb-3 border-b border-neutral-200 dark:border-neutral-800 w-full px-2">
        <button
          type="button"
          onClick={() => onChangeSidebarMode('expanded')}
          title="ขยายแถบเมนู"
          aria-label="ขยายแถบเมนู"
          className="w-10 h-8 rounded-lg flex items-center justify-center text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onChangeSidebarMode('hidden')}
          title="ซ่อนแถบเมนู (Full Screen)"
          aria-label="ซ่อนแถบเมนูเพื่อแสดงผลแบบ Full Screen"
          className="w-10 h-8 rounded-lg flex items-center justify-center text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="pt-3 pb-2">
        <button
          type="button"
          onClick={canCreateRequest ? onOpenNewRequest : () => handleNav('requests')}
          title={canCreateRequest ? 'แจ้งเรื่องพนักงานใหม่' : 'ดูคิวงาน'}
          aria-label={canCreateRequest ? 'แจ้งเรื่องพนักงานใหม่' : 'ดูคิวงาน'}
          className="w-10 h-10 flex items-center justify-center bg-[#FFCC00] hover:bg-[#F0C000] text-black rounded-lg transition-colors cursor-pointer"
        >
          {canCreateRequest ? <Plus className="w-4 h-4" /> : <ClipboardList className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 flex flex-col items-center gap-1.5 py-2 overflow-y-auto w-full px-2" aria-label="เมนูหลัก">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              title={item.label}
              aria-label={item.label}
              className={`relative w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isActive
                  ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black'
                  : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <Icon
                className={`w-4 h-4 ${
                  isActive ? 'text-[#FFCC00] dark:text-black' : 'text-[#696969] dark:text-neutral-400'
                }`}
              />
              {item.badge !== undefined && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FFCC00] text-black border border-white dark:border-neutral-900 text-[10px] font-bold tabular-nums flex items-center justify-center">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar (Expanded / Collapsed / Hidden for Full Screen) */}
      {sidebarMode !== 'hidden' && (
        <aside className="hidden lg:block lg:sticky lg:top-0 lg:h-dvh shrink-0 no-print">
          {sidebarMode === 'collapsed'
            ? collapsedSidebarBody
            : renderFullSidebarBody(false)}
        </aside>
      )}

      {/* Mobile Top Bar & Drawer */}
      <div className="lg:hidden border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md px-3 py-1.5 flex items-center justify-between sticky top-0 z-30 no-print transition-colors">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="เปิดเมนู"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center -ml-1 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-bold text-black dark:text-white tracking-tight truncate">
            METRO | CAT ศูนย์ประสานงานพนักงานขาย
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <NotificationBell onSelectNotification={onSelectNotification} />
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-label="ตั้งค่าสาขาและสิทธิ์"
            title="ตั้งค่าสาขาและสิทธิ์"
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
          <TopRightUserMenu
            onOpenSettings={() => onSelectTab('settings')}
            onSuccess={onSuccess}
            onError={onError}
          />
        </div>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full flex">
            {renderFullSidebarBody(true)}
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="ปิดเมนู"
              className="m-3 p-2 bg-white dark:bg-neutral-900 text-black dark:text-white rounded-lg h-10 w-10 flex items-center justify-center shadow-sm cursor-pointer border border-neutral-200 dark:border-neutral-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
