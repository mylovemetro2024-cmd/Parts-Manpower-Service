import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  Info,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { markAllNotificationsRead } from '../services/expenseService';
import { formatThaiDateTime } from '../utils/format';
import { AppNotification, buildUserNotifications } from '../utils/notifications';

const READ_STORAGE_PREFIX = 'metro_cat_read_alerts_';

function readLocalAlertKeys(uid: string): Set<string> {
  if (!uid) return new Set();
  try {
    const raw = localStorage.getItem(`${READ_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveLocalAlertKeys(uid: string, keys: Set<string>) {
  if (!uid) return;
  try {
    // Keep latest 300 keys to prevent unbounded localStorage growth
    const trimmed = Array.from(keys).slice(-300);
    localStorage.setItem(`${READ_STORAGE_PREFIX}${uid}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

interface NotificationBellProps {
  onSelectNotification: (alert: AppNotification) => void;
  buttonClassName?: string;
}

export function NotificationBell({
  onSelectNotification,
  buttonClassName = '',
}: NotificationBellProps) {
  const { staffRequests, expenses, branches, userProfile, effectiveActor, previewMode } =
    useFirebase();
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [localReadKeys, setLocalReadKeys] = useState<Set<string>>(() =>
    readLocalAlertKeys(userProfile?.uid || '')
  );
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLocalReadKeys(readLocalAlertKeys(userProfile?.uid || ''));
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const effectiveRole = effectiveActor?.role || userProfile?.role || 'hr';

  const notifications = useMemo(
    () =>
      buildUserNotifications({
        staffRequests,
        expenses,
        branches,
        userProfile,
        effectiveRole,
      }),
    [staffRequests, expenses, branches, userProfile, effectiveRole]
  );

  const serverReadAtMs = userProfile?.notificationsReadAt?.toMillis?.() ?? 0;

  const isUnread = (alert: AppNotification) => {
    if (localReadKeys.has(alert.versionKey)) return false;
    if (serverReadAtMs > 0 && alert.timestampMs <= serverReadAtMs) return false;
    return true;
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => isUnread(n)).length,
    [notifications, localReadKeys, serverReadAtMs]
  );

  const visibleNotifications = useMemo(
    () => (filterMode === 'unread' ? notifications.filter((n) => isUnread(n)) : notifications),
    [notifications, filterMode, localReadKeys, serverReadAtMs]
  );

  const handleClickAlert = (alert: AppNotification) => {
    if (userProfile?.uid) {
      const next = new Set(localReadKeys);
      next.add(alert.versionKey);
      setLocalReadKeys(next);
      saveLocalAlertKeys(userProfile.uid, next);
    }
    setOpen(false);
    onSelectNotification(alert);
  };

  const handleMarkAllRead = () => {
    if (!userProfile?.uid) return;
    const next = new Set(localReadKeys);
    notifications.forEach((n) => next.add(n.versionKey));
    setLocalReadKeys(next);
    saveLocalAlertKeys(userProfile.uid, next);
    if (!previewMode) {
      void markAllNotificationsRead(userProfile.uid);
    }
  };

  const renderSeverityIcon = (severity: AppNotification['severity']) => {
    switch (severity) {
      case 'urgent':
        return (
          <span className="w-7 h-7 rounded-lg bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </span>
        );
      case 'action':
        return (
          <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </span>
        );
      case 'success':
        return (
          <span className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </span>
        );
      default:
        return (
          <span className="w-7 h-7 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 flex items-center justify-center shrink-0">
            <Info className="w-4 h-4" />
          </span>
        );
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`การแจ้งเตือน (${unreadCount} รายการยังไม่อ่าน)`}
        title="การแจ้งเตือนระบบ"
        className={`relative inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] transition-colors cursor-pointer ${
          buttonClassName || 'min-h-[40px] min-w-[40px] px-2.5'
        }`}
      >
        <Bell className={`w-4 h-4 ${unreadCount > 0 ? 'text-black dark:text-[#FFCC00]' : ''}`} />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="sm:hidden fixed inset-0 z-40 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <div className="fixed inset-x-3 top-14 z-50 sm:inset-x-auto sm:top-auto sm:right-0 sm:absolute sm:z-50 sm:mt-2 sm:w-96 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-black dark:text-[#FFCC00] shrink-0" />
                <span className="text-sm font-bold text-black dark:text-white truncate">
                  การแจ้งเตือน ({unreadCount})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {notifications.length > 0 && unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>อ่านทั้งหมด</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="ปิดการแจ้งเตือน"
                  className="p-1 text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="px-4 py-2 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-1.5 bg-white dark:bg-neutral-900">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black'
                    : 'text-[#696969] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                ทั้งหมด ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  filterMode === 'unread'
                    ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black'
                    : 'text-[#696969] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                ยังไม่อ่าน ({unreadCount})
              </button>
            </div>

            {/* Notification List */}
            <div className="max-h-[60vh] sm:max-h-96 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
              {visibleNotifications.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <CheckCircle2 className="w-7 h-7 text-neutral-300 dark:text-neutral-600 mx-auto" />
                  <p className="text-xs font-medium text-black dark:text-white">
                    {filterMode === 'unread'
                      ? 'อ่านการแจ้งเตือนครบทุกรายการแล้ว'
                      : 'ยังไม่มีการแจ้งเตือนในขณะนี้'}
                  </p>
                  <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                    เมื่อมีรายการรออนุมัติ ถูกตีกลับ หรือถึงเกณฑ์งบประมาณ ระบบจะแจ้งที่นี่ทันที
                  </p>
                </div>
              ) : (
                visibleNotifications.slice(0, 40).map((alert) => {
                  const unread = isUnread(alert);
                  return (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => handleClickAlert(alert)}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                        unread
                          ? 'bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/35'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      {renderSeverityIcon(alert.severity)}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`text-xs leading-snug ${
                              unread
                                ? 'font-bold text-black dark:text-white'
                                : 'font-medium text-black dark:text-neutral-200'
                            }`}
                          >
                            {alert.title}
                          </p>
                          {unread && (
                            <span className="w-2 h-2 rounded-full bg-red-600 shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="text-xs text-[#696969] dark:text-neutral-300 line-clamp-2">
                          {alert.message}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-[#696969] dark:text-neutral-400 pt-0.5">
                          <span className="truncate">{alert.meta}</span>
                          <span className="tabular-nums shrink-0">
                            {formatThaiDateTime(new Date(alert.timestampMs))}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
