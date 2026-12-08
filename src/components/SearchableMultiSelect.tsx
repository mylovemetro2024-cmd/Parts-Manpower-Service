import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { FilterOption } from '../utils/filters';

interface SearchableMultiSelectProps {
  label: string;
  placeholder?: string;
  searchPlaceholder?: string;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  className?: string;
  align?: 'left' | 'right';
  compact?: boolean;
}

export function SearchableMultiSelect({
  label,
  placeholder = 'ทั้งหมด',
  searchPlaceholder = 'พิมพ์ค้นหา...',
  options,
  selected,
  onChange,
  className = '',
  align = 'left',
  compact = false,
}: SearchableMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => {
    if (open) {
      setQuery('');
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 10);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const haystack = `${opt.label} ${opt.subLabel || ''} ${opt.searchText || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const summaryText = useMemo(() => {
    if (selected.length === 0) return placeholder;
    if (selected.length === 1) {
      const found = options.find((o) => o.value === selected[0]);
      return found ? found.label : selected[0];
    }
    return `เลือก ${selected.length} รายการ`;
  }, [selected, options, placeholder]);

  const toggleValue = (val: string) => {
    if (selectedSet.has(val)) {
      onChange(selected.filter((item) => item !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const handleSelectVisible = () => {
    const next = new Set(selected);
    filteredOptions.forEach((opt) => next.add(opt.value));
    onChange(Array.from(next));
  };

  const handleClear = () => {
    onChange([]);
  };

  const hasSelection = selected.length > 0;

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
            <ChevronDown
              className={`text-[#696969] dark:text-neutral-400 shrink-0 transition-transform ${
                compact ? 'w-3.5 h-3.5' : 'w-4 h-4'
              } ${open ? 'rotate-180' : ''}`}
            />
          )}
        </button>

        {hasSelection && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClear();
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
            {/* Mobile Sheet Title */}
            <div className="sm:hidden px-3.5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between bg-white dark:bg-neutral-900">
              <span className="text-sm font-semibold text-black dark:text-white">
                เลือกตัวกรอง: {label}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2.5 py-1 text-xs font-semibold bg-[#FFCC00] text-black rounded-md cursor-pointer"
              >
                เสร็จสิ้น
              </button>
            </div>

            {/* Search Input */}
            <div className="p-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-7 py-2 sm:py-1.5 text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 text-black dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="ล้างคำค้นหา"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 mt-2 px-0.5 text-[11px]">
                <span className="text-[#696969] dark:text-neutral-400 tabular-nums">
                  เลือกแล้ว {selected.length} / {options.length}
                </span>
                <div className="flex items-center gap-3">
                  {filteredOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSelectVisible}
                      className="font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer whitespace-nowrap py-1"
                    >
                      เลือกที่แสดง
                    </button>
                  )}
                  {hasSelection && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer whitespace-nowrap py-1"
                    >
                      ล้าง
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Options List */}
            <div className="max-h-[55vh] sm:max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {filteredOptions.length === 0 ? (
                <div className="py-6 px-3 text-center text-xs text-[#696969] dark:text-neutral-400">
                  ไม่พบข้อมูลที่ตรงกับคำค้นหา
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const checked = selectedSet.has(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleValue(opt.value)}
                      className={`w-full px-3.5 py-2.5 sm:px-3 sm:py-2 min-h-[44px] sm:min-h-0 flex items-center sm:items-start gap-2.5 text-left transition-colors cursor-pointer ${
                        checked
                          ? 'bg-amber-50/60 dark:bg-amber-950/25'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60'
                      }`}
                    >
                      <span
                        className={`sm:mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-[#FFCC00] border-black text-black'
                            : 'border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm sm:text-xs font-medium text-black dark:text-white truncate">
                          {opt.label}
                        </span>
                        {opt.subLabel && (
                          <span className="block text-[11px] text-[#696969] dark:text-neutral-400 truncate mt-0.5">
                            {opt.subLabel}
                          </span>
                        )}
                      </span>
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
