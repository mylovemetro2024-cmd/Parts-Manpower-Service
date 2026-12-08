import { useMemo, useState } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { METRO_REGIONS } from '../data/metroCatMasterData';
import {
  Branch,
  ExpenseClaim,
  isInactiveExpenseStatus,
  MAIN_CATEGORY_LABELS,
  MainCategory,
  SUBCATEGORIES_BY_MAIN,
} from '../types/expense';
import {
  formatRegionLabel,
  formatThaiMonthLabel,
  formatTHB,
  formatTHBCompact,
  resolveExpenseRegion,
} from '../utils/format';

const SHORT_REGION_LABELS: Record<string, string> = {
  HQ: 'HQ',
  Central: 'ภาคกลาง',
  East: 'ตะวันออก',
  North: 'ภาคเหนือ',
  'Upper NE': 'อีสานบน',
  'Lower NE': 'อีสานล่าง',
  West: 'ตะวันตก',
  South: 'ภาคใต้',
  ไม่ระบุภาค: 'ไม่ระบุ',
};

function formatShortThaiMonth(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('th-TH', {
    month: 'short',
    year: '2-digit',
  }).format(date);
}

function niceAxisMax(rawMax: number): number {
  if (rawMax <= 0) return 10000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let step = 1;
  if (normalized <= 1.2) step = 1.2;
  else if (normalized <= 1.5) step = 1.5;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 2.5) step = 2.5;
  else if (normalized <= 3) step = 3;
  else if (normalized <= 4) step = 4;
  else if (normalized <= 5) step = 5;
  else if (normalized <= 6) step = 6;
  else if (normalized <= 8) step = 8;
  else step = 10;
  return Math.ceil(step * magnitude);
}

// ============================================================================
// 1. Monthly Reimbursement Stacked Bar + Trend Line Chart
// ============================================================================

interface MonthlyTrendComboChartProps {
  expenses: ExpenseClaim[];
  selectedYears: string[];
  selectedMonths: string[];
  onToggleYearMonth: (ym: string) => void;
}

interface MonthDatum {
  ym: string;
  label: string;
  shortLabel: string;
  fieldOps: number;
  branchInternal: number;
  total: number;
  count: number;
  momPct: number | null;
}

export function MonthlyTrendComboChart({
  expenses,
  selectedYears,
  selectedMonths,
  onToggleYearMonth,
}: MonthlyTrendComboChartProps) {
  const { isDark } = useTheme();
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);

  const monthlyData = useMemo<MonthDatum[]>(() => {
    const active = expenses.filter(
      (e) => !isInactiveExpenseStatus(e.status) && e.expenseDate?.length >= 7
    );
    const map = new Map<string, { fieldOps: number; branchInternal: number; count: number }>();

    active.forEach((e) => {
      const ym = e.expenseDate.slice(0, 7);
      const curr = map.get(ym) || { fieldOps: 0, branchInternal: 0, count: 0 };
      if (e.mainCategory === 'field_ops') curr.fieldOps += e.amount;
      else curr.branchInternal += e.amount;
      curr.count += 1;
      map.set(ym, curr);
    });

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    const recentKeys = sortedKeys.slice(-12);

    return recentKeys.map((ym, idx) => {
      const row = map.get(ym)!;
      const total = row.fieldOps + row.branchInternal;
      let momPct: number | null = null;
      if (idx > 0) {
        const prevRow = map.get(recentKeys[idx - 1])!;
        const prevTotal = prevRow.fieldOps + prevRow.branchInternal;
        if (prevTotal > 0) {
          momPct = ((total - prevTotal) / prevTotal) * 100;
        }
      }
      return {
        ym,
        label: formatThaiMonthLabel(ym),
        shortLabel: formatShortThaiMonth(ym),
        fieldOps: row.fieldOps,
        branchInternal: row.branchInternal,
        total,
        count: row.count,
        momPct,
      };
    });
  }, [expenses]);

  const maxTotal = useMemo(() => {
    const raw = monthlyData.reduce((m, d) => Math.max(m, d.total), 0);
    return niceAxisMax(raw);
  }, [monthlyData]);

  const avgMonthly = useMemo(() => {
    if (monthlyData.length === 0) return 0;
    const sum = monthlyData.reduce((s, d) => s + d.total, 0);
    return sum / monthlyData.length;
  }, [monthlyData]);

  const isYmSelected = (ym: string) => {
    if (selectedYears.length === 0 && selectedMonths.length === 0) return false;
    const [y, m] = ym.split('-');
    const yearMatch = selectedYears.length === 0 || selectedYears.includes(y);
    const monthMatch = selectedMonths.length === 0 || selectedMonths.includes(m);
    return yearMatch && monthMatch;
  };

  const hasDateFilter = selectedYears.length > 0 || selectedMonths.length > 0;

  const activeDatum = useMemo(() => {
    if (hoveredYm) {
      return monthlyData.find((d) => d.ym === hoveredYm) || null;
    }
    if (hasDateFilter) {
      const matched = monthlyData.filter((d) => isYmSelected(d.ym));
      if (matched.length > 0) return matched[matched.length - 1];
    }
    return monthlyData[monthlyData.length - 1] || null;
  }, [hoveredYm, monthlyData, hasDateFilter, selectedYears, selectedMonths]);

  // SVG coordinate system
  const slotWidth = Math.max(66, Math.min(110, 760 / Math.max(monthlyData.length, 1)));
  const marginLeft = 74;
  const marginRight = 24;
  const marginTop = 24;
  const marginBottom = 36;
  const plotHeight = 180;
  const plotWidth = Math.max(520, monthlyData.length * slotWidth);
  const svgWidth = marginLeft + plotWidth + marginRight;
  const svgHeight = marginTop + plotHeight + marginBottom;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const barWidth = Math.min(36, Math.max(20, slotWidth * 0.48));

  const points = monthlyData.map((d, idx) => {
    const cx = marginLeft + idx * slotWidth + slotWidth / 2;
    const cy = marginTop + plotHeight - (d.total / maxTotal) * plotHeight;
    return { cx, cy, datum: d };
  });

  const trendPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`)
    .join(' ');

  const gridStroke = isDark ? '#262626' : '#E5E5E5';
  const axisTextColor = isDark ? '#A3A3A3' : '#696969';
  const branchInternalBarColor = isDark ? '#E5E5E5' : '#171717';
  const trendColor = isDark ? '#FB7185' : '#DC2626';
  const nodeFill = isDark ? '#171717' : '#FFFFFF';

  return (
    <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-base font-semibold text-black dark:text-white">
            แนวโน้มการเบิกจ่ายรายเดือน (กราฟแท่งและเส้นเทรนด์)
          </h2>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            แสดงยอดรวมแต่ละเดือนแยกตามหมวดหมู่หลัก พร้อมเส้นแนวโน้มการเปลี่ยนแปลง (คลิกแท่งกราฟเพื่อกรองเดือน)
          </p>
        </div>

        {/* Legend & Avg summary */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-[#FFCC00] inline-block shrink-0" />
            <span>นอกสถานที่</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-[#171717] dark:bg-neutral-200 inline-block shrink-0" />
            <span>ภายในสาขา</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-4 h-0.5 bg-red-600 dark:bg-rose-400 inline-block shrink-0" />
            <span>เส้นเทรนด์ยอดรวม</span>
          </div>
          {monthlyData.length > 0 && (
            <span className="text-[#696969] dark:text-neutral-400 tabular-nums border-l border-neutral-200 dark:border-neutral-700 pl-3">
              เฉลี่ย {formatTHBCompact(avgMonthly)}/เดือน
            </span>
          )}
        </div>
      </div>

      {monthlyData.length === 0 ? (
        <div className="py-16 text-center text-sm text-[#696969] dark:text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg">
          ยังไม่มีข้อมูลค่าใช้จ่ายสำหรับสร้างกราฟรายเดือนตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          {/* Active / Hovered Detail Bar */}
          {activeDatum && (
            <div className="mb-4 px-4 py-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-black dark:text-white text-sm">
                  {activeDatum.label}
                </span>
                <span className="text-black dark:text-white font-semibold tabular-nums">
                  รวม {formatTHB(activeDatum.total)}
                </span>
                <span className="text-[#696969] dark:text-neutral-400 tabular-nums">
                  นอกสถานที่ {formatTHBCompact(activeDatum.fieldOps)} · ภายในสาขา{' '}
                  {formatTHBCompact(activeDatum.branchInternal)} · {activeDatum.count} รายการ
                </span>
              </div>

              {activeDatum.momPct !== null ? (
                <span
                  className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                    activeDatum.momPct > 0
                      ? 'text-red-700 dark:text-rose-400'
                      : activeDatum.momPct < 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#696969] dark:text-neutral-400'
                  }`}
                >
                  {activeDatum.momPct > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : activeDatum.momPct < 0 ? (
                    <TrendingDown className="w-3.5 h-3.5" />
                  ) : (
                    <Minus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activeDatum.momPct > 0 ? '+' : ''}
                    {activeDatum.momPct.toFixed(1)}% เทียบเดือนก่อน
                  </span>
                </span>
              ) : (
                <span className="text-[#696969] dark:text-neutral-500">เดือนเริ่มต้นในช่วงที่แสดง</span>
              )}
            </div>
          )}

          {/* Responsive SVG Chart */}
          <div className="w-full overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[560px] h-auto select-none"
              role="img"
              aria-label="กราฟแท่งและเส้นแนวโน้มค่าใช้จ่ายรายเดือน"
            >
              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yTicks.map((ratio) => {
                const y = marginTop + plotHeight - ratio * plotHeight;
                const val = maxTotal * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={marginLeft}
                      y1={y}
                      x2={marginLeft + plotWidth}
                      y2={y}
                      stroke={gridStroke}
                      strokeDasharray={ratio === 0 ? undefined : '4 4'}
                      strokeWidth={1}
                    />
                    <text
                      x={marginLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fill={axisTextColor}
                      fontSize={11}
                      className="tabular-nums"
                    >
                      {formatTHBCompact(val)}
                    </text>
                  </g>
                );
              })}

              {/* Stacked Bars */}
              {points.map(({ cx, datum }) => {
                const totalHeight = (datum.total / maxTotal) * plotHeight;
                const fieldHeight = (datum.fieldOps / maxTotal) * plotHeight;
                const branchHeight = Math.max(0, totalHeight - fieldHeight);
                const x = cx - barWidth / 2;
                const yBranch = marginTop + plotHeight - totalHeight;
                const yField = marginTop + plotHeight - fieldHeight;

                const isSelected = hasDateFilter && isYmSelected(datum.ym);
                const isDimmed =
                  (hasDateFilter && !isSelected) ||
                  (hoveredYm !== null && hoveredYm !== datum.ym);

                return (
                  <g
                    key={datum.ym}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredYm(datum.ym)}
                    onMouseLeave={() => setHoveredYm(null)}
                    onClick={() => onToggleYearMonth(datum.ym)}
                    opacity={isDimmed ? 0.45 : 1}
                  >
                    {/* Invisible hover hit area */}
                    <rect
                      x={cx - slotWidth / 2}
                      y={marginTop}
                      width={slotWidth}
                      height={plotHeight + marginBottom}
                      fill="transparent"
                    />

                    {/* Selected month column highlight */}
                    {isSelected && (
                      <rect
                        x={x - 5}
                        y={marginTop - 4}
                        width={barWidth + 10}
                        height={plotHeight + 8}
                        rx={6}
                        fill={isDark ? 'rgba(255,204,0,0.12)' : 'rgba(255,204,0,0.18)'}
                        stroke="#FFCC00"
                        strokeWidth={1}
                      />
                    )}

                    {/* Branch Internal Bar (Top segment) */}
                    {branchHeight > 0 && (
                      <rect
                        x={x}
                        y={yBranch}
                        width={barWidth}
                        height={branchHeight}
                        rx={fieldHeight === 0 ? 4 : 0}
                        fill={branchInternalBarColor}
                      />
                    )}

                    {/* Field Ops Bar (Bottom segment) */}
                    {fieldHeight > 0 && (
                      <rect
                        x={x}
                        y={yField}
                        width={barWidth}
                        height={fieldHeight}
                        fill="#FFCC00"
                      />
                    )}

                    {/* Compact value label above bar */}
                    {datum.total > 0 && (
                      <text
                        x={cx}
                        y={Math.max(marginTop - 6, yBranch - 10)}
                        textAnchor="middle"
                        fill={isDark ? '#E5E5E5' : '#171717'}
                        fontSize={10}
                        fontWeight={600}
                        className="tabular-nums"
                      >
                        {formatTHBCompact(datum.total)}
                      </text>
                    )}

                    {/* X-axis label */}
                    <text
                      x={cx}
                      y={marginTop + plotHeight + 20}
                      textAnchor="middle"
                      fill={isSelected ? (isDark ? '#FFCC00' : '#000000') : axisTextColor}
                      fontSize={11}
                      fontWeight={isSelected ? 700 : 500}
                    >
                      {datum.shortLabel}
                    </text>
                  </g>
                );
              })}

              {/* Trend Line Overlay */}
              {points.length > 1 && (
                <path
                  d={trendPath}
                  fill="none"
                  stroke={trendColor}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                />
              )}

              {/* Trend Line Nodes */}
              {points.map(({ cx, cy, datum }) => {
                const isActive = hoveredYm === datum.ym || (hasDateFilter && isYmSelected(datum.ym));
                return (
                  <circle
                    key={`node-${datum.ym}`}
                    cx={cx}
                    cy={cy}
                    r={isActive ? 5.5 : 4}
                    fill={nodeFill}
                    stroke={trendColor}
                    strokeWidth={2.5}
                    pointerEvents="none"
                  />
                );
              })}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 2. Bar Chart by Region (แยกตามภาค)
// ============================================================================

interface RegionBarChartProps {
  expenses: ExpenseClaim[];
  branches: Branch[];
  selectedRegions: string[];
  onToggleRegion: (region: string) => void;
  onClearRegions: () => void;
}

export function RegionBarChart({
  expenses,
  branches,
  selectedRegions,
  onToggleRegion,
  onClearRegions,
}: RegionBarChartProps) {
  const { isDark } = useTheme();
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);

  const regionData = useMemo(() => {
    const active = expenses.filter((e) => !isInactiveExpenseStatus(e.status));
    const map = new Map<string, { fieldOps: number; branchInternal: number; count: number }>();

    METRO_REGIONS.forEach((r) => {
      map.set(r, { fieldOps: 0, branchInternal: 0, count: 0 });
    });

    active.forEach((e) => {
      const reg = resolveExpenseRegion(e, branches);
      const curr = map.get(reg) || { fieldOps: 0, branchInternal: 0, count: 0 };
      if (e.mainCategory === 'field_ops') curr.fieldOps += e.amount;
      else curr.branchInternal += e.amount;
      curr.count += 1;
      map.set(reg, curr);
    });

    const grandTotal = active.reduce((s, e) => s + e.amount, 0);

    return Array.from(map.entries())
      .map(([region, val]) => {
        const total = val.fieldOps + val.branchInternal;
        return {
          region,
          label: formatRegionLabel(region),
          shortLabel: SHORT_REGION_LABELS[region] || region,
          ...val,
          total,
          sharePct: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
        };
      })
      .filter((row) => selectedRegions.length === 0 || selectedRegions.includes(row.region))
      .sort((a, b) => b.total - a.total);
  }, [expenses, branches, selectedRegions]);

  const maxTotal = useMemo(() => {
    const raw = regionData.reduce((m, r) => Math.max(m, r.total), 0);
    return niceAxisMax(raw);
  }, [regionData]);

  const activeDatum = useMemo(() => {
    if (hoveredRegion) return regionData.find((r) => r.region === hoveredRegion) || null;
    if (selectedRegions.length > 0) {
      return regionData.find((r) => selectedRegions.includes(r.region)) || regionData[0] || null;
    }
    return regionData[0] || null;
  }, [hoveredRegion, regionData, selectedRegions]);

  const slotWidth = Math.max(66, 520 / Math.max(regionData.length, 1));
  const marginLeft = 70;
  const marginRight = 16;
  const marginTop = 22;
  const marginBottom = 34;
  const plotHeight = 185;
  const plotWidth = regionData.length * slotWidth;
  const svgWidth = marginLeft + plotWidth + marginRight;
  const svgHeight = marginTop + plotHeight + marginBottom;
  const barWidth = Math.min(34, slotWidth * 0.5);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const gridStroke = isDark ? '#262626' : '#E5E5E5';
  const axisTextColor = isDark ? '#A3A3A3' : '#696969';
  const branchInternalBarColor = isDark ? '#E5E5E5' : '#171717';

  return (
    <div className="h-full p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-black dark:text-white">
              กราฟแท่งเปรียบเทียบรายภาค
            </h2>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              คลิกที่แท่งภาคเพื่อกรองข้อมูลเฉพาะภาคนั้น
            </p>
          </div>
          {selectedRegions.length > 0 && (
            <button
              type="button"
              onClick={onClearRegions}
              className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
            >
              แสดงทุกภาค
            </button>
          )}
        </div>

        {activeDatum && (
          <div className="mb-3 px-3.5 py-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-black dark:text-white">{activeDatum.label}</span>
            <span className="tabular-nums text-black dark:text-neutral-200 font-medium">
              {formatTHB(activeDatum.total)} ({activeDatum.sharePct.toFixed(1)}% · {activeDatum.count}{' '}
              รายการ)
            </span>
          </div>
        )}

        <div className="w-full overflow-x-auto pb-1">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full min-w-[460px] h-auto select-none"
            role="img"
            aria-label="กราฟแท่งเปรียบเทียบค่าใช้จ่ายแยกตามภาค"
          >
            {yTicks.map((ratio) => {
              const y = marginTop + plotHeight - ratio * plotHeight;
              return (
                <g key={ratio}>
                  <line
                    x1={marginLeft}
                    y1={y}
                    x2={marginLeft + plotWidth}
                    y2={y}
                    stroke={gridStroke}
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                    strokeWidth={1}
                  />
                  <text
                    x={marginLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill={axisTextColor}
                    fontSize={10.5}
                    className="tabular-nums"
                  >
                    {formatTHBCompact(maxTotal * ratio)}
                  </text>
                </g>
              );
            })}

            {regionData.map((d, idx) => {
              const cx = marginLeft + idx * slotWidth + slotWidth / 2;
              const totalH = (d.total / maxTotal) * plotHeight;
              const fieldH = (d.fieldOps / maxTotal) * plotHeight;
              const branchH = Math.max(0, totalH - fieldH);
              const x = cx - barWidth / 2;
              const yBranch = marginTop + plotHeight - totalH;
              const yField = marginTop + plotHeight - fieldH;
              const isSelected = selectedRegions.includes(d.region);
              const isDimmed =
                (selectedRegions.length > 0 && !isSelected) ||
                (hoveredRegion !== null && hoveredRegion !== d.region);

              return (
                <g
                  key={d.region}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredRegion(d.region)}
                  onMouseLeave={() => setHoveredRegion(null)}
                  onClick={() => onToggleRegion(d.region)}
                  opacity={isDimmed ? 0.4 : 1}
                >
                  <rect
                    x={cx - slotWidth / 2}
                    y={marginTop}
                    width={slotWidth}
                    height={plotHeight + marginBottom}
                    fill="transparent"
                  />

                  {isSelected && (
                    <rect
                      x={x - 4}
                      y={marginTop - 4}
                      width={barWidth + 8}
                      height={plotHeight + 8}
                      rx={5}
                      fill={isDark ? 'rgba(255,204,0,0.12)' : 'rgba(255,204,0,0.18)'}
                      stroke="#FFCC00"
                      strokeWidth={1}
                    />
                  )}

                  {branchH > 0 && (
                    <rect
                      x={x}
                      y={yBranch}
                      width={barWidth}
                      height={branchH}
                      fill={branchInternalBarColor}
                    />
                  )}
                  {fieldH > 0 && (
                    <rect x={x} y={yField} width={barWidth} height={fieldH} fill="#FFCC00" />
                  )}

                  {d.total > 0 && (
                    <text
                      x={cx}
                      y={Math.max(marginTop - 5, yBranch - 6)}
                      textAnchor="middle"
                      fill={isDark ? '#E5E5E5' : '#171717'}
                      fontSize={10}
                      fontWeight={600}
                      className="tabular-nums"
                    >
                      {formatTHBCompact(d.total)}
                    </text>
                  )}

                  <text
                    x={cx}
                    y={marginTop + plotHeight + 18}
                    textAnchor="middle"
                    fill={isSelected ? (isDark ? '#FFCC00' : '#000000') : axisTextColor}
                    fontSize={10.5}
                    fontWeight={isSelected ? 700 : 500}
                  >
                    {d.shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. Bar Chart by Branch (แยกตามสาขา)
// ============================================================================

interface BranchBarChartProps {
  expenses: ExpenseClaim[];
  branches: Branch[];
  selectedBranches: string[];
  onToggleBranch: (branchId: string) => void;
}

export function BranchBarChart({
  expenses,
  branches,
  selectedBranches,
  onToggleBranch,
}: BranchBarChartProps) {
  const [showAllBranches, setShowAllBranches] = useState(false);

  const branchRows = useMemo(() => {
    const active = expenses.filter((e) => !isInactiveExpenseStatus(e.status));
    const map = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        branchCode: string;
        region: string;
        fieldOps: number;
        branchInternal: number;
        count: number;
      }
    >();

    branches
      .filter((b) => b.isActive)
      .forEach((b) => {
        map.set(b.id, {
          branchId: b.id,
          branchName: b.name,
          branchCode: b.code,
          region: b.region || 'ไม่ระบุภาค',
          fieldOps: 0,
          branchInternal: 0,
          count: 0,
        });
      });

    active.forEach((e) => {
      const existing = map.get(e.branchId) || {
        branchId: e.branchId,
        branchName: e.branchName,
        branchCode: e.costCenter || '-',
        region: resolveExpenseRegion(e, branches),
        fieldOps: 0,
        branchInternal: 0,
        count: 0,
      };
      if (e.mainCategory === 'field_ops') existing.fieldOps += e.amount;
      else existing.branchInternal += e.amount;
      existing.count += 1;
      map.set(e.branchId, existing);
    });

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        total: row.fieldOps + row.branchInternal,
      }))
      .filter((row) => {
        if (selectedBranches.length > 0) {
          return selectedBranches.includes(row.branchId);
        }
        return row.total > 0;
      })
      .sort((a, b) => b.total - a.total);
  }, [expenses, branches, selectedBranches]);

  const displayedRows = showAllBranches ? branchRows : branchRows.slice(0, 10);
  const maxBranchTotal = useMemo(() => {
    const raw = branchRows.reduce((m, r) => Math.max(m, r.total), 0);
    return niceAxisMax(raw);
  }, [branchRows]);

  const totalBranchesSum = useMemo(
    () => branchRows.reduce((s, r) => s + r.total, 0),
    [branchRows]
  );

  return (
    <div className="h-full p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-4">
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-black dark:text-white">
              กราฟแท่งเปรียบเทียบรายสาขา
            </h2>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              เรียงจากสาขาที่มียอดเบิกสูงสุด (คลิกที่สาขาเพื่อกรองข้อมูล)
            </p>
          </div>
          {branchRows.length > 10 && (
            <button
              type="button"
              onClick={() => setShowAllBranches((prev) => !prev)}
              className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer whitespace-nowrap"
            >
              {showAllBranches ? 'แสดง Top 10' : `ดูทั้งหมด (${branchRows.length} สาขา)`}
            </button>
          )}
        </div>

        {displayedRows.length === 0 ? (
          <div className="flex-1 min-h-[180px] flex items-center justify-center text-center text-sm text-[#696969] dark:text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg px-4">
            ไม่พบยอดเบิกจ่ายรายสาขาในช่วงที่เลือก
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[290px] overflow-y-auto pr-1">
            {/* Axis scale header */}
            <div className="flex items-center justify-between text-[11px] text-[#696969] dark:text-neutral-500 tabular-nums border-b border-neutral-100 dark:border-neutral-800 pb-1.5">
              <span>0</span>
              <span>{formatTHBCompact(maxBranchTotal * 0.5)}</span>
              <span>{formatTHBCompact(maxBranchTotal)}</span>
            </div>

            {displayedRows.map((row) => {
              const fieldPct = (row.fieldOps / maxBranchTotal) * 100;
              const internalPct = (row.branchInternal / maxBranchTotal) * 100;
              const isSelected = selectedBranches.includes(row.branchId);
              const isDimmed = selectedBranches.length > 0 && !isSelected;

              return (
                <button
                  key={row.branchId}
                  type="button"
                  onClick={() => onToggleBranch(row.branchId)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#FFCC00] bg-amber-50/70 dark:bg-amber-950/30'
                      : 'border-neutral-100 dark:border-neutral-800/80 bg-[#FAFAFA] dark:bg-neutral-950/60 hover:border-neutral-300 dark:hover:border-neutral-700'
                  } ${isDimmed ? 'opacity-45' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-medium text-black dark:text-white truncate">
                      {row.branchCode} · {row.branchName}
                      <span className="text-[#696969] dark:text-neutral-400 font-normal">
                        {' '}
                        · {SHORT_REGION_LABELS[row.region] || row.region}
                      </span>
                    </span>
                    <span className="font-semibold text-black dark:text-white tabular-nums whitespace-nowrap">
                      {formatTHBCompact(row.total)} ({row.count})
                    </span>
                  </div>
                  <div className="h-3 w-full bg-neutral-200/70 dark:bg-neutral-800 rounded-md overflow-hidden flex">
                    {fieldPct > 0 && (
                      <div
                        className="h-full bg-[#FFCC00] transition-all"
                        style={{ width: `${Math.min(100, fieldPct)}%` }}
                        title={`นอกสถานที่: ${formatTHB(row.fieldOps)}`}
                      />
                    )}
                    {internalPct > 0 && (
                      <div
                        className="h-full bg-[#171717] dark:bg-neutral-200 transition-all"
                        style={{ width: `${Math.min(100 - fieldPct, internalPct)}%` }}
                        title={`ภายในสาขา: ${formatTHB(row.branchInternal)}`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer legend + summary so card height & visual weight stays balanced */}
      <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-[#696969] dark:text-neutral-400">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#FFCC00]" />
            <span>นอกสถานที่</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#171717] dark:bg-neutral-200" />
            <span>ภายในสาขา</span>
          </span>
        </div>
        <span className="tabular-nums font-medium text-black dark:text-neutral-200">
          {branchRows.length} สาขาที่มีรายการ · รวม {formatTHBCompact(totalBranchesSum)}
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// 4. Bar Chart by Expense Type (แยกตามประเภทการเบิก: หมวดหลัก + หมวดย่อย)
// ============================================================================

interface CategoryBarChartProps {
  expenses: ExpenseClaim[];
  selectedCategories: MainCategory[];
  onToggleCategory: (cat: MainCategory) => void;
  onClearCategories: () => void;
}

export function CategoryBarChart({
  expenses,
  selectedCategories,
  onToggleCategory,
  onClearCategories,
}: CategoryBarChartProps) {
  const { isDark } = useTheme();
  const [hoveredSub, setHoveredSub] = useState<string | null>(null);

  const { mainTotals, subItems, grandTotal } = useMemo(() => {
    const active = expenses.filter((e) => !isInactiveExpenseStatus(e.status));
    const fieldOps = active
      .filter((e) => e.mainCategory === 'field_ops')
      .reduce((s, e) => s + e.amount, 0);
    const branchInternal = active
      .filter((e) => e.mainCategory === 'branch_internal')
      .reduce((s, e) => s + e.amount, 0);
    const fieldOpsCount = active.filter((e) => e.mainCategory === 'field_ops').length;
    const branchInternalCount = active.filter((e) => e.mainCategory === 'branch_internal').length;

    const map = new Map<string, { mainCategory: MainCategory; amount: number; count: number }>();
    (['field_ops', 'branch_internal'] as MainCategory[]).forEach((cat) => {
      SUBCATEGORIES_BY_MAIN[cat].forEach((sub) => {
        map.set(`${cat}:${sub}`, { mainCategory: cat, amount: 0, count: 0 });
      });
    });

    active.forEach((e) => {
      const key = `${e.mainCategory}:${e.subCategory}`;
      const existing = map.get(key) || { mainCategory: e.mainCategory, amount: 0, count: 0 };
      existing.amount += e.amount;
      existing.count += 1;
      map.set(key, existing);
    });

    const items = Array.from(map.entries())
      .map(([key, val]) => ({
        key,
        subCategory: key.split(':')[1],
        ...val,
      }))
      .filter(
        (item) =>
          selectedCategories.length === 0 || selectedCategories.includes(item.mainCategory)
      )
      .sort((a, b) => b.amount - a.amount);

    return {
      mainTotals: [
        {
          id: 'field_ops' as MainCategory,
          label: MAIN_CATEGORY_LABELS.field_ops,
          amount: fieldOps,
          count: fieldOpsCount,
        },
        {
          id: 'branch_internal' as MainCategory,
          label: MAIN_CATEGORY_LABELS.branch_internal,
          amount: branchInternal,
          count: branchInternalCount,
        },
      ],
      subItems: items,
      grandTotal: fieldOps + branchInternal,
    };
  }, [expenses, selectedCategories]);

  const maxSubAmount = useMemo(() => {
    const raw = subItems.reduce((m, s) => Math.max(m, s.amount), 0);
    return niceAxisMax(raw);
  }, [subItems]);

  const slotWidth = Math.max(66, 600 / Math.max(subItems.length, 1));
  const marginLeft = 70;
  const marginRight = 16;
  const marginTop = 22;
  const marginBottom = 42;
  const plotHeight = 165;
  const plotWidth = subItems.length * slotWidth;
  const svgWidth = marginLeft + plotWidth + marginRight;
  const svgHeight = marginTop + plotHeight + marginBottom;
  const barWidth = Math.min(32, slotWidth * 0.5);

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const gridStroke = isDark ? '#262626' : '#E5E5E5';
  const axisTextColor = isDark ? '#A3A3A3' : '#696969';
  const branchInternalColor = isDark ? '#E5E5E5' : '#171717';

  const hoveredItem = hoveredSub ? subItems.find((s) => s.key === hoveredSub) || null : null;

  return (
    <div className="h-full p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between">
      <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-base font-semibold text-black dark:text-white">
            กราฟแท่งแยกตามประเภทการเบิก (หมวดหลักและหมวดย่อย)
          </h2>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            คลิกหมวดหลักด้านล่างเพื่อกรองดูเฉพาะหมวดหมู่ หรือชี้ที่แท่งกราฟเพื่อดูรายละเอียด
          </p>
        </div>
        {selectedCategories.length > 0 && (
          <button
            type="button"
            onClick={onClearCategories}
            className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
          >
            แสดงทุกประเภท
          </button>
        )}
      </div>

      {/* 2 Main Category Interactive Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
        {mainTotals.map((cat, idx) => {
          const share = grandTotal > 0 ? (cat.amount / grandTotal) * 100 : 0;
          const isSelected = selectedCategories.includes(cat.id);
          const isDimmed = selectedCategories.length > 0 && !isSelected;

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onToggleCategory(cat.id)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#FFCC00] bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 hover:border-neutral-400 dark:hover:border-neutral-600'
              } ${isDimmed ? 'opacity-50' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#696969] dark:text-neutral-400">
                  <span
                    className={`w-2.5 h-2.5 rounded-sm shrink-0 ${
                      cat.id === 'field_ops'
                        ? 'bg-[#FFCC00]'
                        : 'bg-[#171717] dark:bg-neutral-200'
                    }`}
                  />
                  <span>
                    {idx + 1}. {cat.label}
                  </span>
                </span>
                <span className="text-xs font-semibold tabular-nums text-black dark:text-white">
                  {share.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold text-black dark:text-white tabular-nums">
                  {formatTHB(cat.amount)}
                </span>
                <span className="text-xs text-[#696969] dark:text-neutral-400 tabular-nums">
                  {cat.count} รายการ
                </span>
              </div>
              <div className="h-1.5 w-full bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden mt-2.5">
                <div
                  className={`h-full rounded-full ${
                    cat.id === 'field_ops' ? 'bg-[#FFCC00]' : 'bg-[#171717] dark:bg-neutral-200'
                  }`}
                  style={{ width: `${Math.min(100, share)}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {hoveredItem && (
        <div className="mb-3 px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-black dark:text-white">
            {hoveredItem.subCategory} ·{' '}
            <span className="font-normal text-[#696969] dark:text-neutral-400">
              {MAIN_CATEGORY_LABELS[hoveredItem.mainCategory]}
            </span>
          </span>
          <span className="tabular-nums font-medium text-black dark:text-neutral-200">
            {formatTHB(hoveredItem.amount)} ({hoveredItem.count} รายการ)
          </span>
        </div>
      )}

      {/* Subcategory Vertical Bar Chart */}
      <div className="w-full overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full min-w-[620px] h-auto select-none"
          role="img"
          aria-label="กราฟแท่งแสดงยอดค่าใช้จ่ายแยกตามประเภทย่อย"
        >
          {yTicks.map((ratio) => {
            const y = marginTop + plotHeight - ratio * plotHeight;
            return (
              <g key={ratio}>
                <line
                  x1={marginLeft}
                  y1={y}
                  x2={marginLeft + plotWidth}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  strokeWidth={1}
                />
                <text
                  x={marginLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill={axisTextColor}
                  fontSize={10.5}
                  className="tabular-nums"
                >
                  {formatTHBCompact(maxSubAmount * ratio)}
                </text>
              </g>
            );
          })}

          {subItems.map((item, idx) => {
            const cx = marginLeft + idx * slotWidth + slotWidth / 2;
            const barH = (item.amount / maxSubAmount) * plotHeight;
            const x = cx - barWidth / 2;
            const y = marginTop + plotHeight - barH;
            const fill =
              item.mainCategory === 'field_ops' ? '#FFCC00' : branchInternalColor;
            const isDimmed = hoveredSub !== null && hoveredSub !== item.key;

            const shortLabel =
              item.subCategory.length > 12
                ? `${item.subCategory.slice(0, 11)}…`
                : item.subCategory;

            return (
              <g
                key={item.key}
                onMouseEnter={() => setHoveredSub(item.key)}
                onMouseLeave={() => setHoveredSub(null)}
                opacity={isDimmed ? 0.45 : 1}
              >
                <rect
                  x={cx - slotWidth / 2}
                  y={marginTop}
                  width={slotWidth}
                  height={plotHeight + marginBottom}
                  fill="transparent"
                />

                {barH > 0 && (
                  <rect x={x} y={y} width={barWidth} height={barH} rx={3} fill={fill} />
                )}

                {item.amount > 0 && (
                  <text
                    x={cx}
                    y={Math.max(marginTop - 5, y - 6)}
                    textAnchor="middle"
                    fill={isDark ? '#E5E5E5' : '#171717'}
                    fontSize={10}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    {formatTHBCompact(item.amount)}
                  </text>
                )}

                <text
                  x={cx}
                  y={marginTop + plotHeight + 17}
                  textAnchor="middle"
                  fill={axisTextColor}
                  fontSize={10}
                >
                  {shortLabel}
                </text>
                <text
                  x={cx}
                  y={marginTop + plotHeight + 31}
                  textAnchor="middle"
                  fill={axisTextColor}
                  fontSize={9}
                  className="tabular-nums"
                >
                  ({item.count})
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      </div>
    </div>
  );
}
