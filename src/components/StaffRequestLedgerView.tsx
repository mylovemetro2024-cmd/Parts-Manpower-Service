import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  getChecklistProgress,
  getRequestSlaInfo,
  REQUEST_STATUS_META,
  REQUEST_TYPE_META,
  StaffRequest,
  StaffRequestPriority,
  StaffRequestStatus,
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
} from '../utils/filters';
import {
  exportStaffRequestsToCSV,
  formatRegionLabel,
  formatThaiDate,
  resolveStaffRequestRegion,
} from '../utils/format';
import { DateRangeFilter } from './DateRangeFilter';
import { SearchableMultiSelect } from './SearchableMultiSelect';

export type StaffRequestQueueMode =
  | 'actionable'
  | 'all'
  | 'pending_sa'
  | 'in_progress'
  | 'rework_hr'
  | 'completed'
  | 'sla_overdue';

const STATUS_FILTER_OPTIONS: FilterOption[] = [
  { value: 'pending_sa', label: 'รอ Parts MKT SA รับเรื่อง' },
  { value: 'in_progress', label: 'กำลังดำเนินการ' },
  { value: 'rework_hr', label: 'ตีกลับ HR แก้ไข (Rework)' },
  { value: 'completed', label: 'เสร็จสิ้นแล้ว (Complete)' },
  { value: 'cancelled', label: 'ยกเลิกคำขอ' },
];

const PRIORITY_FILTER_OPTIONS: FilterOption[] = [
  { value: 'urgent', label: 'เร่งด่วน (Urgent)' },
  { value: 'normal', label: 'ปกติ (Normal)' },
];

interface StaffRequestLedgerViewProps {
  onSelectRequest: (request: StaffRequest) => void;
  onOpenNewRequest: () => void;
  presetSignal?: { mode: StaffRequestQueueMode; nonce: number } | null;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

export function StaffRequestLedgerView({
  onSelectRequest,
  onOpenNewRequest,
  presetSignal,
  onSuccess,
  onError,
}: StaffRequestLedgerViewProps) {
  const {
    staffRequests,
    branches,
    effectiveActor,
    userProfile,
    importingSheetData,
    importGoogleSheetSeedData,
  } = useFirebase();
  const role = effectiveActor?.role || 'hr';
  const canCreateRequest = role === 'hr' || role === 'admin';
  const canImportSheet =
    userProfile?.role === 'admin' ||
    userProfile?.role === 'hr' ||
    userProfile?.role === 'parts_sa';
  const hasImportedSheet = useMemo(
    () =>
      staffRequests.some(
        (r) => r.id.startsWith('sheet-hr-') || r.requestNo.startsWith('MC-SHEET-')
      ),
    [staffRequests]
  );

  const handleImportGoogleSheet = async () => {
    try {
      const res = await importGoogleSheetSeedData();
      onSuccess?.(
        `นำเข้า Google Sheet สำเร็จ: คำขอใหม่ ${res.requestsImported} รายการ (รอ SA ${res.pendingCount} / เสร็จแล้ว ${res.completedCount}), ทำเนียบ ${res.staffSynced} รายชื่อ`
      );
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าข้อมูล Google Sheet ได้');
    }
  };

  const [queueMode, setQueueMode] = useState<StaffRequestQueueMode>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<StaffRequestType[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<StaffRequestStatus[]>([]);
  const [selectedPriorities, setSelectedPriorities] = useState<StaffRequestPriority[]>([]);

  useEffect(() => {
    if (!presetSignal) return;
    setSelectedStatuses([]);
    setQueueMode(presetSignal.mode);
  }, [presetSignal?.nonce, presetSignal?.mode]);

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
    (searchTerm.trim() ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0) +
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0) +
    (selectedTypes.length > 0 ? 1 : 0) +
    (selectedStatuses.length > 0 ? 1 : 0) +
    (selectedPriorities.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setSelectedYears([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedTypes([]);
    setSelectedStatuses([]);
    setSelectedPriorities([]);
    setQueueMode('all');
  };

  const filteredByAttributes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffRequests.filter((item) => {
      const region = resolveStaffRequestRegion(item, branches);
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(item.status)) return false;
      if (selectedTypes.length > 0 && !selectedTypes.includes(item.requestType)) return false;
      if (selectedPriorities.length > 0 && !selectedPriorities.includes(item.priority)) return false;
      if (!matchesDateRange(item.effectiveDate, dateFrom, dateTo)) return false;
      if (
        selectedYears.length > 0 &&
        (!item.effectiveDate || !selectedYears.includes(item.effectiveDate.slice(0, 4)))
      ) {
        return false;
      }
      if (selectedRegions.length > 0 && !selectedRegions.includes(region)) return false;
      if (
        selectedBranches.length > 0 &&
        !selectedBranches.includes(item.targetBranchId) &&
        !selectedBranches.includes(item.fromBranchId)
      ) {
        return false;
      }
      if (q) {
        const hay = [
          item.requestNo,
          item.employeeCode,
          item.salesCode,
          item.staffNameTh,
          item.staffNameEn,
          item.corporateEmail,
          item.position,
          item.fromBranchName,
          item.fromCostCenter || '',
          item.targetBranchName,
          item.targetCostCenter || '',
          region,
          item.submittedByName,
          item.saActionByName,
          item.saAssignedName,
          item.hrNote,
          item.saNote,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    staffRequests,
    branches,
    searchTerm,
    dateFrom,
    dateTo,
    selectedYears,
    selectedRegions,
    selectedBranches,
    selectedTypes,
    selectedStatuses,
    selectedPriorities,
  ]);

  const queues = useMemo(() => {
    const pendingSa = filteredByAttributes.filter((r) => r.status === 'pending_sa');
    const inProgress = filteredByAttributes.filter((r) => r.status === 'in_progress');
    const reworkHr = filteredByAttributes.filter((r) => r.status === 'rework_hr');
    const completed = filteredByAttributes.filter((r) => r.status === 'completed');
    const slaOverdue = filteredByAttributes.filter((r) => {
      const sla = getRequestSlaInfo(r);
      return sla.state === 'overdue' || sla.state === 'due_soon';
    });

    let actionable: StaffRequest[] = [];
    if (role === 'parts_sa') {
      actionable = filteredByAttributes.filter(
        (r) => r.status === 'pending_sa' || r.status === 'in_progress'
      );
    } else if (role === 'hr') {
      actionable = filteredByAttributes.filter(
        (r) =>
          r.status === 'rework_hr' ||
          ((r.status === 'pending_sa' || r.status === 'in_progress') &&
            r.submittedByUid === userProfile?.uid)
      );
    } else if (role === 'admin') {
      actionable = filteredByAttributes.filter(
        (r) =>
          r.status === 'pending_sa' ||
          r.status === 'in_progress' ||
          r.status === 'rework_hr'
      );
    } else {
      actionable = filteredByAttributes.filter(
        (r) => r.status !== 'completed' && r.status !== 'cancelled'
      );
    }

    return {
      all: filteredByAttributes,
      actionable,
      pending_sa: pendingSa,
      in_progress: inProgress,
      rework_hr: reworkHr,
      completed,
      sla_overdue: slaOverdue,
    };
  }, [filteredByAttributes, role, userProfile?.uid]);

  const displayedList = queues[queueMode];

  const queueTabs: Array<{ id: StaffRequestQueueMode; label: string; count: number }> = [
    { id: 'actionable', label: 'งานที่ต้องติดตาม', count: queues.actionable.length },
    { id: 'all', label: 'ทั้งหมด', count: queues.all.length },
    { id: 'pending_sa', label: 'รอ SA รับเรื่อง', count: queues.pending_sa.length },
    { id: 'in_progress', label: 'กำลังดำเนินการ', count: queues.in_progress.length },
    { id: 'rework_hr', label: 'ตีกลับ HR', count: queues.rework_hr.length },
    { id: 'sla_overdue', label: 'ใกล้/เกิน SLA', count: queues.sla_overdue.length },
    { id: 'completed', label: 'เสร็จสิ้นแล้ว', count: queues.completed.length },
  ];

  const handleToggleTypeChip = (typeKey: StaffRequestType) => {
    setSelectedTypes((prev) =>
      prev.includes(typeKey) ? prev.filter((t) => t !== typeKey) : [...prev, typeKey]
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-black dark:text-white">
            ติดตามคำขอพนักงานขาย (HR ↔ Parts MKT SA)
          </h1>
          <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
            คิวงานประสานงานกลางสำหรับขอเปิดรหัสขาย Account โอนย้ายสาขา และแจ้งลาออก
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={displayedList.length === 0}
            onClick={() =>
              exportStaffRequestsToCSV(displayedList, 'METRO-CAT-Staff-Requests', branches)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] border border-black dark:border-neutral-600 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-black dark:text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({displayedList.length})</span>
          </button>

          {canCreateRequest && (
            <button
              type="button"
              onClick={onOpenNewRequest}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>แจ้งเรื่องพนักงานใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Explicit Google Sheet Import Banner (shown until imported) */}
      {canImportSheet && !hasImportedSheet && (
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-black dark:text-white">
              นำเข้าข้อมูล Google Sheet: Parts Salesman Update-HR · Database · Checking SLMN
            </p>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              พร้อมนำเข้า 265 รายการ (คำขอใหม่รอ SA 3 รายการ + ประวัติ 262 รายการ) และรหัสขาย 3 หลักที่ใช้แล้วทั้งหมด
            </p>
          </div>
          <button
            type="button"
            disabled={importingSheetData}
            onClick={() => void handleImportGoogleSheet()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {importingSheetData ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>
              {importingSheetData
                ? 'กำลังนำเข้าข้อมูล...'
                : 'นำเข้า Google Sheet (265 รายการ)'}
            </span>
          </button>
        </div>
      )}

      {/* Queue Segmented Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {queueTabs.map((tab) => {
          const isActive = queueMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedStatuses([]);
                setQueueMode(tab.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-black dark:border-[#FFCC00] bg-black dark:bg-[#FFCC00] text-white dark:text-black font-semibold'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-[#696969] dark:text-neutral-300 hover:border-black dark:hover:border-neutral-600'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                  isActive
                    ? 'bg-[#FFCC00] dark:bg-black text-black dark:text-[#FFCC00]'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-black dark:text-neutral-200'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="relative col-span-2 sm:col-span-3 md:col-span-2 lg:flex-[1.5] min-w-0">
            <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาเลขคำขอ, รหัสพนักงาน, รหัสขาย, ชื่อ, อีเมล, สาขา..."
              className="w-full pl-8 pr-2.5 py-1.5 min-h-[36px] text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
            />
          </div>

          <div className="min-w-0 lg:flex-[1.05]">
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

          <div className="min-w-0 lg:flex-[0.72]">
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

          <div className="min-w-0 lg:flex-[0.85]">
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

          <div className="min-w-0 lg:flex-[0.95]">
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

          <div className="min-w-0 lg:flex-[0.85]">
            <SearchableMultiSelect
              compact
              align="right"
              label="ความเร่งด่วน"
              placeholder="ทั้งหมด"
              searchPlaceholder="ปกติ / เร่งด่วน..."
              options={PRIORITY_FILTER_OPTIONS}
              selected={selectedPriorities}
              onChange={(next) => setSelectedPriorities(next as StaffRequestPriority[])}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.95]">
            <SearchableMultiSelect
              compact
              align="right"
              label="สถานะ"
              placeholder="ทุกสถานะ"
              searchPlaceholder="ค้นหาสถานะ..."
              options={STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={(next) => {
                setQueueMode('all');
                setSelectedStatuses(next as StaffRequestStatus[]);
              }}
            />
          </div>

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={activeFilterCount === 0 && queueMode === 'all'}
            title="เคลียร์ฟิลเตอร์ทั้งหมด"
            aria-label="เคลียร์ฟิลเตอร์ทั้งหมด"
            className={`col-span-2 sm:col-span-1 lg:w-auto lg:shrink-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              activeFilterCount > 0 || queueMode !== 'all'
                ? 'border-black dark:border-[#FFCC00] bg-black dark:bg-[#FFCC00] text-white dark:text-black hover:opacity-90 cursor-pointer'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-400 dark:text-neutral-600 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>ล้าง{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>

        {/* Interactive Request Type Quick Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-neutral-100 dark:border-neutral-800 text-xs">
          <span className="text-[11px] text-[#696969] dark:text-neutral-400 mr-1">
            กรองประเภทด่วน:
          </span>
          {(Object.keys(REQUEST_TYPE_META) as StaffRequestType[]).map((typeKey) => {
            const meta = REQUEST_TYPE_META[typeKey];
            const active = selectedTypes.includes(typeKey);
            return (
              <button
                key={typeKey}
                type="button"
                onClick={() => handleToggleTypeChip(typeKey)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black font-semibold'
                    : 'border-neutral-200 dark:border-neutral-700 bg-[#FAFAFA] dark:bg-neutral-950 text-[#696969] dark:text-neutral-300 hover:border-black dark:hover:border-neutral-500'
                }`}
              >
                {meta.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Table / List */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-[#696969] dark:text-neutral-400">
          <span className="tabular-nums">พบคำขอทั้งหมด {displayedList.length} รายการ</span>
          <span className="tabular-nums">
            คลิกที่รายการเพื่อเปิดดูรายละเอียด อัปเดต Checklist รหัสขาย/Account หรืออนุมัติปิดงาน
          </span>
        </div>

        {displayedList.length === 0 ? (
          <div className="py-14 px-6 text-center">
            {queueMode !== 'all' ? (
              <CheckCircle2 className="w-8 h-8 text-black dark:text-[#FFCC00] mx-auto mb-3" />
            ) : null}
            <p className="text-sm font-medium text-black dark:text-white">
              {queueMode !== 'all'
                ? 'ไม่มีคำขอค้างดำเนินการในคิวนี้'
                : 'ไม่พบคำขอพนักงานขายตามเงื่อนไขที่เลือก'}
            </p>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1">
              ลองปรับตัวกรองด้านบน หรือเลือกแท็บ &quot;ทั้งหมด&quot; เพื่อดูรายการย้อนหลัง
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {displayedList.map((item) => {
                const statusMeta = REQUEST_STATUS_META[item.status];
                const typeMeta = REQUEST_TYPE_META[item.requestType];
                const sla = getRequestSlaInfo(item);
                const progress = getChecklistProgress(item);
                const regionLabel = formatRegionLabel(resolveStaffRequestRegion(item, branches));

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRequest(item)}
                    className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 active:bg-neutral-100 dark:active:bg-neutral-800 transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-semibold text-black dark:text-white tabular-nums">
                          {item.requestNo}
                        </span>
                        {item.priority === 'urgent' && (
                          <span className="text-[11px] font-bold text-red-700 dark:text-red-400">
                            · เร่งด่วน
                          </span>
                        )}
                      </div>
                      <span className={`font-semibold whitespace-nowrap ${statusMeta.textColor}`}>
                        {statusMeta.shortLabel}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-black dark:text-white truncate">
                          {item.staffNameTh}{' '}
                          <span className="font-mono text-xs font-normal text-[#696969] dark:text-neutral-400">
                            ({item.employeeCode})
                          </span>
                        </p>
                        <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                          <span className={`font-semibold ${typeMeta.accentText}`}>
                            {typeMeta.shortLabel}
                          </span>
                          {' · '}
                          {item.position}
                          {item.salesCode ? ` · รหัสขาย ${item.salesCode}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-black dark:text-white shrink-0">
                        {progress.done}/{progress.total}
                      </span>
                    </div>

                    <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                      {item.requestType === 'transfer' && item.fromBranchName ? (
                        <>
                          {formatCleanBranchName(item.fromBranchName)} →{' '}
                          <span className="text-black dark:text-white font-medium">
                            {formatCleanBranchName(item.targetBranchName)}
                          </span>
                        </>
                      ) : (
                        <>
                          สาขา: <span className="text-black dark:text-white">{formatCleanBranchName(item.targetBranchName)}</span> ({regionLabel})
                        </>
                      )}
                    </p>

                    <div className="w-full h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#FFCC00] transition-all"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#696969] dark:text-neutral-400 pt-0.5">
                      <span
                        className={
                          sla.state === 'overdue'
                            ? 'font-semibold text-red-700 dark:text-red-400'
                            : sla.state === 'due_soon'
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : ''
                        }
                      >
                        มีผล {formatThaiDate(item.effectiveDate)} · {sla.label}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                        <Paperclip className="w-3 h-3" />
                        {item.attachmentCount}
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
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                    <th className="py-3 px-4 whitespace-nowrap">เลขที่คำขอ</th>
                    <th className="py-3 px-4 whitespace-nowrap">ประเภท</th>
                    <th className="py-3 px-4 whitespace-nowrap">พนักงานขาย / รหัส</th>
                    <th className="py-3 px-4 whitespace-nowrap">สาขา / Cost Center</th>
                    <th className="py-3 px-4 whitespace-nowrap">ความคืบหน้า Account</th>
                    <th className="py-3 px-4 whitespace-nowrap">วันที่มีผล · SLA</th>
                    <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                    <th className="py-3 px-4 whitespace-nowrap">ผู้ส่ง / ผู้รับผิดชอบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                  {displayedList.map((item) => {
                    const statusMeta = REQUEST_STATUS_META[item.status];
                    const typeMeta = REQUEST_TYPE_META[item.requestType];
                    const sla = getRequestSlaInfo(item);
                    const progress = getChecklistProgress(item);
                    const regionLabel = formatRegionLabel(
                      resolveStaffRequestRegion(item, branches)
                    );

                    return (
                      <tr
                        key={item.id}
                        onClick={() => onSelectRequest(item)}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/60 transition-colors cursor-pointer align-top"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-mono text-xs font-semibold text-black dark:text-white tabular-nums block">
                            {item.requestNo}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                            {item.priority === 'urgent' ? (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-red-700 dark:text-red-400">
                                <AlertTriangle className="w-3 h-3" />
                                เร่งด่วน
                              </span>
                            ) : (
                              <span className="text-[#696969] dark:text-neutral-400">ปกติ</span>
                            )}
                            {item.attachmentCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-[#696969] dark:text-neutral-400 tabular-nums">
                                · <Paperclip className="w-3 h-3" />
                                {item.attachmentCount}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap text-xs">
                          <span className={`font-semibold block ${typeMeta.accentText}`}>
                            {typeMeta.shortLabel}
                          </span>
                          <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                            {item.position}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-xs">
                          <p className="font-semibold text-black dark:text-white whitespace-nowrap">
                            {item.staffNameTh}
                            {item.staffNameEn ? (
                              <span className="font-normal text-[#696969] dark:text-neutral-400">
                                {' '}
                                ({item.staffNameEn})
                              </span>
                            ) : null}
                          </p>
                          <p className="font-mono text-[11px] text-[#696969] dark:text-neutral-400 mt-0.5 whitespace-nowrap tabular-nums">
                            EMP: {item.employeeCode}
                            {' · '}
                            รหัสขาย:{' '}
                            <strong
                              className={
                                item.salesCode
                                  ? 'text-black dark:text-[#FFCC00]'
                                  : 'text-amber-700 dark:text-amber-400'
                              }
                            >
                              {item.salesCode || 'รอ SA สร้าง'}
                            </strong>
                          </p>
                          {item.corporateEmail && (
                            <p className="font-mono text-[11px] text-[#696969] dark:text-neutral-400 truncate max-w-[220px]">
                              {item.corporateEmail}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          {item.requestType === 'transfer' && item.fromBranchName ? (
                            <div className="space-y-0.5">
                              <span className="text-[11px] text-[#696969] dark:text-neutral-400 block">
                                {item.fromCostCenter ? `${item.fromCostCenter} - ` : ''}
                                {formatCleanBranchName(item.fromBranchName)}
                              </span>
                              <span className="inline-flex items-center gap-1 font-medium text-black dark:text-white">
                                <ArrowRight className="w-3 h-3 text-[#FFCC00]" />
                                {item.targetCostCenter ? `${item.targetCostCenter} - ` : ''}
                                {formatCleanBranchName(item.targetBranchName)}
                              </span>
                            </div>
                          ) : (
                            <div>
                              <span className="font-medium text-black dark:text-white block">
                                {item.targetCostCenter ? `${item.targetCostCenter} - ` : ''}
                                {formatCleanBranchName(item.targetBranchName)}
                              </span>
                              <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                                {regionLabel}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="w-28 space-y-1">
                            <div className="flex items-center justify-between text-[11px] tabular-nums">
                              <span className="text-[#696969] dark:text-neutral-400">
                                {progress.done}/{progress.total} รายการ
                              </span>
                              <span className="font-semibold text-black dark:text-white">
                                {progress.percent}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  progress.percent === 100
                                    ? 'bg-emerald-600 dark:bg-emerald-500'
                                    : 'bg-[#FFCC00]'
                                }`}
                                style={{ width: `${progress.percent}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                          <span className="text-black dark:text-white block">
                            มีผล {formatThaiDate(item.effectiveDate)}
                          </span>
                          <span
                            className={`text-[11px] font-medium block mt-0.5 ${
                              sla.state === 'overdue'
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : sla.state === 'due_soon'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : sla.state === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-[#696969] dark:text-neutral-400'
                            }`}
                          >
                            {sla.label}
                          </span>
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.textColor}`}>
                            <span className={`w-2 h-2 rounded-full ${statusMeta.dotColor} shrink-0`} />
                            <span>{statusMeta.shortLabel}</span>
                          </span>
                          {item.reworkReason && item.status === 'rework_hr' && (
                            <p className="text-[11px] text-orange-700 dark:text-orange-300 truncate max-w-[160px] mt-0.5">
                              {item.reworkReason}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className="block text-black dark:text-white">
                            HR: {item.submittedByName}
                          </span>
                          <span className="block text-[11px] text-[#696969] dark:text-neutral-400 mt-0.5">
                            SA: {item.saActionByName || item.saAssignedName || 'รอรับเรื่อง'}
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
