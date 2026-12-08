import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Database, Loader2, Plus, RotateCcw } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  getChecklistProgress,
  getRequestSlaInfo,
  REQUEST_STATUS_META,
  REQUEST_TYPE_META,
  StaffRequest,
  StaffRequestPriority,
  StaffRequestType,
} from '../types/staffRequest';
import {
  buildRequestBranchOptions,
  buildRequestRegionOptions,
  buildRequestYearOptions,
  FilterOption,
  formatCleanBranchName,
  matchesDateRange,
  REQUEST_TYPE_FILTER_OPTIONS,
  THAI_MONTH_OPTIONS,
} from '../utils/filters';
import {
  formatRegionLabel,
  formatThaiDate,
  resolveStaffRequestRegion,
} from '../utils/format';
import { DateRangeFilter } from './DateRangeFilter';
import { SearchableMultiSelect } from './SearchableMultiSelect';
import {
  MonthlyRequestTrendChart,
  RequestBranchBarChart,
  RequestRegionBarChart,
  RequestTypeAndAccountChart,
} from './StaffRequestCharts';
import { StaffRequestQueueMode } from './StaffRequestLedgerView';

interface StaffRequestDashboardViewProps {
  onSelectRequest: (request: StaffRequest) => void;
  onOpenNewRequest: () => void;
  onOpenQueue: (mode: StaffRequestQueueMode) => void;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

const PRIORITY_OPTIONS: FilterOption[] = [
  { value: 'urgent', label: 'เร่งด่วน (Urgent)' },
  { value: 'normal', label: 'ปกติ (Normal)' },
];

export function StaffRequestDashboardView({
  onSelectRequest,
  onOpenNewRequest,
  onOpenQueue,
  onSuccess,
  onError,
}: StaffRequestDashboardViewProps) {
  const {
    userProfile,
    staffRequests,
    branches,
    staffDirectory,
    dataLoading,
    effectiveActor,
    previewMode,
    syncingMasterData,
    importingSheetData,
    autoSheetImportError,
    importGoogleSheetSeedData,
  } = useFirebase();

  const canImportSheet =
    !previewMode &&
    (userProfile?.role === 'admin' ||
      userProfile?.role === 'hr' ||
      userProfile?.role === 'parts_sa');
  const hasImportedSheet = useMemo(
    () =>
      staffRequests.some(
        (r) => r.id.startsWith('sheet-hr-') || r.requestNo.startsWith('MC-SHEET-')
      ),
    [staffRequests]
  );

  const handleImportSheetFromBanner = async () => {
    try {
      const res = await importGoogleSheetSeedData();
      onSuccess?.(
        `นำเข้า Google Sheet สำเร็จ: คำขอ ${res.requestsImported} รายการ (รอ SA ${res.pendingCount} / เสร็จแล้ว ${res.completedCount}), ทำเนียบ ${res.staffSynced} รายชื่อ`
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าข้อมูล Google Sheet ได้');
    }
  };

  const role = effectiveActor?.role || 'hr';
  const canCreateRequest = role === 'hr' || role === 'admin';

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<StaffRequestType[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<StaffRequestPriority[]>([]);

  const yearOptions = useMemo(() => buildRequestYearOptions(staffRequests), [staffRequests]);
  const regionOptions = useMemo(
    () => buildRequestRegionOptions(branches, staffRequests),
    [branches, staffRequests]
  );
  const branchOptions = useMemo(
    () =>
      buildRequestBranchOptions(branches, selectedRegions, selectedBranches, staffRequests),
    [branches, selectedRegions, selectedBranches, staffRequests]
  );

  const activeFilterCount =
    (dateFrom || dateTo ? 1 : 0) +
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedMonths.length > 0 ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0) +
    (selectedTypes.length > 0 ? 1 : 0) +
    (selectedPriorities.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSelectedYears([]);
    setSelectedMonths([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedTypes([]);
    setSelectedPriorities([]);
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

  const handleToggleRegion = (reg: string) => {
    setSelectedRegions((prev) =>
      prev.includes(reg) ? prev.filter((r) => r !== reg) : [...prev, reg]
    );
  };

  const handleToggleBranch = (branchId: string) => {
    setSelectedBranches((prev) =>
      prev.includes(branchId) ? prev.filter((b) => b !== branchId) : [...prev, branchId]
    );
  };

  const handleToggleType = (typeKey: StaffRequestType) => {
    setSelectedTypes((prev) =>
      prev.includes(typeKey) ? prev.filter((t) => t !== typeKey) : [...prev, typeKey]
    );
  };

  const filteredRequests = useMemo(() => {
    return staffRequests.filter((r) => {
      if (!matchesDateRange(r.effectiveDate, dateFrom, dateTo)) return false;
      if (
        selectedYears.length > 0 &&
        (!r.effectiveDate || !selectedYears.includes(r.effectiveDate.slice(0, 4)))
      ) {
        return false;
      }
      if (
        selectedMonths.length > 0 &&
        (!r.effectiveDate ||
          r.effectiveDate.length < 7 ||
          !selectedMonths.includes(r.effectiveDate.slice(5, 7)))
      ) {
        return false;
      }
      if (selectedRegions.length > 0) {
        const reg = resolveStaffRequestRegion(r, branches);
        if (!selectedRegions.includes(reg)) return false;
      }
      if (
        selectedBranches.length > 0 &&
        !selectedBranches.includes(r.targetBranchId) &&
        !selectedBranches.includes(r.fromBranchId)
      ) {
        return false;
      }
      if (selectedTypes.length > 0 && !selectedTypes.includes(r.requestType)) return false;
      if (selectedPriorities.length > 0 && !selectedPriorities.includes(r.priority)) return false;
      return true;
    });
  }, [
    staffRequests,
    branches,
    dateFrom,
    dateTo,
    selectedYears,
    selectedMonths,
    selectedRegions,
    selectedBranches,
    selectedTypes,
    selectedPriorities,
  ]);

  const stats = useMemo(() => {
    const active = filteredRequests.filter((r) => r.status !== 'cancelled');
    const pendingSa = active.filter((r) => r.status === 'pending_sa');
    const inProgress = active.filter((r) => r.status === 'in_progress');
    const reworkHr = active.filter((r) => r.status === 'rework_hr');
    const completed = active.filter((r) => r.status === 'completed');

    const urgentPending = active.filter(
      (r) =>
        r.priority === 'urgent' &&
        (r.status === 'pending_sa' || r.status === 'in_progress' || r.status === 'rework_hr')
    );

    const slaOverdue = active.filter((r) => getRequestSlaInfo(r).state === 'overdue');
    const slaDueSoon = active.filter((r) => getRequestSlaInfo(r).state === 'due_soon');

    // Average lead time in hours for completed items with timestamps
    const leadTimesHours: number[] = [];
    completed.forEach((r) => {
      const startMs = r.createdAt?.toMillis();
      const endMs = r.completedAtMs;
      if (startMs && endMs && endMs >= startMs) {
        leadTimesHours.push((endMs - startMs) / (1000 * 60 * 60));
      }
    });
    const avgLeadHours =
      leadTimesHours.length > 0
        ? leadTimesHours.reduce((s, h) => s + h, 0) / leadTimesHours.length
        : 0;

    const missingSalesCodeCount = staffDirectory.filter(
      (s) => s.isActive && !s.salesCode?.trim()
    ).length;

    const newHireCount = active.filter((r) => r.requestType === 'new_hire').length;
    const transferCount = active.filter((r) => r.requestType === 'transfer').length;
    const resignCount = active.filter((r) => r.requestType === 'resign').length;

    return {
      totalActive: active.length,
      pendingSaCount: pendingSa.length,
      inProgressCount: inProgress.length,
      reworkHrCount: reworkHr.length,
      completedCount: completed.length,
      urgentPendingCount: urgentPending.length,
      slaOverdue,
      slaDueSoon,
      avgLeadHours,
      missingSalesCodeCount,
      newHireCount,
      transferCount,
      resignCount,
    };
  }, [filteredRequests, staffDirectory]);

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
            แดชบอร์ดติดตามงานพนักงานขาย (HR ↔ Parts MKT SA)
          </h1>
          <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
            ติดตามสถานะการขอรหัสขาย Account พนักงานใหม่ โอนย้ายสาขา และแจ้งลาออกแบบเรียลไทม์
          </p>
        </div>

        {canCreateRequest && (
          <button
            type="button"
            onClick={onOpenNewRequest}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>แจ้งเรื่องพนักงานใหม่</span>
          </button>
        )}
      </div>

      {/* One-click / Auto Google Sheet import banner when Firestore has no imported Sheet rows */}
      {!previewMode && !hasImportedSheet && (
        canImportSheet ? (
          <div
            className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              autoSheetImportError
                ? 'border-red-300 dark:border-red-800/80 bg-red-50/80 dark:bg-red-950/30'
                : 'border-amber-300 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/25'
            }`}
          >
            <div className="flex items-start gap-3">
              {importingSheetData || syncingMasterData ? (
                <Loader2 className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5 animate-spin" />
              ) : autoSheetImportError ? (
                <AlertTriangle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              ) : (
                <Database className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-semibold text-black dark:text-white">
                  {importingSheetData || syncingMasterData
                    ? 'กำลังนำเข้าข้อมูลจากชีท Parts Salesman Update-HR (265 รายการ)...'
                    : autoSheetImportError
                    ? 'นำเข้าข้อมูลจากชีท Parts Salesman Update-HR ไม่สำเร็จ'
                    : 'ยังไม่มีข้อมูลจากชีท Parts Salesman Update-HR ในฐานข้อมูล'}
                </p>
                <p className="text-xs text-[#696969] dark:text-neutral-300 mt-0.5">
                  {autoSheetImportError
                    ? autoSheetImportError.toLowerCase().includes('permission')
                      ? `สาเหตุ: ${autoSheetImportError} — กรุณาอัปเดตและกด Publish Firestore Rules ล่าสุดลงในฐานข้อมูลของโปรเจกต์ แล้วกดปุ่มลองนำเข้าใหม่อีกครั้ง`
                      : `สาเหตุ: ${autoSheetImportError}`
                    : 'นำเข้าข้อมูลจาก Sheets: Parts Salesman Update-HR (265 รายการ), Parts Salesman Database และ For Checking SLMN เข้าสู่ระบบได้ทันที'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={importingSheetData || syncingMasterData}
              onClick={() => void handleImportSheetFromBanner()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              {importingSheetData || syncingMasterData ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Database className="w-4 h-4" />
              )}
              <span>
                {importingSheetData || syncingMasterData
                  ? 'กำลังนำเข้า Google Sheet...'
                  : autoSheetImportError
                  ? 'ลองนำเข้าข้อมูล Google Sheet ใหม่อีกครั้ง'
                  : 'นำเข้าข้อมูล Google Sheet (265 รายการ + Checking SLMN)'}
              </span>
            </button>
          </div>
        ) : (
          staffRequests.length === 0 && (
            <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 flex items-start gap-3">
              <Database className="w-5 h-5 text-amber-600 dark:text-[#FFCC00] shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-black dark:text-white">
                  ยังไม่มีข้อมูลคำขอจากชีท Parts Salesman Update-HR ในฐานข้อมูล
                </p>
                <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                  กรุณาให้ผู้ดูแลระบบ (Admin) หรือทีม HR / Parts MKT SA เข้าสู่ระบบและกดนำเข้าข้อมูล Google Sheet บนแดชบอร์ดนี้
                </p>
              </div>
            </div>
          )
        )
      )}

      {/* Filter Bar */}
      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="min-w-0 lg:flex-[1.15]">
            <DateRangeFilter
              compact
              label="วันที่มีผล"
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
              searchPlaceholder="ค้นหาปี..."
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
              searchPlaceholder="ค้นหาเดือน..."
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
              searchPlaceholder="ค้นหาสาขา..."
              options={branchOptions}
              selected={selectedBranches}
              onChange={setSelectedBranches}
            />
          </div>

          <div className="min-w-0 lg:flex-1">
            <SearchableMultiSelect
              compact
              align="right"
              label="ประเภทคำขอ"
              placeholder="ทุกประเภท"
              searchPlaceholder="ค้นหาประเภท..."
              options={REQUEST_TYPE_FILTER_OPTIONS}
              selected={selectedTypes}
              onChange={(next) => setSelectedTypes(next as StaffRequestType[])}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.9]">
            <SearchableMultiSelect
              compact
              align="right"
              label="ความเร่งด่วน"
              placeholder="ทั้งหมด"
              searchPlaceholder="ปกติ / เร่งด่วน..."
              options={PRIORITY_OPTIONS}
              selected={selectedPriorities}
              onChange={(next) => setSelectedPriorities(next as StaffRequestPriority[])}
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

      {/* 5-Card Status Queue Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onOpenQueue('actionable')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#FFCC00] dark:hover:border-[#FFCC00] text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            งานคงค้างที่ต้องติดตาม
          </p>
          <p className="text-2xl font-bold text-black dark:text-[#FFCC00] tabular-nums mt-1.5">
            {stats.pendingSaCount + stats.inProgressCount + stats.reworkHrCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenQueue('pending_sa')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#FFCC00] dark:hover:border-[#FFCC00] text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            รอ SA รับเรื่อง
          </p>
          <p className="text-2xl font-bold text-amber-600 dark:text-[#FFCC00] tabular-nums mt-1.5">
            {stats.pendingSaCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenQueue('in_progress')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-sky-500 dark:hover:border-sky-400 text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            SA กำลังดำเนินการ
          </p>
          <p className="text-2xl font-bold text-sky-700 dark:text-sky-400 tabular-nums mt-1.5">
            {stats.inProgressCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenQueue('rework_hr')}
          className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-orange-500 dark:hover:border-orange-400 text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            ตีกลับ HR (Rework)
          </p>
          <p className="text-2xl font-bold text-orange-700 dark:text-orange-400 tabular-nums mt-1.5">
            {stats.reworkHrCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenQueue('completed')}
          className="col-span-2 sm:col-span-1 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-emerald-500 dark:hover:border-emerald-400 text-left transition-colors cursor-pointer flex flex-col justify-between"
        >
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            เสร็จสิ้นแล้ว
          </p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1.5">
            {stats.completedCount}
          </p>
        </button>
      </div>

      {/* Real-Time SLA & Rework Alert Banner */}
      {(stats.slaOverdue.length > 0 || stats.slaDueSoon.length > 0 || stats.reworkHrCount > 0) && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-black dark:text-white">
                แจ้งเตือนงานเร่งด่วนและ SLA ที่ต้องติดตาม
              </p>
              <p className="text-xs text-[#696969] dark:text-neutral-300 mt-0.5">
                {[
                  stats.slaOverdue.length > 0
                    ? `เกินกำหนด SLA ${stats.slaOverdue.length} เรื่อง (${stats.slaOverdue
                        .slice(0, 3)
                        .map((r) => `${r.requestNo} ${r.staffNameTh}`)
                        .join(', ')})`
                    : '',
                  stats.slaDueSoon.length > 0
                    ? `ใกล้ครบกำหนด SLA ${stats.slaDueSoon.length} เรื่อง`
                    : '',
                  stats.reworkHrCount > 0
                    ? `ตีกลับรอ HR แก้ไข ${stats.reworkHrCount} เรื่อง`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenQueue(stats.slaOverdue.length > 0 ? 'sla_overdue' : 'rework_hr')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>ตรวจสอบรายการแจ้งเตือน</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            คำขอทั้งหมด (ไม่รวมยกเลิก)
          </p>
          <p className="text-2xl font-bold text-black dark:text-white tabular-nums mt-2">
            {stats.totalActive} เรื่อง
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            เข้าใหม่ {stats.newHireCount} · โอนย้าย {stats.transferCount} · ลาออก {stats.resignCount}
          </p>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            คิวงานที่ Parts MKT SA ต้องดำเนินการ
          </p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-2">
            {stats.pendingSaCount + stats.inProgressCount} เรื่อง
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            งานเร่งด่วนค้าง {stats.urgentPendingCount} เรื่อง · เกิน SLA {stats.slaOverdue.length} เรื่อง
          </p>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            รอ HR แก้ไข / ข้อมูลพนักงานขายรออัปเดต
          </p>
          <p className="text-2xl font-bold text-orange-700 dark:text-orange-400 tabular-nums mt-2">
            {stats.reworkHrCount} เรื่อง
          </p>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1.5 tabular-nums">
            ทำเนียบขายยังไม่มี Sales Code: {stats.missingSalesCodeCount} คน
          </p>
        </div>

        <div className="p-5 rounded-xl border border-black dark:border-neutral-700 bg-black dark:bg-neutral-950 text-white">
          <p className="text-xs font-medium text-neutral-300">
            ดำเนินการเสร็จสิ้น &amp; เวลาปิดงานเฉลี่ย
          </p>
          <p className="text-2xl font-bold text-[#FFCC00] tabular-nums mt-2">
            {stats.completedCount} เรื่อง
          </p>
          <p className="text-xs text-neutral-300 mt-1.5 tabular-nums">
            {stats.avgLeadHours > 0
              ? `Lead Time เฉลี่ย ${
                  stats.avgLeadHours >= 24
                    ? `${(stats.avgLeadHours / 24).toFixed(1)} วัน`
                    : `${stats.avgLeadHours.toFixed(1)} ชม.`
                }`
              : 'ซิงค์เข้าทำเนียบพนักงานขายอัตโนมัติ'}
          </p>
        </div>
      </div>

      {/* 1. Monthly Stacked Bar + Trend Line Chart */}
      <MonthlyRequestTrendChart
        requests={filteredRequests}
        selectedYears={selectedYears}
        selectedMonths={selectedMonths}
        onToggleYearMonth={handleToggleYearMonth}
      />

      {/* 2. Region Bar Chart & Branch Bar Chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7">
          <RequestRegionBarChart
            requests={filteredRequests}
            branches={branches}
            selectedRegions={selectedRegions}
            onToggleRegion={handleToggleRegion}
          />
        </div>
        <div className="xl:col-span-5">
          <RequestBranchBarChart
            requests={filteredRequests}
            selectedBranches={selectedBranches}
            onToggleBranch={handleToggleBranch}
          />
        </div>
      </div>

      {/* 3. Request Type & Account Provisioning Progress */}
      <RequestTypeAndAccountChart
        requests={filteredRequests}
        selectedTypes={selectedTypes}
        onToggleType={handleToggleType}
      />

      {/* 4. Recent HR ↔ SA Requests Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-black dark:text-white">
              รายการเคลื่อนไหวล่าสุด (HR ↔ Parts MKT SA)
            </h2>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              คลิกที่รายการเพื่อดูรายละเอียด อัปเดต Checklist รหัสขาย และติดตาม SLA
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenQueue('actionable')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-[#FFCC00] hover:underline cursor-pointer whitespace-nowrap"
          >
            <span>ไปที่หน้าติดตามคำขอทั้งหมด</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {filteredRequests.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-black dark:text-white mb-1">
              ยังไม่มีคำขอพนักงานขายตามตัวกรองที่เลือก
            </p>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mb-5">
              เริ่มต้นสร้างคำขอพนักงานใหม่ โอนย้ายสาขา หรือแจ้งลาออกเพื่อให้ทีม Parts MKT SA ดำเนินการต่อ
            </p>
            {canCreateRequest && (
              <button
                type="button"
                onClick={onOpenNewRequest}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>แจ้งเรื่องพนักงานขายรายการแรก</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredRequests.slice(0, 10).map((item) => {
                const statusMeta = REQUEST_STATUS_META[item.status];
                const typeMeta = REQUEST_TYPE_META[item.requestType];
                const progress = getChecklistProgress(item);
                const sla = getRequestSlaInfo(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRequest(item)}
                    className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-black dark:text-white tabular-nums">
                        {item.requestNo} · {formatThaiDate(item.effectiveDate)}
                      </span>
                      <span className={`font-semibold whitespace-nowrap ${statusMeta.textColor}`}>
                        {statusMeta.shortLabel}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-black dark:text-white truncate">
                          {item.staffNameTh} ({item.employeeCode})
                        </p>
                        <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                          <span className={`font-semibold ${typeMeta.accentText}`}>
                            {typeMeta.shortLabel}
                          </span>
                          {' · '}
                          {formatCleanBranchName(item.targetBranchName)}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-black dark:text-[#FFCC00] tabular-nums shrink-0">
                        {progress.done}/{progress.total} ({sla.label})
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-xs font-medium text-[#696969] dark:text-neutral-400">
                    <th className="py-3 px-4 whitespace-nowrap">เลขที่คำขอ</th>
                    <th className="py-3 px-4 whitespace-nowrap">ประเภทคำขอ</th>
                    <th className="py-3 px-4 whitespace-nowrap">พนักงาน · รหัสขาย</th>
                    <th className="py-3 px-4 whitespace-nowrap">ภาค · สาขาเป้าหมาย</th>
                    <th className="py-3 px-4 whitespace-nowrap">Account Checklist</th>
                    <th className="py-3 px-4 whitespace-nowrap">วันที่มีผล · SLA</th>
                    <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                  {filteredRequests.slice(0, 10).map((item) => {
                    const statusMeta = REQUEST_STATUS_META[item.status];
                    const typeMeta = REQUEST_TYPE_META[item.requestType];
                    const progress = getChecklistProgress(item);
                    const sla = getRequestSlaInfo(item);
                    const regionLabel = formatRegionLabel(
                      resolveStaffRequestRegion(item, branches)
                    );
                    return (
                      <tr
                        key={item.id}
                        onClick={() => onSelectRequest(item)}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-medium text-black dark:text-white tabular-nums whitespace-nowrap">
                          {item.requestNo}
                          {item.priority === 'urgent' && (
                            <span className="block text-[11px] font-sans font-semibold text-red-700 dark:text-red-400">
                              เร่งด่วน
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className={`font-semibold block ${typeMeta.accentText}`}>
                            {typeMeta.shortLabel}
                          </span>
                          <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                            {item.position}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className="font-medium text-black dark:text-white block">
                            {item.staffNameTh}
                          </span>
                          <span className="font-mono text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                            {item.employeeCode} ·{' '}
                            <strong className="text-black dark:text-[#FFCC00]">
                              {item.salesCode || 'รอ SA สร้าง'}
                            </strong>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-black dark:text-white whitespace-nowrap">
                          <span className="font-medium">
                            {item.targetCostCenter ? `${item.targetCostCenter} - ` : ''}
                            {formatCleanBranchName(item.targetBranchName)}
                          </span>
                          <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                            {regionLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-black dark:text-white">
                            {progress.done}/{progress.total}
                          </span>{' '}
                          <span className="text-[#696969] dark:text-neutral-400">
                            ({progress.percent}%)
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums whitespace-nowrap">
                          <span className="text-black dark:text-white block">
                            {formatThaiDate(item.effectiveDate)}
                          </span>
                          <span
                            className={`text-[11px] ${
                              sla.state === 'overdue'
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : sla.state === 'due_soon'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-[#696969] dark:text-neutral-400'
                            }`}
                          >
                            {sla.label}
                          </span>
                        </td>
                        <td
                          className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusMeta.textColor}`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${statusMeta.dotColor}`} />
                            <span>{statusMeta.shortLabel}</span>
                          </span>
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
