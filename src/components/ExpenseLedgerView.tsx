import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Paperclip,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  ExpenseClaim,
  ExpenseStatus,
  FIELD_ACTIVITY_LABELS,
  getRequiredApprovalTier,
  MainCategory,
  STATUS_META,
  VEHICLE_TYPE_LABELS,
} from '../types/expense';
import {
  buildBranchOptions,
  buildEmployeeFilterIndex,
  buildPositionFilterIndex,
  buildRegionOptions,
  buildYearOptions,
  CATEGORY_FILTER_OPTIONS,
  FilterOption,
  matchesDateRange,
} from '../utils/filters';
import {
  formatThaiDate,
  formatTHB,
  resolveExpenseRegion,
} from '../utils/format';
import { DateRangeFilter } from './DateRangeFilter';
import { SearchableMultiSelect } from './SearchableMultiSelect';

export type LedgerQueueMode =
  | 'all'
  | 'actionable'
  | 'waiting_rm'
  | 'waiting_sa_admin'
  | 'rework'
  | 'final_rejected';

const STATUS_FILTER_OPTIONS: FilterOption[] = [
  { value: 'pending_supervisor', label: 'Waiting For RM' },
  { value: 'pending_hq', label: 'Waiting For SA Admin' },
  { value: 'disbursed', label: 'Complete' },
  { value: 'rejected', label: 'Rework (ตีกลับแก้ไข)' },
  { value: 'final_rejected', label: 'Reject (ไม่อนุมัติ)' },
];

interface ExpenseLedgerViewProps {
  onSelectExpense: (expense: ExpenseClaim) => void;
  onOpenNewExpense: () => void;
  presetSignal?: { mode: LedgerQueueMode; nonce: number } | null;
}

export function ExpenseLedgerView({
  onSelectExpense,
  onOpenNewExpense,
  presetSignal,
}: ExpenseLedgerViewProps) {
  const { expenses, branches, staffDirectory, allUsers, effectiveActor, userProfile } =
    useFirebase();
  const role = effectiveActor?.role || 'salesperson';

  const [queueMode, setQueueMode] = useState<LedgerQueueMode>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [selectedPositions, setSelectedPositions] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<MainCategory[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<ExpenseStatus[]>([]);

  useEffect(() => {
    if (!presetSignal) return;
    if (presetSignal.mode === 'waiting_rm') {
      setQueueMode('all');
      setSelectedStatuses(['pending_supervisor']);
    } else if (presetSignal.mode === 'waiting_sa_admin') {
      setQueueMode('all');
      setSelectedStatuses(['pending_hq']);
    } else if (presetSignal.mode === 'rework') {
      setQueueMode('all');
      setSelectedStatuses(['rejected']);
    } else if (presetSignal.mode === 'final_rejected') {
      setQueueMode('all');
      setSelectedStatuses(['final_rejected']);
    } else {
      setSelectedStatuses([]);
      setQueueMode(presetSignal.mode);
    }
  }, [presetSignal?.nonce, presetSignal?.mode]);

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
    (searchTerm.trim() ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0) +
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0) +
    (selectedEmployees.length > 0 ? 1 : 0) +
    (selectedPositions.length > 0 ? 1 : 0) +
    (selectedCategories.length > 0 ? 1 : 0) +
    (selectedStatuses.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setSelectedYears([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedEmployees([]);
    setSelectedPositions([]);
    setSelectedCategories([]);
    setSelectedStatuses([]);
    setQueueMode('all');
  };

  const filteredByAttributes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return expenses.filter((item) => {
      const region = resolveExpenseRegion(item, branches);
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(item.status)) return false;
      if (!matchesDateRange(item.expenseDate, dateFrom, dateTo)) return false;
      if (
        selectedYears.length > 0 &&
        (!item.expenseDate || !selectedYears.includes(item.expenseDate.slice(0, 4)))
      ) {
        return false;
      }
      if (selectedRegions.length > 0 && !selectedRegions.includes(region)) return false;
      if (selectedBranches.length > 0 && !selectedBranches.includes(item.branchId)) return false;
      if (selectedCategories.length > 0 && !selectedCategories.includes(item.mainCategory)) {
        return false;
      }
      if (!employeeIndex.matchesExpense(item, selectedEmployees)) return false;
      if (!positionIndex.matchesExpense(item, selectedPositions)) return false;
      if (q) {
        const resolvedPos = positionIndex.resolveExpensePosition(item);
        const hay = [
          item.expenseNo,
          item.description,
          item.subCategory,
          region,
          item.branchName,
          item.costCenter || '',
          item.requesterName || '',
          item.requesterEmployeeCode || '',
          item.requesterSalesCode || '',
          resolvedPos,
          item.submittedByName,
          item.licensePlate || '',
          item.customerCode || '',
          item.customerName || '',
          item.paymentRef,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    expenses,
    branches,
    employeeIndex,
    positionIndex,
    searchTerm,
    dateFrom,
    dateTo,
    selectedStatuses,
    selectedYears,
    selectedRegions,
    selectedBranches,
    selectedEmployees,
    selectedPositions,
    selectedCategories,
  ]);

  const queues = useMemo(() => {
    const waitingRm = filteredByAttributes.filter(
      (e) => e.status === 'pending_supervisor'
    );
    const waitingSaAdmin = filteredByAttributes.filter(
      (e) => e.status === 'pending_hq'
    );
    const reworkMine = filteredByAttributes.filter(
      (e) => e.status === 'rejected' && e.submittedByUid === userProfile?.uid
    );
    const allRework = filteredByAttributes.filter((e) => e.status === 'rejected');
    const finalRejectedMine = filteredByAttributes.filter(
      (e) => e.status === 'final_rejected' && e.submittedByUid === userProfile?.uid
    );
    const allFinalRejected = filteredByAttributes.filter(
      (e) => e.status === 'final_rejected'
    );

    let actionable: ExpenseClaim[] = [];
    if (role === 'supervisor') {
      actionable = waitingRm;
    } else if (role === 'hq_finance') {
      actionable = waitingSaAdmin;
    } else if (role === 'admin') {
      actionable = [...waitingRm, ...waitingSaAdmin];
    } else {
      actionable = [
        ...reworkMine,
        ...waitingRm.filter((e) => e.submittedByUid === userProfile?.uid),
      ];
    }

    return {
      all: filteredByAttributes,
      actionable,
      waitingRm,
      waitingSaAdmin,
      rework: role === 'salesperson' ? reworkMine : allRework,
      finalRejected: role === 'salesperson' ? finalRejectedMine : allFinalRejected,
    };
  }, [filteredByAttributes, role, userProfile?.uid]);

  const filtered =
    queueMode === 'all'
      ? queues.all
      : queueMode === 'actionable'
      ? queues.actionable
      : queueMode === 'waiting_rm'
      ? queues.waitingRm
      : queueMode === 'waiting_sa_admin'
      ? queues.waitingSaAdmin
      : queueMode === 'rework'
      ? queues.rework
      : queues.finalRejected;

  const filteredSum = useMemo(
    () => filtered.reduce((sum, item) => sum + item.amount, 0),
    [filtered]
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-black dark:text-white">
          รายการค่าใช้จ่าย
        </h1>
      </div>

      {/* Filter Bar (Top Single-Line) */}
      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="relative col-span-2 sm:col-span-3 md:col-span-2 lg:flex-[1.35] min-w-0">
            <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาเอกสาร, ทะเบียน, ลูกค้า..."
              className="w-full pl-8 pr-2.5 py-1.5 min-h-[36px] text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
            />
          </div>

          <div className="min-w-0 lg:flex-[1.05]">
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

          <div className="min-w-0 lg:flex-[0.72]">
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

          <div className="min-w-0 lg:flex-[0.95]">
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

          <div className="min-w-0 lg:flex-1">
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

          <div className="min-w-0 lg:flex-[1.05]">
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

          <div className="min-w-0 lg:flex-[1.05]">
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
                setSelectedStatuses(next as ExpenseStatus[]);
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
      </div>

      {/* Table / Queue List */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/60 flex items-center justify-between text-xs text-[#696969] dark:text-neutral-400">
          <span className="tabular-nums">พบทั้งหมด {filtered.length} รายการ</span>
          <span className="tabular-nums font-medium text-black dark:text-white">
            ยอดรวมตามตัวกรอง: {formatTHB(filteredSum)}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            {queueMode !== 'all' && (
              <CheckCircle2 className="w-8 h-8 text-black dark:text-[#FFCC00] mx-auto mb-3" />
            )}
            <p className="text-sm font-medium text-black dark:text-white">
              {queueMode !== 'all'
                ? 'ไม่มีรายการค้างดำเนินการในคิวนี้'
                : 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา'}
            </p>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1">
              ลองปรับตัวกรองด้านบน เปลี่ยนเป็น &quot;ทั้งหมด&quot; หรือกดปุ่มบันทึกค่าใช้จ่ายใหม่เพื่อเพิ่มรายการ
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.map((item) => {
                const status = STATUS_META[item.status];
                const region = resolveExpenseRegion(item, branches);
                const resolvedPos = positionIndex.resolveExpensePosition(item);
                const tier = getRequiredApprovalTier(item.amount);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectExpense(item)}
                    className="w-full text-left p-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 active:bg-neutral-100 dark:active:bg-neutral-800 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-semibold text-black dark:text-white tabular-nums">
                          {item.expenseNo}
                        </span>
                        <span className="text-[#696969] dark:text-neutral-500">·</span>
                        <span className="text-[#696969] dark:text-neutral-400 tabular-nums">
                          {formatThaiDate(item.expenseDate)}
                        </span>
                      </div>
                      <span className={`font-semibold whitespace-nowrap shrink-0 ${status.textColor}`}>
                        {status.shortLabel}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-black dark:text-white truncate">
                          {item.subCategory} · {item.branchName}
                        </p>
                        <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                          {region}
                          {item.costCenter ? ` · CC: ${item.costCenter}` : ''}
                          {' · '}
                          {item.requesterName || item.submittedByName}
                          {resolvedPos !== 'ไม่ระบุตำแหน่ง' ? ` (${resolvedPos})` : ''}
                        </p>
                      </div>
                      <span className="text-base font-bold text-black dark:text-white tabular-nums whitespace-nowrap shrink-0">
                        {formatTHB(item.amount)}
                      </span>
                    </div>

                    <p className="text-xs text-[#696969] dark:text-neutral-400 line-clamp-1">
                      {item.description}
                    </p>

                    <p className="text-[11px] text-[#696969] dark:text-neutral-400 truncate">
                      ผู้อนุมัติตามวงเงิน: <span className="font-medium text-black dark:text-neutral-200">{tier.title}</span>
                    </p>

                    {item.supervisorNote && (
                      <p className="text-[11px] text-black dark:text-neutral-200 bg-[#FAFAFA] dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-0.5 line-clamp-1">
                        <span className="text-[#696969] dark:text-neutral-400">ข้อเสนอแนะ RM: </span>
                        {item.supervisorNote}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#696969] dark:text-neutral-400 pt-0.5">
                      <span className="truncate">
                        {item.fieldActivityType
                          ? `${FIELD_ACTIVITY_LABELS[item.fieldActivityType]}${item.customerCode ? ` · ${item.customerCode}` : ''}`
                          : item.licensePlate
                          ? `${item.vehicleType ? VEHICLE_TYPE_LABELS[item.vehicleType] : 'รถ'} · ${item.licensePlate}`
                          : item.mainCategory === 'field_ops'
                          ? 'ค่าปฏิบัติงานนอกสถานที่'
                          : 'ค่าใช้จ่ายภายในสาขา'}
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
                    <th className="py-3 px-4 whitespace-nowrap">เลขที่เอกสาร</th>
                    <th className="py-3 px-4 whitespace-nowrap">วันที่</th>
                    <th className="py-3 px-4 whitespace-nowrap">ภาค / สาขา</th>
                    <th className="py-3 px-4 whitespace-nowrap">ประเภท / หมวดย่อย</th>
                    <th className="py-3 px-4">รายละเอียด</th>
                    <th className="py-3 px-4 whitespace-nowrap">ผู้ยื่นเบิก</th>
                    <th className="py-3 px-4 whitespace-nowrap text-center">ไฟล์</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">จำนวนเงิน</th>
                    <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                  {filtered.map((item) => {
                    const status = STATUS_META[item.status];
                    const region = resolveExpenseRegion(item, branches);
                    const resolvedPos = positionIndex.resolveExpensePosition(item);
                    const tier = getRequiredApprovalTier(item.amount);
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
                          <span>{item.branchName}</span>
                          <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                            {region}
                            {item.costCenter ? ` · CC: ${item.costCenter}` : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className="font-medium text-black dark:text-white">{item.subCategory}</span>
                          <span className="text-[#696969] dark:text-neutral-400">
                            {' · '}
                            {item.mainCategory === 'field_ops' ? 'นอกสถานที่' : 'ภายในสาขา'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 max-w-xs">
                          <p className="truncate">{item.description}</p>
                          {item.fieldActivityType && (
                            <p className="text-[11px] text-black dark:text-neutral-200 truncate mt-0.5">
                              {FIELD_ACTIVITY_LABELS[item.fieldActivityType]}
                              {item.customerCode ? ` · ${item.customerCode}` : ''}
                              {item.customerName ? ` (${item.customerName})` : ''}
                            </p>
                          )}
                          {(item.licensePlate || (item.roundTripKm && item.roundTripKm > 0)) && (
                            <p className="text-[11px] text-[#696969] dark:text-neutral-400 truncate mt-0.5 tabular-nums">
                              {item.vehicleType ? VEHICLE_TYPE_LABELS[item.vehicleType] : ''}
                              {item.licensePlate ? ` · ${item.licensePlate}` : ''}
                              {item.roundTripKm && item.roundTripKm > 0 ? ` · ${item.roundTripKm} กม.` : ''}
                            </p>
                          )}
                          {item.supervisorNote && (
                            <p className="text-[11px] text-black dark:text-neutral-200 truncate mt-0.5">
                              ข้อเสนอแนะ RM: {item.supervisorNote}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-black dark:text-white whitespace-nowrap">
                          <span>{item.requesterName || item.submittedByName}</span>
                          {(item.requesterEmployeeCode ||
                            item.requesterSalesCode ||
                            resolvedPos !== 'ไม่ระบุตำแหน่ง') && (
                            <span className="block text-[11px] font-mono text-[#696969] dark:text-neutral-400">
                              {[
                                item.requesterEmployeeCode,
                                resolvedPos !== 'ไม่ระบุตำแหน่ง' ? resolvedPos : '',
                                item.requesterSalesCode ? `ขาย ${item.requesterSalesCode}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 tabular-nums text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="w-3.5 h-3.5" />
                            {item.attachmentCount}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-sm font-semibold text-black dark:text-white tabular-nums text-right whitespace-nowrap">
                          {formatTHB(item.amount)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`block text-xs font-semibold ${status.textColor}`}>
                            {status.shortLabel}
                          </span>
                          <span className="block text-[10px] text-[#696969] dark:text-neutral-400">
                            {tier.title}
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
