import { useMemo, useState } from 'react';
import { useTheme } from '../context/ThemeContext';
import { METRO_REGIONS } from '../data/metroCatMasterData';
import { Branch } from '../types/expense';
import {
  ACCOUNT_CHECKLIST_META,
  AccountChecklistKey,
  ALL_ACCOUNT_CHECKLIST_KEYS,
  REQUEST_TYPE_META,
  StaffRequest,
  StaffRequestType,
} from '../types/staffRequest';
import { formatCleanBranchName } from '../utils/filters';
import { formatRegionLabel, formatThaiMonthLabel, resolveStaffRequestRegion } from '../utils/format';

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

function niceCountMax(rawMax: number): number {
  if (rawMax <= 4) return 5;
  if (rawMax <= 8) return 10;
  const mag = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const norm = rawMax / mag;
  const step = norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : 10;
  return Math.ceil(step * mag);
}

// ============================================================================
// 1. Monthly Lifecycle Request Stacked Bar + Completed Trend Line Chart
// ============================================================================

interface MonthlyRequestTrendChartProps {
  requests: StaffRequest[];
  selectedYears: string[];
  selectedMonths: string[];
  onToggleYearMonth: (ym: string) => void;
}

interface MonthReqDatum {
  ym: string;
  label: string;
  shortLabel: string;
  newHire: number;
  transfer: number;
  resign: number;
  infoUpdate: number;
  completedCount: number;
  total: number;
}

export function MonthlyRequestTrendChart({
  requests,
  selectedYears,
  selectedMonths,
  onToggleYearMonth,
}: MonthlyRequestTrendChartProps) {
  const { isDark } = useTheme();
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);

  const monthlyData = useMemo<MonthReqDatum[]>(() => {
    const active = requests.filter((r) => r.status !== 'cancelled' && r.effectiveDate?.length >= 7);
    const map = new Map<
      string,
      { newHire: number; transfer: number; resign: number; infoUpdate: number; completedCount: number }
    >();

    active.forEach((r) => {
      const ym = r.effectiveDate.slice(0, 7);
      const curr = map.get(ym) || {
        newHire: 0,
        transfer: 0,
        resign: 0,
        infoUpdate: 0,
        completedCount: 0,
      };
      if (r.requestType === 'new_hire') curr.newHire += 1;
      else if (r.requestType === 'transfer') curr.transfer += 1;
      else if (r.requestType === 'resign') curr.resign += 1;
      else curr.infoUpdate += 1;
      if (r.status === 'completed') curr.completedCount += 1;
      map.set(ym, curr);
    });

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b)).slice(-12);
    return sortedKeys.map((ym) => {
      const row = map.get(ym)!;
      const total = row.newHire + row.transfer + row.resign + row.infoUpdate;
      return {
        ym,
        label: formatThaiMonthLabel(ym),
        shortLabel: formatShortThaiMonth(ym),
        ...row,
        total,
      };
    });
  }, [requests]);

  const maxTotal = useMemo(
    () => niceCountMax(monthlyData.reduce((m, d) => Math.max(m, d.total), 0)),
    [monthlyData]
  );

  const isYmSelected = (ym: string) => {
    if (selectedYears.length === 0 && selectedMonths.length === 0) return false;
    const [y, m] = ym.split('-');
    const yOk = selectedYears.length === 0 || selectedYears.includes(y);
    const mOk = selectedMonths.length === 0 || selectedMonths.includes(m);
    return yOk && mOk;
  };

  const hasDateFilter = selectedYears.length > 0 || selectedMonths.length > 0;
  const activeDatum = useMemo(() => {
    if (hoveredYm) return monthlyData.find((d) => d.ym === hoveredYm) || null;
    if (hasDateFilter) {
      const matched = monthlyData.filter((d) => isYmSelected(d.ym));
      if (matched.length > 0) return matched[matched.length - 1];
    }
    return monthlyData[monthlyData.length - 1] || null;
  }, [hoveredYm, monthlyData, hasDateFilter, selectedYears, selectedMonths]);

  const slotWidth = Math.max(66, Math.min(110, 760 / Math.max(monthlyData.length, 1)));
  const marginLeft = 48;
  const marginRight = 24;
  const marginTop = 24;
  const marginBottom = 36;
  const plotHeight = 180;
  const plotWidth = Math.max(520, monthlyData.length * slotWidth);
  const svgWidth = marginLeft + plotWidth + marginRight;
  const svgHeight = marginTop + plotHeight + marginBottom;

  const yTicks = [0, 0.25, 0.5, 0.75, 1];
  const barWidth = Math.min(34, Math.max(20, slotWidth * 0.48));

  const points = monthlyData.map((d, idx) => ({
    cx: marginLeft + idx * slotWidth + slotWidth / 2,
    cy: marginTop + plotHeight - (d.completedCount / maxTotal) * plotHeight,
    datum: d,
  }));

  const trendPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`)
    .join(' ');

  const gridStroke = isDark ? '#262626' : '#E5E5E5';
  const axisTextColor = isDark ? '#A3A3A3' : '#696969';

  return (
    <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-base font-semibold text-black dark:text-white">
            แนวโน้มคำขอพนักงานขายรายเดือน (แยกประเภทคำขอ &amp; ปิดงานสำเร็จ)
          </h2>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            ติดตามปริมาณคำขอพนักงานใหม่ โอนย้าย และลาออก เทียบกับจำนวนที่ SA ดำเนินการแล้วเสร็จ (คลิกแท่งกราฟเพื่อกรองเดือน)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 text-xs">
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-[#FFCC00] inline-block shrink-0" />
            <span>พนักงานใหม่</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-[#0284C7] inline-block shrink-0" />
            <span>โอนย้ายสาขา</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-[#EF4444] inline-block shrink-0" />
            <span>ลาออก</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-3 h-3 rounded-sm bg-neutral-400 dark:bg-neutral-600 inline-block shrink-0" />
            <span>ปรับปรุงข้อมูล</span>
          </div>
          <div className="flex items-center gap-1.5 text-neutral-700 dark:text-neutral-300">
            <span className="w-4 h-0.5 bg-emerald-600 dark:bg-emerald-400 inline-block shrink-0" />
            <span>เสร็จสิ้นแล้ว</span>
          </div>
        </div>
      </div>

      {monthlyData.length === 0 ? (
        <div className="py-16 text-center text-sm text-[#696969] dark:text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg">
          ยังไม่มีข้อมูลคำขอพนักงานสำหรับสร้างกราฟรายเดือนตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          {activeDatum && (
            <div className="mb-4 px-4 py-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-black dark:text-white text-sm">
                  {activeDatum.label}
                </span>
                <span className="text-black dark:text-white font-semibold tabular-nums">
                  ทั้งหมด {activeDatum.total} คำขอ
                </span>
                <span className="text-[#696969] dark:text-neutral-400 tabular-nums">
                  เข้าใหม่ {activeDatum.newHire} · โอนย้าย {activeDatum.transfer} · ลาออก {activeDatum.resign} · ปรับข้อมูล {activeDatum.infoUpdate}
                </span>
              </div>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                SA ปิดงานแล้ว {activeDatum.completedCount} / {activeDatum.total} เรื่อง
              </span>
            </div>
          )}

          <div className="overflow-x-auto pb-2">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[540px] h-[250px] select-none"
              role="img"
              aria-label="กราฟแท่งและเส้นเทรนด์คำขอพนักงานรายเดือน"
            >
              {yTicks.map((t) => {
                const y = marginTop + plotHeight - t * plotHeight;
                const val = Math.round(maxTotal * t);
                return (
                  <g key={t}>
                    <line
                      x1={marginLeft}
                      y1={y}
                      x2={svgWidth - marginRight}
                      y2={y}
                      stroke={gridStroke}
                      strokeWidth={1}
                      strokeDasharray={t === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={marginLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="11"
                      fill={axisTextColor}
                      fontFamily="IBM Plex Mono, Kanit, sans-serif"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {monthlyData.map((d, idx) => {
                const cx = marginLeft + idx * slotWidth + slotWidth / 2;
                const x = cx - barWidth / 2;
                const baseY = marginTop + plotHeight;

                const hNew = (d.newHire / maxTotal) * plotHeight;
                const hTrn = (d.transfer / maxTotal) * plotHeight;
                const hRes = (d.resign / maxTotal) * plotHeight;
                const hInf = (d.infoUpdate / maxTotal) * plotHeight;

                const yNew = baseY - hNew;
                const yTrn = yNew - hTrn;
                const yRes = yTrn - hRes;
                const yInf = yRes - hInf;

                const selected = isYmSelected(d.ym);
                const dimmed = hasDateFilter && !selected;

                return (
                  <g
                    key={d.ym}
                    className="cursor-pointer"
                    style={{ opacity: dimmed ? 0.38 : 1, transition: 'opacity 150ms ease' }}
                    onMouseEnter={() => setHoveredYm(d.ym)}
                    onMouseLeave={() => setHoveredYm(null)}
                    onClick={() => onToggleYearMonth(d.ym)}
                  >
                    <rect
                      x={marginLeft + idx * slotWidth + 2}
                      y={marginTop}
                      width={slotWidth - 4}
                      height={plotHeight}
                      rx={6}
                      fill={hoveredYm === d.ym ? (isDark ? '#262626' : '#F5F5F5') : 'transparent'}
                    />

                    {hNew > 0 && <rect x={x} y={yNew} width={barWidth} height={hNew} fill="#FFCC00" />}
                    {hTrn > 0 && <rect x={x} y={yTrn} width={barWidth} height={hTrn} fill="#0284C7" />}
                    {hRes > 0 && <rect x={x} y={yRes} width={barWidth} height={hRes} fill="#EF4444" />}
                    {hInf > 0 && (
                      <rect
                        x={x}
                        y={yInf}
                        width={barWidth}
                        height={hInf}
                        fill={isDark ? '#525252' : '#A3A3A3'}
                      />
                    )}

                    {d.total > 0 && (
                      <text
                        x={cx}
                        y={Math.max(marginTop + 10, baseY - (d.total / maxTotal) * plotHeight - 6)}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill={isDark ? '#F5F5F5' : '#111111'}
                        fontFamily="IBM Plex Mono, Kanit, sans-serif"
                      >
                        {d.total}
                      </text>
                    )}

                    <text
                      x={cx}
                      y={baseY + 20}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={selected || hoveredYm === d.ym ? '700' : '400'}
                      fill={selected ? (isDark ? '#FFCC00' : '#000000') : axisTextColor}
                    >
                      {d.shortLabel}
                    </text>
                  </g>
                );
              })}

              {points.length > 1 && (
                <path
                  d={trendPath}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ pointerEvents: 'none' }}
                />
              )}

              {points.map((p) => (
                <circle
                  key={p.datum.ym}
                  cx={p.cx}
                  cy={p.cy}
                  r={hoveredYm === p.datum.ym ? 5 : 3.5}
                  fill={isDark ? '#171717' : '#FFFFFF'}
                  stroke="#10B981"
                  strokeWidth={2}
                  style={{ pointerEvents: 'none' }}
                />
              ))}
            </svg>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 2. Request Region Bar Chart
// ============================================================================

export function RequestRegionBarChart({
  requests,
  branches,
  selectedRegions,
  onToggleRegion,
}: {
  requests: StaffRequest[];
  branches: Branch[];
  selectedRegions: string[];
  onToggleRegion: (region: string) => void;
}) {
  const { isDark } = useTheme();

  const regionData = useMemo(() => {
    const map = new Map<string, { total: number; pending: number; completed: number }>();
    METRO_REGIONS.forEach((r) => map.set(r, { total: 0, pending: 0, completed: 0 }));

    requests.forEach((r) => {
      if (r.status === 'cancelled') return;
      const reg = resolveStaffRequestRegion(r, branches);
      const curr = map.get(reg) || { total: 0, pending: 0, completed: 0 };
      curr.total += 1;
      if (r.status === 'completed') curr.completed += 1;
      else curr.pending += 1;
      map.set(reg, curr);
    });

    return Array.from(map.entries())
      .filter(([, v]) => v.total > 0)
      .sort((a, b) => b[1].total - a[1].total);
  }, [requests, branches]);

  const maxCount = Math.max(1, ...regionData.map(([, v]) => v.total));

  return (
    <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-black dark:text-white">คำขอแยกตามภาค (Region)</h3>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            คลิกแท่งกราฟเพื่อกรองคำขอตามภาค
          </p>
        </div>
        <span className="text-xs text-[#696969] dark:text-neutral-400 tabular-nums shrink-0">
          {regionData.length} ภาค
        </span>
      </div>

      {regionData.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#696969] dark:text-neutral-400">
          ไม่มีข้อมูลคำขอตามภาคที่เลือก
        </div>
      ) : (
        <div className="space-y-3">
          {regionData.map(([reg, val]) => {
            const pct = Math.max(4, (val.total / maxCount) * 100);
            const active = selectedRegions.includes(reg);
            const dimmed = selectedRegions.length > 0 && !active;
            return (
              <button
                key={reg}
                type="button"
                onClick={() => onToggleRegion(reg)}
                className={`w-full text-left group cursor-pointer transition-opacity ${
                  dimmed ? 'opacity-40 hover:opacity-80' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span
                    className={`truncate ${
                      active ? 'font-bold text-black dark:text-[#FFCC00]' : 'font-medium text-black dark:text-neutral-200'
                    }`}
                  >
                    {SHORT_REGION_LABELS[reg] || formatRegionLabel(reg)}
                  </span>
                  <span className="tabular-nums text-[#696969] dark:text-neutral-400 shrink-0">
                    <strong className="text-black dark:text-white">{val.total}</strong> คำขอ · ค้าง {val.pending}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: active ? '#FFCC00' : isDark ? '#FFCC00' : '#171717',
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. Request Branch Bar Chart (Top Active Branches)
// ============================================================================

export function RequestBranchBarChart({
  requests,
  selectedBranches,
  onToggleBranch,
}: {
  requests: StaffRequest[];
  selectedBranches: string[];
  onToggleBranch: (branchId: string) => void;
}) {
  const branchData = useMemo(() => {
    const map = new Map<
      string,
      { branchId: string; label: string; total: number; pending: number }
    >();

    requests.forEach((r) => {
      if (r.status === 'cancelled') return;
      const cleanName = formatCleanBranchName(r.targetBranchName);
      const label = r.targetCostCenter ? `${r.targetCostCenter} - ${cleanName}` : cleanName;
      const curr = map.get(r.targetBranchId) || {
        branchId: r.targetBranchId,
        label,
        total: 0,
        pending: 0,
      };
      curr.total += 1;
      if (r.status !== 'completed') curr.pending += 1;
      map.set(r.targetBranchId, curr);
    });

    return Array.from(map.values())
      .sort((a, b) => b.total - a.total || b.pending - a.pending)
      .slice(0, 8);
  }, [requests]);

  const maxCount = Math.max(1, ...branchData.map((b) => b.total));

  return (
    <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-black dark:text-white">
            สาขาที่มีคำขอพนักงานสูงสุด (Top Branches)
          </h3>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            คลิกชื่อสาขาเพื่อดูเฉพาะคำขอของสาขานั้น
          </p>
        </div>
        <span className="text-xs text-[#696969] dark:text-neutral-400 tabular-nums shrink-0">
          แสดง {branchData.length} สาขา
        </span>
      </div>

      {branchData.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#696969] dark:text-neutral-400">
          ยังไม่มีข้อมูลสาขา
        </div>
      ) : (
        <div className="space-y-3">
          {branchData.map((b) => {
            const pct = Math.max(5, (b.total / maxCount) * 100);
            const active = selectedBranches.includes(b.branchId);
            const dimmed = selectedBranches.length > 0 && !active;
            return (
              <button
                key={b.branchId}
                type="button"
                onClick={() => onToggleBranch(b.branchId)}
                className={`w-full text-left cursor-pointer transition-opacity ${
                  dimmed ? 'opacity-40 hover:opacity-80' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span
                    className={`truncate ${
                      active ? 'font-bold text-black dark:text-[#FFCC00]' : 'font-medium text-black dark:text-neutral-200'
                    }`}
                  >
                    {b.label}
                  </span>
                  <span className="tabular-nums text-[#696969] dark:text-neutral-400 shrink-0">
                    <strong className="text-black dark:text-white">{b.total}</strong> เรื่อง
                    {b.pending > 0 ? ` · ค้าง ${b.pending}` : ''}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FFCC00] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 4. Request Type & Account Provisioning Breakdown Chart
// ============================================================================

export function RequestTypeAndAccountChart({
  requests,
  selectedTypes,
  onToggleType,
}: {
  requests: StaffRequest[];
  selectedTypes: StaffRequestType[];
  onToggleType: (type: StaffRequestType) => void;
}) {
  const typeRows = useMemo(() => {
    return (Object.keys(REQUEST_TYPE_META) as StaffRequestType[]).map((typeKey) => {
      const list = requests.filter((r) => r.requestType === typeKey && r.status !== 'cancelled');
      const done = list.filter((r) => r.status === 'completed').length;
      return {
        typeKey,
        meta: REQUEST_TYPE_META[typeKey],
        total: list.length,
        done,
      };
    });
  }, [requests]);

  const checklistRows = useMemo(() => {
    return ALL_ACCOUNT_CHECKLIST_KEYS.map((key: AccountChecklistKey) => {
      let requested = 0;
      let completed = 0;
      requests.forEach((r) => {
        if (r.status === 'cancelled') return;
        if (r.requestedAccounts?.includes(key)) {
          requested += 1;
          if (r.completedAccounts?.includes(key) || r.status === 'completed') {
            completed += 1;
          }
        }
      });
      const pct = requested > 0 ? Math.round((completed / requested) * 100) : 0;
      return {
        key,
        label: ACCOUNT_CHECKLIST_META[key].label,
        requested,
        completed,
        pct,
      };
    });
  }, [requests]);

  const maxTypeTotal = Math.max(1, ...typeRows.map((t) => t.total));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left: By Request Type */}
      <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-black dark:text-white">
            สัดส่วนคำขอแยกตามประเภทงาน (HR Request Types)
          </h3>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            คลิกประเภทคำขอเพื่อกรองรายการ (เข้าใหม่ / โอนย้าย / ลาออก / ปรับปรุงข้อมูล)
          </p>
        </div>

        <div className="space-y-3.5">
          {typeRows.map((row) => {
            const pct = row.total > 0 ? Math.max(5, (row.total / maxTypeTotal) * 100) : 0;
            const active = selectedTypes.includes(row.typeKey);
            const dimmed = selectedTypes.length > 0 && !active;
            return (
              <button
                key={row.typeKey}
                type="button"
                onClick={() => onToggleType(row.typeKey)}
                className={`w-full text-left cursor-pointer transition-opacity ${
                  dimmed ? 'opacity-40 hover:opacity-80' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span
                    className={`truncate ${
                      active ? 'font-bold text-black dark:text-[#FFCC00]' : 'font-medium text-black dark:text-neutral-200'
                    }`}
                  >
                    {row.meta.label}
                  </span>
                  <span className="tabular-nums text-[#696969] dark:text-neutral-400 shrink-0">
                    <strong className="text-black dark:text-white">{row.total}</strong> เรื่อง · เสร็จ {row.done}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: row.meta.chartColor,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Account Provisioning Checklist Progress */}
      <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-black dark:text-white">
            ความคืบหน้าการจัดการรหัสขาย &amp; Account ระบบงาน
          </h3>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            ติดตามอัตราการปิดรายการแต่ละระบบโดยทีม Parts MKT SA
          </p>
        </div>

        <div className="space-y-3">
          {checklistRows.map((row) => (
            <div key={row.key}>
              <div className="flex items-center justify-between text-xs mb-1 gap-2">
                <span className="font-medium text-black dark:text-neutral-200 truncate">
                  {row.label}
                </span>
                <span className="tabular-nums text-[#696969] dark:text-neutral-400 shrink-0">
                  {row.completed}/{row.requested} ({row.pct}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                  style={{ width: `${row.requested > 0 ? row.pct : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
