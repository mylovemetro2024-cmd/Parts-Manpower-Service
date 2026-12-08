import { useMemo, useState } from 'react';
import {
  Calendar,
  Database,
  Download,
  FileText,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  ACCOUNT_CHECKLIST_META,
  getChecklistProgress,
  REQUEST_STATUS_META,
  REQUEST_TYPE_META,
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
  THAI_MONTH_OPTIONS,
} from '../utils/filters';
import {
  exportStaffRequestsToCSV,
  formatRegionLabel,
  formatThaiDate,
  resolveStaffRequestRegion,
} from '../utils/format';
import { DateRangeFilter } from './DateRangeFilter';
import { SearchableMultiSelect } from './SearchableMultiSelect';
import { SystemLogsPanel } from './SystemLogsPanel';

const REPORT_STATUS_OPTIONS: FilterOption[] = [
  { value: 'completed', label: 'เสร็จสิ้นแล้ว (Complete)' },
  { value: 'in_progress', label: 'กำลังดำเนินการ' },
  { value: 'pending_sa', label: 'รอ Parts MKT SA รับเรื่อง' },
  { value: 'rework_hr', label: 'ตีกลับ HR แก้ไข' },
];

export function StaffReportsPrintView() {
  const { staffRequests, branches, userProfile } = useFirebase();
  const canViewSystemLogs =
    userProfile?.role === 'admin' ||
    userProfile?.role === 'parts_sa' ||
    userProfile?.role === 'hr' ||
    userProfile?.role === 'hq_finance';

  const [reportTab, setReportTab] = useState<'summary' | 'logs'>('summary');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedTypes, setSelectedTypes] = useState<StaffRequestType[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<StaffRequestStatus[]>(['completed']);
  const [logoError, setLogoError] = useState(false);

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
    (selectedStatuses.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setDateFrom('');
    setDateTo('');
    setSelectedYears([]);
    setSelectedMonths([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedTypes([]);
    setSelectedStatuses([]);
  };

  const applyMonthPreset = (offsetMonths: 0 | -1) => {
    const target = new Date();
    target.setDate(1);
    target.setMonth(target.getMonth() + offsetMonths);
    setDateFrom('');
    setDateTo('');
    setSelectedYears([String(target.getFullYear())]);
    setSelectedMonths([String(target.getMonth() + 1).padStart(2, '0')]);
  };

  const applyCurrentYearPreset = () => {
    setDateFrom('');
    setDateTo('');
    setSelectedYears([String(new Date().getFullYear())]);
    setSelectedMonths([]);
  };

  const reportRows = useMemo(() => {
    return staffRequests
      .filter((r) => {
        if (r.status === 'cancelled') return false;
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(r.status)) return false;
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
        if (
          selectedRegions.length > 0 &&
          !selectedRegions.includes(resolveStaffRequestRegion(r, branches))
        ) {
          return false;
        }
        if (
          selectedBranches.length > 0 &&
          !selectedBranches.includes(r.targetBranchId) &&
          !selectedBranches.includes(r.fromBranchId)
        ) {
          return false;
        }
        if (selectedTypes.length > 0 && !selectedTypes.includes(r.requestType)) return false;
        return true;
      })
      .sort((a, b) => {
        const dCmp = (a.effectiveDate || '').localeCompare(b.effectiveDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.requestNo || '').localeCompare(b.requestNo || '');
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
    selectedStatuses,
  ]);

  const summary = useMemo(() => {
    const byType = {
      new_hire: reportRows.filter((r) => r.requestType === 'new_hire').length,
      transfer: reportRows.filter((r) => r.requestType === 'transfer').length,
      resign: reportRows.filter((r) => r.requestType === 'resign').length,
      info_update: reportRows.filter((r) => r.requestType === 'info_update').length,
    };
    const completedCount = reportRows.filter((r) => r.status === 'completed').length;
    return { ...byType, completedCount, total: reportRows.length };
  }, [reportRows]);

  const printPeriodLabel = useMemo(() => {
    if (dateFrom || dateTo) {
      if (dateFrom && dateTo) {
        return dateFrom === dateTo
          ? formatThaiDate(dateFrom)
          : `${formatThaiDate(dateFrom)} - ${formatThaiDate(dateTo)}`;
      }
      return dateFrom ? `ตั้งแต่ ${formatThaiDate(dateFrom)}` : `ถึง ${formatThaiDate(dateTo)}`;
    }
    const yText =
      selectedYears.length === 0
        ? 'ทุกปี'
        : selectedYears.map((y) => `พ.ศ. ${Number(y) + 543}`).join(', ');
    const mText =
      selectedMonths.length === 0
        ? 'ทุกเดือน'
        : selectedMonths
            .map((m) => THAI_MONTH_OPTIONS.find((opt) => opt.value === m)?.label || m)
            .join(', ');
    return `${mText} (${yText})`;
  }, [dateFrom, dateTo, selectedYears, selectedMonths]);

  const printRegionLabel =
    selectedRegions.length === 0
      ? 'ทุกภาค'
      : selectedRegions.map((r) => formatRegionLabel(r)).join(', ');

  const derivedSignatures = useMemo(() => {
    const hrRow = [...reportRows].reverse().find((r) => Boolean(r.hrSignatureDataUrl?.trim()));
    const saRow = [...reportRows].reverse().find((r) => Boolean(r.saSignatureDataUrl?.trim()));
    const latestHrName = [...reportRows].reverse().find((r) => r.submittedByName)?.submittedByName || '';
    const latestSaName =
      [...reportRows].reverse().find((r) => r.saActionByName || r.saAssignedName)?.saActionByName ||
      [...reportRows].reverse().find((r) => r.saAssignedName)?.saAssignedName ||
      '';

    return {
      hrName: latestHrName,
      hrSig: hrRow?.hrSignatureDataUrl || '',
      saName: latestSaName,
      saSig: saRow?.saSignatureDataUrl || '',
    };
  }, [reportRows]);

  return (
    <div className="space-y-6">
      {canViewSystemLogs && (
        <div className="no-print inline-flex flex-wrap gap-1.5 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <button
            type="button"
            onClick={() => setReportTab('summary')}
            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              reportTab === 'summary'
                ? 'bg-[#FFCC00] text-black'
                : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>ใบสรุปส่งมอบรหัสขาย &amp; CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setReportTab('logs')}
            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[42px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              reportTab === 'logs'
                ? 'bg-[#FFCC00] text-black'
                : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span>Log กิจกรรมระบบและประวัติเข้าใช้ (Export Excel)</span>
          </button>
        </div>
      )}

      {canViewSystemLogs && reportTab === 'logs' ? (
        <SystemLogsPanel />
      ) : (
        <>
          <div className="no-print space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-black dark:text-white">
                  รายงานติดตามผลและใบสรุปส่งมอบงาน (HR ↔ Parts MKT SA)
                </h1>
                <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
                  พิมพ์ใบสรุปส่งมอบรหัสขาย / Account รายงวด หรือส่งออกไฟล์ CSV สำหรับตรวจทานย้อนหลัง
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={reportRows.length === 0}
                  onClick={() =>
                    exportStaffRequestsToCSV(reportRows, 'METRO-CAT-Staff-Handover', branches)
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 border border-black dark:border-neutral-600 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-black dark:text-white text-sm font-medium rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>ส่งออก CSV (Excel)</span>
                </button>
                <button
                  type="button"
                  disabled={reportRows.length === 0}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>พิมพ์ / บันทึก PDF</span>
                </button>
              </div>
            </div>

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

                <div className="min-w-0 lg:flex-[0.9]">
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

                <div className="min-w-0 lg:flex-[0.95]">
                  <SearchableMultiSelect
                    compact
                    align="right"
                    label="สถานะ"
                    placeholder="ทุกสถานะ"
                    searchPlaceholder="ค้นหาสถานะ..."
                    options={REPORT_STATUS_OPTIONS}
                    selected={selectedStatuses}
                    onChange={(next) => setSelectedStatuses(next as StaffRequestStatus[])}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleClearFilters}
                  disabled={activeFilterCount === 0}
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

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#696969] dark:text-neutral-400 inline-flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>ชุดตัวกรองด่วน:</span>
              </span>
              <button
                type="button"
                onClick={() => applyMonthPreset(0)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
              >
                เดือนปัจจุบัน
              </button>
              <button
                type="button"
                onClick={() => applyMonthPreset(-1)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
              >
                เดือนที่ผ่านมา
              </button>
              <button
                type="button"
                onClick={applyCurrentYearPreset}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
              >
                ทั้งปีปัจจุบัน
              </button>
              <button
                type="button"
                onClick={() => setSelectedStatuses([])}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
              >
                รวมรายการที่กำลังดำเนินการด้วย
              </button>
            </div>
          </div>

          {/* Printable Handover Report */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 sm:p-7 print:bg-white print:text-black print:border-none print:p-0">
            <div className="flex flex-col sm:flex-row print:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-black dark:border-neutral-700 print:border-black">
              <div className="flex items-center gap-4">
                {!logoError ? (
                  <div className="inline-block dark:bg-white dark:px-2 dark:py-1 dark:rounded-md print:p-0">
                    <img
                      src="/assets/aistudio/Metro_Logo__fce8548f.jpg"
                      alt="METRO CAT"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoError(true)}
                      className="h-10 w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="bg-[#FFCC00] text-black font-bold px-3 py-1.5 text-sm">
                    METRO | CAT
                  </div>
                )}
                <div>
                  <h2 className="text-lg font-bold text-black dark:text-white print:text-black">
                    ใบสรุปการประสานงานข้อมูลพนักงานขาย (HR ↔ Parts MKT SA)
                  </h2>
                  <p className="text-xs text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                    งวดวันที่มีผล: {printPeriodLabel} · ภาค: {printRegionLabel}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right print:text-right text-xs text-[#696969] dark:text-neutral-400 print:text-[#696969] tabular-nums">
                <p>จำนวนคำขอทั้งหมด: {summary.total} รายการ</p>
                <p>ดำเนินการเสร็จสิ้น: {summary.completedCount} รายการ</p>
              </div>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3 py-3.5 px-4 mt-4 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/50 print:bg-[#FAFAFA] border border-neutral-200 dark:border-neutral-700 print:border-neutral-300 text-xs tabular-nums">
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  พนักงานใหม่ (New Hire)
                </span>
                <span className="font-bold text-black dark:text-white print:text-black text-sm">
                  {summary.new_hire} รายการ
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  โอนย้ายสาขา (Transfer)
                </span>
                <span className="font-bold text-black dark:text-white print:text-black text-sm">
                  {summary.transfer} รายการ
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  ลาออก / ปิดสิทธิ์ (Resign)
                </span>
                <span className="font-bold text-black dark:text-white print:text-black text-sm">
                  {summary.resign} รายการ
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  ปรับปรุงข้อมูล / สิทธิ์เพิ่ม
                </span>
                <span className="font-bold text-black dark:text-white print:text-black text-sm">
                  {summary.info_update} รายการ
                </span>
              </div>
            </div>

            {/* Itemized Table */}
            <div className="overflow-x-auto mt-4">
              {reportRows.length === 0 ? (
                <p className="text-center py-10 text-sm text-[#696969] dark:text-neutral-400">
                  ไม่พบรายการคำขอตามเงื่อนไขที่เลือก
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs print:text-[11px]">
                  <thead>
                    <tr className="border-y border-black dark:border-neutral-700 print:border-black text-black dark:text-white print:text-black font-semibold bg-[#FAFAFA] dark:bg-neutral-800 print:bg-[#FAFAFA]">
                      <th className="py-2.5 px-3 whitespace-nowrap">เลขคำขอ / มีผล</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">ประเภท</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">พนักงาน · รหัส</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">รหัสขาย / อีเมลบริษัท</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">สาขา / Cost Center</th>
                      <th className="py-2.5 px-3">Account ที่ขอ / ปิดงาน</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">ผู้ส่ง / SA</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 print:divide-neutral-300 text-black dark:text-neutral-200 print:text-black">
                    {reportRows.map((row) => {
                      const progress = getChecklistProgress(row);
                      const typeMeta = REQUEST_TYPE_META[row.requestType];
                      const statusMeta = REQUEST_STATUS_META[row.status];
                      const doneLabels = row.completedAccounts
                        .map((k) => ACCOUNT_CHECKLIST_META[k]?.label || k)
                        .join(', ');
                      return (
                        <tr key={row.id} className="print-break-inside-avoid">
                          <td className="py-2 px-3 align-top tabular-nums whitespace-nowrap">
                            <span className="font-mono font-semibold block">{row.requestNo}</span>
                            <span className="text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              {formatThaiDate(row.effectiveDate)}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top whitespace-nowrap">
                            <span className="font-medium block">{typeMeta.shortLabel}</span>
                            <span className="text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              {row.position}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top whitespace-nowrap">
                            <span className="font-medium block">{row.staffNameTh}</span>
                            <span className="font-mono text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              EMP: {row.employeeCode}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top font-mono whitespace-nowrap">
                            <span className="font-semibold block">{row.salesCode || '-'}</span>
                            <span className="text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              {row.corporateEmail || '-'}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top whitespace-nowrap">
                            {row.requestType === 'transfer' && row.fromBranchName ? (
                              <span>
                                {formatCleanBranchName(row.fromBranchName)} →{' '}
                                <strong>{formatCleanBranchName(row.targetBranchName)}</strong>
                              </span>
                            ) : (
                              <span>
                                {row.targetCostCenter ? `${row.targetCostCenter} - ` : ''}
                                {formatCleanBranchName(row.targetBranchName)}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 align-top">
                            <span className="font-semibold tabular-nums block">
                              {progress.done}/{progress.total} ({progress.percent}%)
                            </span>
                            {doneLabels && (
                              <span className="text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969] block">
                                {doneLabels}
                              </span>
                            )}
                            {row.accountRefNote && (
                              <span className="text-[10px] font-mono block">
                                Ref: {row.accountRefNote}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 align-top whitespace-nowrap">
                            <span className="block">HR: {row.submittedByName}</span>
                            <span className="block text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              SA: {row.saActionByName || row.saAssignedName || '-'}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top font-semibold whitespace-nowrap">
                            {statusMeta.shortLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Sign-off Footer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 mt-8 pt-5 border-t border-neutral-200 dark:border-neutral-800 print:border-neutral-300 print-break-inside-avoid">
              {[
                {
                  title: 'ผู้ส่งเรื่อง / ฝ่ายบุคคล (HR)',
                  name: derivedSignatures.hrName,
                  sig: derivedSignatures.hrSig,
                },
                {
                  title: 'ผู้สร้างรหัสและเปิดสิทธิ์ (Parts MKT SA)',
                  name: derivedSignatures.saName,
                  sig: derivedSignatures.saSig,
                },
              ].map((box) => (
                <div
                  key={box.title}
                  className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 print:border-neutral-300 bg-[#FAFAFA]/60 dark:bg-neutral-950/50 print:bg-white text-center space-y-2"
                >
                  <p className="text-xs font-semibold text-black dark:text-white print:text-black">
                    {box.title}
                  </p>
                  <div className="h-14 flex items-center justify-center">
                    {box.sig ? (
                      <img
                        src={box.sig}
                        alt={box.title}
                        className="max-h-13 w-auto object-contain bg-white rounded px-2 py-0.5"
                      />
                    ) : null}
                  </div>
                  <div className="border-b border-neutral-400 mx-6" />
                  <p className="text-[11px] text-black dark:text-neutral-200 print:text-black">
                    ({box.name || '................................................'})
                  </p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
