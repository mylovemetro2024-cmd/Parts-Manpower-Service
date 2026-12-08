import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Plus, RotateCcw } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  ExpenseClaim,
  isInactiveExpenseStatus,
  MainCategory,
  STATUS_META,
} from '../types/expense';
import {
  buildBranchOptions,
  buildEmployeeFilterIndex,
  buildPositionFilterIndex,
  buildRegionOptions,
  buildYearOptions,
  CATEGORY_FILTER_OPTIONS,
  matchesDateRange,
  THAI_MONTH_OPTIONS,
} from '../utils/filters';
import {
  formatRegionLabel,
  formatThaiDate,
  formatThaiMonthLabel,
  formatTHB,
  formatTHBCompact,
  getCurrentYearMonth,
  resolveExpenseRegion,
} from '../utils/format';
import {
  BranchBarChart,
  CategoryBarChart,
  MonthlyTrendComboChart,
  RegionBarChart,
} from './DashboardCharts';
import { DateRangeFilter } from './DateRangeFilter';
import { LedgerQueueMode } from './ExpenseLedgerView';
import { SearchableMultiSelect } from './SearchableMultiSelect';

interface DashboardViewProps {
  onSelectExpense: (expense: ExpenseClaim) => void;
  onOpenNewExpense: () => void;
  onGoToApprovals: () => void;
  onOpenLedgerQueue?: (mode: LedgerQueueMode) => void;
}

export function DashboardView({
  onSelectExpense,
  onOpenNewExpense,
  onGoToApprovals,
  onOpenLedgerQueue,
}: DashboardViewProps) {
  const {
    expenses,
    branches,
    staffDirectory,
    allUsers,
    dataLoading,
    effectiveActor,
    userProfile,
  } = useFirebase();
  const role = effectiveActor?.role || 'salesperson';
  const currentMonth = getCurrentYearMonth();

  // Multi-select filter states (empty array = all)
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [selectedPositions, setSelectedPositions] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<MainCategory[]>([]);

  const yearOptions = useMemo(() => buildYearOptions(expenses), [expenses]);
  const regionOptions = useMemo(
    () => buildRegionOptions(branches, expenses),
    [branches, expenses]
  );
  const branchOptions = useMemo(
    () => buildBranchOptions(branches, selectedRegions, selectedBranches, expenses),
    [branches, selectedRegions, selectedBranches, expenses]
  );
  const employeeIndex = useMemo(
    () =>
      buildEmployeeFilterIndex(
        staffDirectory,
        allUsers,
        expenses,
        branches,
        selectedRegions,
        selectedBranches,
        selectedEmployees
      ),
    [
      staffDirectory,
      allUsers,
      expenses,
      branches,
      selectedRegions,
      selectedBranches,
      selectedEmployees,
    ]
  );
  const positionIndex = useMemo(
    () => buildPositionFilterIndex(staffDirectory, allUsers, expenses),
    [staffDirectory, allUsers, expenses]
  );

  const activeFilterCount =
    (dateFrom || dateTo ? 1 : 0) +
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedMonths.length > 0 ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0) +
    (selectedEmployees.length > 0 ? 1 : 0) +
    (selectedPositions.length > 0 ? 1 : 0) +
    (selectedCategories.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSelectedYears([]);
    setSelectedMonths([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedEmployees([]);
    setSelectedPositions([]);
    setSelectedCategories([]);
  };

  const handleToggleYearMonth = (ym: string) => {
    const [y, m] = ym.split('-');
    if (
      selectedYears.length === 1 &&
      selectedYears[0] === y &&
      selectedMonths.length === 1 &&
      selectedMonths[0] === m
    ) {
      setSelectedYears([]);
      setSelectedMonths([]);
    } else {
      setSelectedYears([y]);
      setSelectedMonths([m]);
    }
  };

  const handleToggleRegion = (region: string) => {
    setSelectedRegions((prev) =>
      prev.includes(region) ? prev.filter((r) => r !== region) : [...prev, region]
    );
  };

  const handleToggleBranch = (branchId: string) => {
    setSelectedBranches((prev) =>
      prev.includes(branchId) ? prev.filter((b) => b !== branchId) : [...prev, branchId]
    );
  };

  const handleToggleCategory = (cat: MainCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const matchesDate = (e: ExpenseClaim) => matchesDateRange(e.expenseDate, dateFrom, dateTo);

  const matchesYear = (e: ExpenseClaim) =>
    selectedYears.length === 0 ||
    (Boolean(e.expenseDate) && selectedYears.includes(e.expenseDate.slice(0, 4)));

  const matchesMonth = (e: ExpenseClaim) =>
    selectedMonths.length === 0 ||
    (e.expenseDate?.length >= 7 && selectedMonths.includes(e.expenseDate.slice(5, 7)));

  const matchesRegion = (e: ExpenseClaim) =>
    selectedRegions.length === 0 ||
    selectedRegions.includes(resolveExpenseRegion(e, branches));

  const matchesBranch = (e: ExpenseClaim) =>
    selectedBranches.length === 0 || selectedBranches.includes(e.branchId);

  const matchesEmployee = (e: ExpenseClaim) =>
    employeeIndex.matchesExpense(e, selectedEmployees);

  const matchesPosition = (e: ExpenseClaim) =>
    positionIndex.matchesExpense(e, selectedPositions);

  const matchesCategory = (e: ExpenseClaim) =>
    selectedCategories.length === 0 || selectedCategories.includes(e.mainCategory);

  // Combined filtered slice driving KPI strip, all 4 charts & Recent table
  const filteredExpenses = useMemo(() => {
    return expenses.filter(
      (e) =>
        matchesDate(e) &&
        matchesYear(e) &&
        matchesMonth(e) &&
        matchesRegion(e) &&
        matchesBranch(e) &&
        matchesEmployee(e) &&
        matchesPosition(e) &&
        matchesCategory(e)
    );
  }, [
    expenses,
    branches,
    employeeIndex,
    positionIndex,
    dateFrom,
    dateTo,
    selectedYears,
    selectedMonths,
    selectedRegions,
    selectedBranches,
    selectedEmployees,
    selectedPositions,
    selectedCategories,
  ]);

  // Metrics
  const metrics = useMemo(() => {
    const activeClaims = filteredExpenses.filter((e) => !isInactiveExpenseStatus(e.status));
    const totalAmount = activeClaims.reduce((sum, e) => sum + e.amount, 0);
    const pendingSupervisor = filteredExpenses.filter((e) => e.status === 'pending_supervisor');
    const pendingHq = filteredExpenses.filter((e) => e.status === 'pending_hq');
    const disbursed = filteredExpenses.filter((e) => e.status === 'disbursed');

    return {
      totalAmount,
      totalCount: activeClaims.length,
      pendingSupervisorAmount: pendingSupervisor.reduce((s, e) => s + e.amount, 0),
      pendingSupervisorCount: pendingSupervisor.length,
      pendingHqAmount: pendingHq.reduce((s, e) => s + e.amount, 0),
      pendingHqCount: pendingHq.length,
      disbursedAmount: disbursed.reduce((s, e) => s + e.amount, 0),
      disbursedCount: disbursed.length,
    };
  }, [filteredExpenses]);

  const statusQueues = useMemo(() => {
    const waitingRm = filteredExpenses.filter((e) => e.status === 'pending_supervisor');
    const waitingSaAdmin = filteredExpenses.filter((e) => e.status === 'pending_hq');
    const reworkMine = filteredExpenses.filter(
      (e) => e.status === 'rejected' && e.submittedByUid === userProfile?.uid
    );
    const allRework = filteredExpenses.filter((e) => e.status === 'rejected');
    const finalRejectedMine = filteredExpenses.filter(
      (e) => e.status === 'final_rejected' && e.submittedByUid === userProfile?.uid
    );
    const allFinalRejected = filteredExpenses.filter((e) => e.status === 'final_rejected');

    let actionableCount = 0;
    if (role === 'supervisor') {
      actionableCount = waitingRm.length;
    } else if (role === 'hq_finance') {
      actionableCount = waitingSaAdmin.length;
    } else if (role === 'admin') {
      actionableCount = waitingRm.length + waitingSaAdmin.length;
    } else {
      actionableCount =
        reworkMine.length +
        waitingRm.filter((e) => e.submittedByUid === userProfile?.uid).length;
    }

    return {
      actionableCount,
      waitingRmCount: waitingRm.length,
      waitingSaAdminCount: waitingSaAdmin.length,
      reworkCount: role === 'salesperson' ? reworkMine.length : allRework.length,
      finalRejectedCount:
        role === 'salesperson' ? finalRejectedMine.length : allFinalRejected.length,
    };
  }, [filteredExpenses, role, userProfile?.uid]);

  const budgetTargetInfo = useMemo(() => {
    if (selectedYears.length === 0 && selectedMonths.length === 0) {
      return {
        mode: 'single_month' as const,
        ym: currentMonth,
        label: formatThaiMonthLabel(currentMonth),
        monthSpan: 1,
      };
    }
    if (selectedYears.length <= 1 && selectedMonths.length === 1) {
      const targetYear = selectedYears[0] || currentMonth.slice(0, 4);
      const ym = `${targetYear}-${selectedMonths[0]}`;
      return {
        mode: 'single_month' as const,
        ym,
        label: formatThaiMonthLabel(ym),
        monthSpan: 1,
      };
    }
    const distinctMonths = new Set<string>();
    filteredExpenses.forEach((e) => {
      if (!isInactiveExpenseStatus(e.status) && e.expenseDate?.length >= 7) {
        distinctMonths.add(e.expenseDate.slice(0, 7));
      }
    });
    const monthSpan = Math.max(1, distinctMonths.size);
    return {
      mode: 'filtered_period' as const,
      ym: '',
      label: `ตามช่วงที่กรอง (${monthSpan} เดือน)`,
      monthSpan,
    };
  }, [selectedYears, selectedMonths, currentMonth, filteredExpenses]);

  // Branch monthly budget utilization
  const branchBudgetRows = useMemo(() => {
    return branches
      .filter((b) => {
        if (!b.isActive) return false;
        if (
          selectedRegions.length > 0 &&
          !selectedRegions.includes((b.region || 'ไม่ระบุภาค').trim())
        ) {
          return false;
        }
        if (selectedBranches.length > 0 && !selectedBranches.includes(b.id)) {
          return false;
        }
        return true;
      })
      .map((branch) => {
        const used =
          budgetTargetInfo.mode === 'single_month'
            ? expenses
                .filter(
                  (e) =>
                    e.branchId === branch.id &&
                    e.expenseDate.startsWith(budgetTargetInfo.ym) &&
                    !isInactiveExpenseStatus(e.status) &&
                    matchesEmployee(e) &&
                    matchesPosition(e) &&
                    matchesCategory(e)
                )
                .reduce((sum, e) => sum + e.amount, 0)
            : filteredExpenses
                .filter((e) => e.branchId === branch.id && !isInactiveExpenseStatus(e.status))
                .reduce((sum, e) => sum + e.amount, 0);
        const targetBudget = branch.monthlyBudget * budgetTargetInfo.monthSpan;
        const pct = targetBudget > 0 ? (used / targetBudget) * 100 : 0;
        const isOver = targetBudget > 0 && pct >= 100;
        const isWarning =
          !isOver && targetBudget > 0 && pct >= branch.alertThresholdPercent;
        return { branch, used, targetBudget, pct, isOver, isWarning };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [
    branches,
    expenses,
    filteredExpenses,
    budgetTargetInfo,
    selectedRegions,
    selectedBranches,
    selectedEmployees,
    selectedPositions,
    selectedCategories,
    employeeIndex,
    positionIndex,
  ]);

  const alertBranches = branchBudgetRows.filter((r) => r.isOver || r.isWarning);

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-black dark:text-white">
            แดชบอร์ดภาพรวมค่าใช้จ่ายสาขา
          </h1>
          <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
            ติดตามแนวโน้มรายเดือน กราฟแท่งเปรียบเทียบแยกตามภาค สาขา ประเภทการเบิก และงบประมาณสาขา
          </p>
        </div>
      </div>

      {/* Searchable Multi-Select Filter Bar (Top Single-Line) */}
      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="min-w-0 lg:flex-[1.15]">
            <DateRangeFilter
              compact
              label="วันที่"
              dateFrom={dateFrom}
              dateTo={dateTo}
              onChange={(from, to) => {
                setDateFrom(from);
                setDateTo(to);
              }}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.75]">
            <SearchableMultiSelect
              compact
              label="ปี"
              placeholder="ทุกปี"
              searchPlaceholder="ค้นหาปี เช่น 2569, 2026..."
              options={yearOptions}
              selected={selectedYears}
              onChange={setSelectedYears}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.95]">
            <SearchableMultiSelect
              compact
              label="เดือน"
              placeholder="ทุกเดือน"
              searchPlaceholder="ค้นหาเดือน เช่น มกราคม, 01..."
              options={THAI_MONTH_OPTIONS}
              selected={selectedMonths}
              onChange={setSelectedMonths}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.9]">
            <SearchableMultiSelect
              compact
              label="ภาค"
              placeholder="ทุกภาค"
              searchPlaceholder="ค้นหาภาค..."
              options={regionOptions}
              selected={selectedRegions}
              onChange={setSelectedRegions}
            />
          </div>

          <div className="min-w-0 lg:flex-1">
            <SearchableMultiSelect
              compact
              label="สาขา"
              placeholder="ทุกสาขา"
              searchPlaceholder="ค้นหารหัสหรือชื่อสาขา..."
              options={branchOptions}
              selected={selectedBranches}
              onChange={setSelectedBranches}
            />
          </div>

          <div className="min-w-0 lg:flex-[1.05]">
            <SearchableMultiSelect
              compact
              align="right"
              label="พนักงาน"
              placeholder="ทุกคน"
              searchPlaceholder="ค้นหารหัสพนักงาน หรือชื่อ..."
              options={employeeIndex.visibleOptions}
              selected={selectedEmployees}
              onChange={setSelectedEmployees}
            />
          </div>

          <div className="min-w-0 lg:flex-[1.1]">
            <SearchableMultiSelect
              compact
              align="right"
              label="ตำแหน่ง"
              placeholder="ทุกตำแหน่ง"
              searchPlaceholder="ค้นหาตำแหน่ง เช่น PSS, PSSR, BM..."
              options={positionIndex.options}
              selected={selectedPositions}
              onChange={setSelectedPositions}
            />
          </div>

          <div className="min-w-0 lg:flex-[1.1]">
            <SearchableMultiSelect
              compact
              align="right"
              label="ประเภท"
              placeholder="ทุกประเภท"
              searchPlaceholder="ค้นหาประเภทการเบิก..."
              options={CATEGORY_FILTER_OPTIONS}
              selected={selectedCategories}
              onChange={(next) => setSelectedCategories(next as MainCategory[])}
            />
          </div>

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={activeFilterCount === 0}
            title="เคลียร์ฟิลเตอร์ทั้งหมด"
            aria-label="เคลียร์ฟิลเตอร์ทั้งหมด"
            className={`col-span-2 sm:col-span-1 lg:w-auto lg:shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              activeFilterCount > 0
                ? 'border-black dark:border-[#FFCC00] bg-black dark:bg-[#FFCC00] text-white dark:text-black hover:opacity-90 cursor-pointer'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-400 dark:text-neutral-600 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>ล้าง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>
      </div>

      {/* 5-Card Status & Queue Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onOpenLedgerQueue?.('actionable')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#FFCC00] dark:hover:border-[#FFCC00] text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            All Task
          </p>
          <p className="text-2xl font-bold text-amber-600 dark:text-[#FFCC00] tabular-nums mt-1.5">
            {statusQueues.actionableCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenLedgerQueue?.('waiting_rm')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#FFCC00] dark:hover:border-[#FFCC00] text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Waiting For RM
          </p>
          <p className="text-2xl font-bold text-amber-600 dark:text-[#FFCC00] tabular-nums mt-1.5">
            {statusQueues.waitingRmCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenLedgerQueue?.('waiting_sa_admin')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#FFCC00] dark:hover:border-[#FFCC00] text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Waiting For SA Admin
          </p>
          <p className="text-2xl font-bold text-amber-600 dark:text-[#FFCC00] tabular-nums mt-1.5">
            {statusQueues.waitingSaAdminCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenLedgerQueue?.('rework')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-orange-500 dark:hover:border-orange-400 text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Rework
          </p>
          <p className="text-2xl font-bold text-orange-700 dark:text-orange-400 tabular-nums mt-1.5">
            {statusQueues.reworkCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenLedgerQueue?.('final_rejected')}
          className="col-span-2 sm:col-span-1 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-red-500 dark:hover:border-red-400 text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Reject
          </p>
          <p className="text-2xl font-bold text-red-700 dark:text-red-400 tabular-nums mt-1.5">
            {statusQueues.finalRejectedCount}
          </p>
        </button>
      </div>

      {/* Budget Alert Banner */}
      {alertBranches.length > 0 && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-black dark:text-white">
                แจ้งเตือนงบประมาณรายเดือนใกล้เต็มหรือเกินวงเงิน ({alertBranches.length} สาขา)
              </p>
              <p className="text-xs text-[#696969] dark:text-neutral-300 mt-0.5">
                {alertBranches
                  .map(
                    (r) =>
                      `${r.branch.name} (${r.pct.toFixed(0)}% · ${formatTHBCompact(r.used)} / ${formatTHBCompact(r.branch.monthlyBudget)})`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            ยอดค่าใช้จ่ายรวม (ไม่รวม Rework / Reject)
          </p>
          <p className="text-2xl font-bold text-black dark:text-white tabular-nums mt-2">
            {formatTHB(metrics.totalAmount)}
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            ทั้งหมด {metrics.totalCount} รายการ
          </p>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Waiting For RM
          </p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {formatTHB(metrics.pendingSupervisorAmount)}
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            รอ RM ตรวจสอบ 1 · {metrics.pendingSupervisorCount} รายการ
          </p>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            Waiting For SA Admin
          </p>
          <p className="text-2xl font-bold text-sky-800 dark:text-sky-400 tabular-nums mt-2">
            {formatTHB(metrics.pendingHqAmount)}
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            รอเบิกจ่าย {metrics.pendingHqCount} รายการ
          </p>
        </div>

        <div className="p-5 rounded-xl border border-black dark:border-neutral-700 bg-black dark:bg-neutral-950 text-white">
          <p className="text-xs font-medium text-neutral-300">Complete</p>
          <p className="text-2xl font-bold text-[#FFCC00] tabular-nums mt-2">
            {formatTHB(metrics.disbursedAmount)}
          </p>
          <p className="text-xs text-neutral-300 mt-1.5 tabular-nums">
            อนุมัติครบทุกสเตจ {metrics.disbursedCount} รายการ
          </p>
        </div>
      </div>

      {/* 1. Monthly Bar + Trend Line Chart */}
      <MonthlyTrendComboChart
        expenses={filteredExpenses}
        selectedYears={selectedYears}
        selectedMonths={selectedMonths}
        onToggleYearMonth={handleToggleYearMonth}
      />

      {/* 2. Region Bar Chart (7 cols) & Branch Bar Chart (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7">
          <RegionBarChart
            expenses={filteredExpenses}
            branches={branches}
            selectedRegions={selectedRegions}
            onToggleRegion={handleToggleRegion}
            onClearRegions={() => setSelectedRegions([])}
          />
        </div>
        <div className="xl:col-span-5">
          <BranchBarChart
            expenses={filteredExpenses}
            branches={branches}
            selectedBranches={selectedBranches}
            onToggleBranch={handleToggleBranch}
          />
        </div>
      </div>

      {/* 3. Category & Subcategory Bar Chart + Branch Monthly Budget Monitor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7">
          <CategoryBarChart
            expenses={filteredExpenses}
            selectedCategories={selectedCategories}
            onToggleCategory={handleToggleCategory}
            onClearCategories={() => setSelectedCategories([])}
          />
        </div>

        {/* Right: Branch Monthly Budgets */}
        <div className="xl:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-4">
          <div className="flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-black dark:text-white">
                งบประมาณประจำเดือนรายสาขา
              </h2>
              <span className="text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                {budgetTargetInfo.label}
              </span>
            </div>

            {branchBudgetRows.length === 0 ? (
              <div className="flex-1 min-h-[220px] flex items-center justify-center text-center text-sm text-[#696969] dark:text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg px-4">
                ยังไม่มีข้อมูลสาขาที่เปิดใช้งานตามเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {branchBudgetRows.map(({ branch, used, targetBudget, pct, isOver, isWarning }) => (
                  <div
                    key={branch.id}
                    className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-black dark:text-white truncate">
                          {branch.code} · {branch.name}
                        </p>
                        {branch.region && (
                          <p className="text-[11px] text-[#696969] dark:text-neutral-400 truncate">
                            {formatRegionLabel(branch.region)}
                          </p>
                        )}
                      </div>
                      <span
                        className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                          isOver
                            ? 'text-red-700 dark:text-red-400'
                            : isWarning
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-black dark:text-neutral-200'
                        }`}
                      >
                        {isOver
                          ? `เกินงบ (${pct.toFixed(0)}%)`
                          : isWarning
                          ? `ใกล้เต็มงบ (${pct.toFixed(0)}%)`
                          : `ปกติ (${pct.toFixed(0)}%)`}
                      </span>
                    </div>

                    <div className="h-2 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden mb-1.5">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOver
                            ? 'bg-red-600'
                            : isWarning
                            ? 'bg-amber-500'
                            : 'bg-[#FFCC00]'
                        }`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                      <span>ใช้ไปแล้ว {formatTHB(used)}</span>
                      <span>งบตั้งไว้ {formatTHB(targetBudget)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {branchBudgetRows.length > 0 && (
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs text-[#696969] dark:text-neutral-400 tabular-nums">
              <span>แสดง {branchBudgetRows.length} สาขา</span>
              <span className="font-medium text-black dark:text-neutral-200">
                รวมใช้ไป {formatTHBCompact(branchBudgetRows.reduce((s, r) => s + r.used, 0))} /{' '}
                {formatTHBCompact(branchBudgetRows.reduce((s, r) => s + r.targetBudget, 0))}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Recent Claims Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-black dark:text-white">
              รายการเคลื่อนไหวล่าสุด
            </h2>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              คลิกที่รายการเพื่อดูเอกสารแนบและดำเนินการตรวจสอบ
            </p>
          </div>
          {(metrics.pendingSupervisorCount > 0 || metrics.pendingHqCount > 0) && (
            <button
              type="button"
              onClick={onGoToApprovals}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-[#FFCC00] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>ไปที่งานรออนุมัติ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-black dark:text-white mb-1">
              ยังไม่มีรายการค่าใช้จ่ายตามตัวกรองที่เลือก
            </p>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mb-5">
              ลองกดเคลียร์ฟิลเตอร์ด้านบน หรือเริ่มต้นบันทึกรายการค่าใช้จ่ายพร้อมแนบใบเสร็จเข้าระบบ
            </p>
            <button
              type="button"
              onClick={onOpenNewExpense}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>บันทึกค่าใช้จ่ายรายการแรก</span>
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Recent Claims Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredExpenses.slice(0, 8).map((item) => {
                const status = STATUS_META[item.status];
                const regionLabel = formatRegionLabel(resolveExpenseRegion(item, branches));
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectExpense(item)}
                    className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 active:bg-neutral-100 dark:active:bg-neutral-800 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-black dark:text-white tabular-nums">
                        {item.expenseNo} · {formatThaiDate(item.expenseDate)}
                      </span>
                      <span className={`font-semibold whitespace-nowrap ${status.textColor}`}>
                        {status.shortLabel}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-black dark:text-white truncate">
                          {item.subCategory} · {item.branchName}
                        </p>
                        <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                          {regionLabel} · {item.requesterName || item.submittedByName}
                        </p>
                      </div>
                      <span className="text-base font-bold text-black dark:text-white tabular-nums whitespace-nowrap shrink-0">
                        {formatTHB(item.amount)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Recent Claims Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-xs font-medium text-[#696969] dark:text-neutral-400">
                    <th className="py-3 px-4 whitespace-nowrap">เลขที่เอกสาร</th>
                    <th className="py-3 px-4 whitespace-nowrap">วันที่</th>
                    <th className="py-3 px-4 whitespace-nowrap">ภาค · สาขา</th>
                    <th className="py-3 px-4 whitespace-nowrap">หมวดหมู่</th>
                    <th className="py-3 px-4 whitespace-nowrap">ผู้ยื่นเบิก</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">จำนวนเงิน</th>
                    <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                  {filteredExpenses.slice(0, 8).map((item) => {
                    const status = STATUS_META[item.status];
                    const regionLabel = formatRegionLabel(resolveExpenseRegion(item, branches));
                    return (
                      <tr
                        key={item.id}
                        onClick={() => onSelectExpense(item)}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-medium text-black dark:text-white tabular-nums whitespace-nowrap">
                          {item.expenseNo}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 tabular-nums whitespace-nowrap">
                          {formatThaiDate(item.expenseDate)}
                        </td>
                        <td className="py-3 px-4 text-xs text-black dark:text-white whitespace-nowrap">
                          <span className="font-medium">{item.branchName}</span>
                          <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                            {regionLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-black dark:text-white">
                          <span className="font-medium">{item.subCategory}</span>
                          <span className="text-[#696969] dark:text-neutral-400">
                            {' · '}
                            {item.mainCategory === 'field_ops' ? 'นอกสถานที่' : 'ภายในสาขา'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                          {item.requesterName || item.submittedByName}
                        </td>
                        <td className="py-3 px-4 text-sm font-semibold text-black dark:text-white tabular-nums text-right whitespace-nowrap">
                          {formatTHB(item.amount)}
                        </td>
                        <td
                          className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${status.textColor}`}
                        >
                          {status.shortLabel}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
