import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error';
  message: string;
}

function formatToastMessage(raw: string): string {
  const trimmed = (raw || '').trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: string;
        operationType?: string;
        path?: string | null;
        authInfo?: { email?: string | null };
      };
      if (parsed && typeof parsed.error === 'string') {
        const isPerm = parsed.error.toLowerCase().includes('missing or insufficient permissions');
        const headline = isPerm
          ? 'ไม่มีสิทธิ์ดำเนินการในฐานข้อมูล (Missing or insufficient permissions)'
          : parsed.error;
        const metaParts = [
          parsed.operationType ? `คำสั่ง: ${parsed.operationType}` : '',
          parsed.path ? `เส้นทาง: ${parsed.path}` : '',
          parsed.authInfo?.email ? `บัญชี: ${parsed.authInfo.email}` : '',
        ].filter(Boolean);
        const baseMsg = metaParts.length > 0 ? `${headline} (${metaParts.join(' · ')})` : headline;
        return isPerm
          ? `${baseMsg} — กรุณาอัปเดตและกด Publish Firestore Rules ล่าสุดใน Firebase Console`
          : baseMsg;
      }
    } catch {
      // fall through to raw message
    }
  }
  return raw;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-5 inset-x-4 sm:inset-x-auto sm:right-5 z-[60] flex flex-col gap-2.5 sm:max-w-md sm:w-full pointer-events-none no-print"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-lg border shadow-sm transition-all duration-150 ${
            toast.type === 'success'
              ? 'bg-black dark:bg-neutral-900 text-white border-black dark:border-[#FFCC00]/60'
              : 'bg-red-50 dark:bg-red-950 text-red-900 dark:text-red-200 border-red-200 dark:border-red-800'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-[#FFCC00] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <p className="text-sm font-normal flex-1 min-w-0 leading-snug break-words [overflow-wrap:anywhere]">
            {formatToastMessage(toast.message)}
          </p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="ปิดการแจ้งเตือน"
            className={`p-0.5 rounded hover:opacity-80 cursor-pointer shrink-0 ${
              toast.type === 'success' ? 'text-neutral-300' : 'text-red-500 dark:text-red-300'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
