import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { formatThaiDate, getTodayIsoDate } from '../utils/format';

interface DateRangeFilterProps {
  label?: string;
  dateFrom: string;
  dateTo: string;
  onChange: (dateFrom: string, dateTo: string) => void;
  className?: string;
  align?: 'left' | 'right';
  compact?: boolean;
}

function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function DateRangeFilter({
  label = 'วันที่',
  dateFrom,
  dateTo,
  onChange,
  className = '',
  align = 'left',
  compact = false,
}: DateRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const hasSelection = Boolean(dateFrom || dateTo);

  const summaryText = useMemo(() => {
    if (!dateFrom && !dateTo) return 'ทุกวันที่';
    if (dateFrom && dateTo) {
      if (dateFrom === dateTo) return formatThaiDate(dateFrom);
      return `${formatThaiDate(dateFrom)} - ${formatThaiDate(dateTo)}`;
    }
    if (dateFrom) return `ตั้งแต่ ${formatThaiDate(dateFrom)}`;
    return `ถึง ${formatThaiDate(dateTo)}`;
  }, [dateFrom, dateTo]);

  const applyToday = () => {
    const today = getTodayIsoDate();
    onChange(today, today);
  };

  const applyLast7Days = () => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 6);
    onChange(toIsoDate(start), toIsoDate(end));
  };

  const applyThisMonth = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    onChange(toIsoDate(start), toIsoDate(end));
  };

  const applyLastMonth = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    onChange(toIsoDate(start), toIsoDate(end));
  };

  const handleFromChange = (val: string) => {
    if (val && dateTo && val > dateTo) {
      onChange(val, val);
    } else {
      onChange(val, dateTo);
    }
  };

  const handleToChange = (val: string) => {
    if (val && dateFrom && val < dateFrom) {
      onChange(val, val);
    } else {
      onChange(dateFrom, val);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={`กรอง${label}`}
          className={`w-full flex items-center justify-between gap-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
            compact ? 'px-2 py-1.5 min-h-[36px] text-xs' : 'px-3 py-2 text-sm'
          } ${
            hasSelection ? (compact ? 'pr-6' : 'pr-8') : compact ? 'pr-2' : 'pr-3'
          } ${
            open
              ? 'border-black dark:border-[#FFCC00] bg-white dark:bg-neutral-900'
              : hasSelection
              ? 'border-[#FFCC00] bg-amber-50/60 dark:bg-amber-950/30 text-black dark:text-white'
              : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-black dark:text-white hover:border-neutral-400 dark:hover:border-neutral-500'
          }`}
        >
          <span className="truncate flex items-center gap-1 min-w-0">
            <span
              className={`font-medium text-[#696969] dark:text-neutral-400 shrink-0 ${
                compact ? 'text-[11px]' : 'text-xs'
              }`}
            >
              {label}:
            </span>
            <span
              className={`truncate ${compact ? 'text-xs' : 'text-sm'} ${
                hasSelection
                  ? 'font-semibold text-black dark:text-white'
                  : 'font-normal text-black dark:text-neutral-200'
              }`}
            >
              {summaryText}
            </span>
          </span>
          {!hasSelection && (
            <Calendar
              className={`text-[#696969] dark:text-neutral-400 shrink-0 ${
                compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
              }`}
            />
          )}
        </button>

        {hasSelection && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('', '');
            }}
            aria-label={`ล้างตัวกรอง${label}`}
            title={`ล้างตัวกรอง${label}`}
            className={`absolute top-1/2 -translate-y-1/2 rounded hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70 text-[#696969] dark:text-neutral-300 cursor-pointer ${
              compact ? 'right-1 p-0.5' : 'right-2 p-1'
            }`}
          >
            <X className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
          </button>
        )}
      </div>

      {open && (
        <>
          <div
            className="sm:hidden fixed inset-0 z-40 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <div
            className={`fixed inset-x-3 top-1/2 -translate-y-1/2 z-50 sm:translate-y-0 sm:inset-x-auto sm:top-auto sm:absolute sm:z-40 sm:mt-1.5 sm:w-80 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-xl sm:shadow-lg overflow-hidden ${
              align === 'right' ? 'sm:right-0' : 'sm:left-0'
            }`}
          >
            <div className="px-3.5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-[#FAFAFA] dark:bg-neutral-950">
              <span className="text-xs font-semibold text-black dark:text-white">
                กรองช่วงวันที่ตามบิล/ใบเสร็จ
              </span>
              <div className="flex items-center gap-2">
                {hasSelection && (
                  <button
                    type="button"
                    onClick={() => onChange('', '')}
                    className="text-[11px] font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    ล้าง
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#FFCC00] text-black rounded-md cursor-pointer"
                >
                  ตกลง
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={applyToday}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  วันนี้
                </button>
                <button
                  type="button"
                  onClick={applyLast7Days}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  7 วันล่าสุด
                </button>
                <button
                  type="button"
                  onClick={applyThisMonth}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  เดือนนี้
                </button>
                <button
                  type="button"
                  onClick={applyLastMonth}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  เดือนที่ผ่านมา
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#696969] dark:text-neutral-400 mb-1">
                    ตั้งแต่วันที่
                  </label>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => handleFromChange(e.target.value)}
                    className="w-full px-3 py-2 sm:py-1.5 text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#696969] dark:text-neutral-400 mb-1">
                    ถึงวันที่ (ปล่อยว่างหากดูตั้งแต่เริ่มต้น หรือเลือกวันเดียว)
                  </label>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => handleToChange(e.target.value)}
                    className="w-full px-3 py-2 sm:py-1.5 text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums"
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
