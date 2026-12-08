import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          variant === 'compact'
            ? 'inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 min-h-[44px] rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-black dark:hover:border-[#FFCC00] text-black dark:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap'
            : 'w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[44px] rounded-lg border border-black dark:border-[#FFCC00] bg-neutral-50 dark:bg-neutral-800 hover:bg-[#FFCC00] hover:text-black dark:hover:bg-[#FFCC00] dark:hover:text-black text-black dark:text-[#FFCC00] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap'
        }
      >
        {isIOS && !isInstallable ? (
          <Smartphone className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>{isIOS && !isInstallable ? 'เพิ่มแอปลงหน้าจอ iPhone' : 'ติดตั้งแอปลงมือถือ'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          onClick={() => setShowIOSGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-label="วิธีติดตั้งแอปลง iPhone / iPad"
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-neutral-900 rounded-t-2xl sm:rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-bold text-black dark:text-white">
                  ติดตั้ง METRO | CAT บน iPhone / iPad
                </p>
                <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                  เพิ่มเป็นแอปบนหน้าจอโฮมเพื่อเปิดใช้งานเต็มจอได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="ปิดคำแนะนำ"
                className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-black dark:text-neutral-200">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700">
                <span className="w-6 h-6 rounded-full bg-[#FFCC00] text-black text-xs font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div className="space-y-1">
                  <p className="font-medium flex items-center gap-1.5">
                    <span>แตะปุ่มแชร์</span>
                    <Share className="w-4 h-4 text-sky-600 dark:text-sky-400 inline" />
                    <span>ในแถบเบราว์เซอร์ Safari</span>
                  </p>
                  <p className="text-xs text-[#696969] dark:text-neutral-400">
                    ไอคอนสี่เหลี่ยมมีลูกศรชี้ขึ้นด้านล่างหรือด้านบนหน้าจอ
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700">
                <span className="w-6 h-6 rounded-full bg-[#FFCC00] text-black text-xs font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div className="space-y-1">
                  <p className="font-medium flex items-center gap-1.5">
                    <span>เลือก</span>
                    <PlusSquare className="w-4 h-4 text-black dark:text-[#FFCC00] inline" />
                    <span>&ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (Add to Home Screen)</span>
                  </p>
                  <p className="text-xs text-[#696969] dark:text-neutral-400">
                    แล้วกด &ldquo;เพิ่ม&rdquo; มุมขวาบน แอป METRO CAT จะปรากฏบนหน้าจอมือถือ
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black font-semibold text-sm rounded-lg cursor-pointer"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </>
  );
}
