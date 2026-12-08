import {
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  Plus,
  Users,
} from 'lucide-react';
import { NavTab } from './Sidebar';

interface MobileBottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenNewRequest: () => void;
  pendingCount: number;
  canCreateRequest: boolean;
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  onOpenNewRequest,
  pendingCount,
  canCreateRequest,
}: MobileBottomNavProps) {
  const leftItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'ภาพรวม', icon: BarChart3 },
    {
      id: 'requests',
      label: 'คำขอ',
      icon: ClipboardList,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
  ];

  const rightItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'directory', label: 'ทำเนียบ', icon: Users },
    { id: 'reports', label: 'รายงาน', icon: FileSpreadsheet },
  ];

  const renderTabButton = (item: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-0 flex-1 py-1.5 transition-colors cursor-pointer ${
          isActive
            ? 'text-black dark:text-[#FFCC00] font-semibold'
            : 'text-[#696969] dark:text-neutral-400'
        }`}
      >
        <span className="relative inline-flex items-center justify-center">
          <Icon className="w-5 h-5" />
          {item.badge !== undefined && (
            <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FFCC00] text-black text-[10px] font-bold tabular-nums flex items-center justify-center border border-black/15">
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          )}
        </span>
        <span className="text-[11px] leading-none truncate max-w-full px-1">
          {item.label}
        </span>
        {isActive && (
          <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-black dark:bg-[#FFCC00]" />
        )}
      </button>
    );
  };

  return (
    <nav
      aria-label="เมนูด่วนสมาร์ทโฟน"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] no-print"
    >
      <div className="flex items-center justify-between h-14 px-1.5 max-w-lg mx-auto">
        {leftItems.map(renderTabButton)}

        {canCreateRequest && (
          <div className="flex items-center justify-center px-1 shrink-0">
            <button
              type="button"
              onClick={onOpenNewRequest}
              aria-label="แจ้งเรื่องพนักงานใหม่"
              className="inline-flex items-center justify-center gap-1 px-3 min-h-[44px] rounded-xl bg-[#FFCC00] hover:bg-[#F0C000] active:scale-[0.98] text-black text-xs font-bold transition-all cursor-pointer shadow-sm whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>แจ้งเรื่อง</span>
            </button>
          </div>
        )}

        {rightItems.map(renderTabButton)}
      </div>
    </nav>
  );
}
