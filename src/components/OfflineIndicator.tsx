import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-lg border border-amber-400 dark:border-amber-600 bg-neutral-900 text-white text-xs font-medium flex items-center gap-2 shadow-lg whitespace-nowrap no-print"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FFCC00] shrink-0" />
      <span>ไม่มีสัญญาณอินเทอร์เน็ต · กำลังใช้งานโหมดออฟไลน์</span>
    </div>
  );
}
