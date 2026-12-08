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
  FIELD_ACTIVITY_LABELS,
  isInactiveExpenseStatus,
  MAIN_CATEGORY_LABELS,
  MainCategory,
  ROLE_META,
  VEHICLE_TYPE_LABELS,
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
  exportExpensesToCSV,
  formatRegionLabel,
  formatThaiDate,
  formatTHB,
  resolveExpenseRegion,
} from '../utils/format';
import { DateRangeFilter } from './DateRangeFilter';
import { SearchableMultiSelect } from './SearchableMultiSelect';
import { SystemLogsPanel } from './SystemLogsPanel';

type SignerBoxKey = 'preparer' | 'supervisor' | 'hq';

export function ReportsPrintView() {
  const { expenses, branches, staffDirectory, allUsers, userProfile } = useFirebase();
  const canViewSystemLogs =
    userProfile?.role === 'admin' || userProfile?.role === 'hq_finance';
  const [reportTab, setReportTab] = useState<'summary' | 'logs'>('summary');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [selectedPositions, setSelectedPositions] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<MainCategory[]>([]);
  const [logoError, setLogoError] = useState(false);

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
    return expenses
      .filter((item) => {
        if (item.status !== 'disbursed') {
          return false;
        }
        if (!matchesDateRange(item.expenseDate, dateFrom, dateTo)) {
          return false;
        }
        if (
          selectedYears.length > 0 &&
          (!item.expenseDate || !selectedYears.includes(item.expenseDate.slice(0, 4)))
        ) {
          return false;
        }
        if (
          selectedMonths.length > 0 &&
          (!item.expenseDate ||
            item.expenseDate.length < 7 ||
            !selectedMonths.includes(item.expenseDate.slice(5, 7)))
        ) {
          return false;
        }
        if (
          selectedRegions.length > 0 &&
          !selectedRegions.includes(resolveExpenseRegion(item, branches))
        ) {
          return false;
        }
        if (selectedBranches.length > 0 && !selectedBranches.includes(item.branchId)) {
          return false;
        }
        if (!employeeIndex.matchesExpense(item, selectedEmployees)) {
          return false;
        }
        if (!positionIndex.matchesExpense(item, selectedPositions)) {
          return false;
        }
        if (selectedCategories.length > 0 && !selectedCategories.includes(item.mainCategory)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = (a.expenseDate || '').localeCompare(b.expenseDate || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.expenseNo || '').localeCompare(b.expenseNo || '');
      });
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

  const summary = useMemo(() => {
    const validRows = reportRows.filter((r) => !isInactiveExpenseStatus(r.status));
    const fieldOps = validRows
      .filter((r) => r.mainCategory === 'field_ops')
      .reduce((s, r) => s + r.amount, 0);
    const branchInternal = validRows
      .filter((r) => r.mainCategory === 'branch_internal')
      .reduce((s, r) => s + r.amount, 0);
    const grandTotal = fieldOps + branchInternal;
    return {
      fieldOps,
      branchInternal,
      grandTotal,
      validCount: validRows.length,
      totalRows: reportRows.length,
    };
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

  const formatBranchWithCostCenter = (branchId?: string, fallbackName?: string, fallbackCC?: string) => {
    const b = branches.find((item) => item.id === branchId);
    if (b) {
      const cc = b.costCenter || b.code;
      return cc ? `${b.name} (${cc})` : b.name;
    }
    if (fallbackName) {
      return fallbackCC ? `${fallbackName} (${fallbackCC})` : fallbackName;
    }
    return '-';
  };

  // Requirement 4.3: Document Header Metadata (ชื่อ, ตำแหน่ง, รหัสพนักงาน, สาขา (Cost Center))
  const headerMeta = useMemo(() => {
    const findPersonByFilter = () => {
      if (selectedEmployees.length === 1) {
        const key = selectedEmployees[0];
        const fromRow = reportRows.find(
          (r) =>
            r.requesterEmployeeCode === key ||
            r.requesterSalesCode === key ||
            r.submittedByUid === key ||
            (r.requesterName || r.submittedByName) === key
        );
        const fromStaff = staffDirectory.find(
          (s) =>
            s.employeeCode === key ||
            s.salesCode === key ||
            s.nameTh === key ||
            s.nameEn === key
        );
        const fromUser = allUsers.find(
          (u) => u.uid === key || u.employeeCode === key || u.salesCode === key || u.displayName === key
        );
        const branchText =
          selectedBranches.length === 1
            ? formatBranchWithCostCenter(selectedBranches[0])
            : fromRow
            ? formatBranchWithCostCenter(fromRow.branchId, fromRow.branchName, fromRow.costCenter)
            : fromStaff?.branchId
            ? formatBranchWithCostCenter(fromStaff.branchId, fromStaff.branchName, fromStaff.costCenter)
            : fromUser?.branchId
            ? formatBranchWithCostCenter(fromUser.branchId, undefined, fromUser.costCenter)
            : printRegionLabel;

        return {
          name:
            fromRow?.requesterName ||
            fromStaff?.nameTh ||
            fromStaff?.nameEn ||
            fromUser?.displayName ||
            fromRow?.submittedByName ||
            key,
          position:
            fromRow?.requesterPosition ||
            fromStaff?.position ||
            fromUser?.position ||
            (fromUser ? ROLE_META[fromUser.role].label : '-'),
          employeeCode:
            fromRow?.requesterEmployeeCode ||
            fromStaff?.employeeCode ||
            fromUser?.employeeCode ||
            '-',
          branchCostCenter: branchText,
        };
      }

      if (reportRows.length > 0) {
        const uniqueRequesters = new Set(
          reportRows.map((r) =>
            `${r.requesterEmployeeCode || ''}|${r.requesterName || r.submittedByName}`
          )
        );
        if (uniqueRequesters.size === 1) {
          const r = reportRows[0];
          const fromStaff = staffDirectory.find(
            (s) =>
              (r.requesterEmployeeCode && s.employeeCode === r.requesterEmployeeCode) ||
              s.nameTh === r.requesterName ||
              s.nameEn === r.requesterName
          );
          const fromUser = allUsers.find((u) => u.uid === r.submittedByUid);
          const uniqueBranches = new Set(reportRows.map((x) => x.branchId));
          return {
            name: r.requesterName || r.submittedByName,
            position:
              r.requesterPosition ||
              fromStaff?.position ||
              fromUser?.position ||
              '-',
            employeeCode: r.requesterEmployeeCode || fromStaff?.employeeCode || fromUser?.employeeCode || '-',
            branchCostCenter:
              uniqueBranches.size === 1
                ? formatBranchWithCostCenter(r.branchId, r.branchName, r.costCenter)
                : `หลายสาขา (${uniqueBranches.size} สาขา)`,
          };
        }
      }

      const branchDisplay =
        selectedBranches.length === 1
          ? formatBranchWithCostCenter(selectedBranches[0])
          : selectedBranches.length > 1
          ? selectedBranches.map((id) => formatBranchWithCostCenter(id)).join(', ')
          : userProfile?.branchId
          ? `${formatBranchWithCostCenter(userProfile.branchId)} (ดูภาพรวม: ${printRegionLabel})`
          : `ทุกสาขา (${printRegionLabel})`;

      return {
        name: userProfile?.displayName || '-',
        position:
          userProfile?.position ||
          (userProfile ? ROLE_META[userProfile.role].label : '-'),
        employeeCode: userProfile?.employeeCode || '-',
        branchCostCenter: branchDisplay,
      };
    };

    return findPersonByFilter();
  }, [
    selectedEmployees,
    selectedBranches,
    reportRows,
    staffDirectory,
    allUsers,
    branches,
    userProfile,
    printRegionLabel,
  ]);

  // Derived suggestions, signer names, approval dates & signatures stamped directly from approved claims
  const derivedApprovalMeta = useMemo(() => {
    const formatTsDate = (ts: { toDate?: () => Date } | null | undefined): string => {
      if (!ts || typeof ts.toDate !== 'function') return '';
      const d = ts.toDate();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      return formatThaiDate(`${yyyy}-${mm}-${dd}`);
    };

    const formatStampedNotes = (
      entries: Array<{ no: string; note: string }>
    ): string => {
      const cleaned = entries
        .map((e) => ({ no: e.no, note: e.note.trim() }))
        .filter((e) => e.note.length > 0);
      if (cleaned.length === 0) return '';
      const uniqueTexts = Array.from(new Set(cleaned.map((e) => e.note)));
      if (uniqueTexts.length === 1) return uniqueTexts[0];
      return cleaned.map((e) => `${e.no}: ${e.note}`).join('\n');
    };

    const supNoteText = formatStampedNotes(
      reportRows.map((r) => ({ no: r.expenseNo, note: r.supervisorNote || '' }))
    );
    const hqNoteText = formatStampedNotes(
      reportRows.map((r) => ({ no: r.expenseNo, note: r.hqNote || '' }))
    );

    const supApprovedRows = reportRows.filter(
      (r) => Boolean(r.supervisorActionByName?.trim() || r.supervisorSignatureDataUrl?.trim())
    );
    const hqApprovedRows = reportRows.filter(
      (r) => Boolean(r.hqActionByName?.trim() || r.hqSignatureDataUrl?.trim())
    );

    const latestSup = supApprovedRows[supApprovedRows.length - 1];
    const latestHq = hqApprovedRows[hqApprovedRows.length - 1];

    const supSigRow = [...supApprovedRows]
      .reverse()
      .find((r) => Boolean(r.supervisorSignatureDataUrl?.trim()));
    const hqSigRow = [...hqApprovedRows]
      .reverse()
      .find((r) => Boolean(r.hqSignatureDataUrl?.trim()));

    // Match single requester's saved profile signature if all rows belong to one requester
    let preparerSig = '';
    let preparerDate = '';
    if (reportRows.length > 0) {
      const uniqueSubmitters = Array.from(
        new Set(reportRows.map((r) => r.submittedByUid).filter(Boolean))
      );
      if (uniqueSubmitters.length === 1) {
        const uid = uniqueSubmitters[0];
        const matchedUser =
          uid === userProfile?.uid
            ? userProfile
            : allUsers.find((u) => u.uid === uid);
        preparerSig = matchedUser?.signatureDataUrl || '';
      } else if (headerMeta.employeeCode && headerMeta.employeeCode !== '-') {
        const matchedUser = allUsers.find(
          (u) => u.employeeCode && u.employeeCode === headerMeta.employeeCode
        );
        preparerSig = matchedUser?.signatureDataUrl || '';
      }
      const latestRow = reportRows[reportRows.length - 1];
      preparerDate =
        formatTsDate(latestRow?.createdAt) ||
        (latestRow?.expenseDate ? formatThaiDate(latestRow.expenseDate) : '');
    }

    return {
      preparerSig,
      preparerDate,
      supervisorNote: supNoteText,
      hqNote: hqNoteText,
      supervisorName: latestSup?.supervisorActionByName?.trim() || '',
      hqName: latestHq?.hqActionByName?.trim() || '',
      supervisorSig: supSigRow?.supervisorSignatureDataUrl?.trim() || '',
      hqSig: hqSigRow?.hqSignatureDataUrl?.trim() || '',
      supervisorDate: latestSup ? formatTsDate(latestSup.updatedAt) : '',
      hqDate: latestHq ? formatTsDate(latestHq.updatedAt) : '',
    };
  }, [reportRows, allUsers, userProfile, headerMeta.employeeCode]);

  const getBoxStamp = (key: SignerBoxKey) => {
    if (key === 'preparer') {
      return {
        signatureDataUrl: derivedApprovalMeta.preparerSig,
        signerName: headerMeta.name,
        signedDate: derivedApprovalMeta.preparerDate,
      };
    }
    if (key === 'supervisor') {
      return {
        signatureDataUrl: derivedApprovalMeta.supervisorSig,
        signerName: derivedApprovalMeta.supervisorName,
        signedDate: derivedApprovalMeta.supervisorDate,
      };
    }
    return {
      signatureDataUrl: derivedApprovalMeta.hqSig,
      signerName: derivedApprovalMeta.hqName,
      signedDate: derivedApprovalMeta.hqDate,
    };
  };

  const signatureBoxes: Array<{
    key: SignerBoxKey;
    title: string;
    hasSuggestion?: boolean;
    suggestionValue?: string;
  }> = [
    {
      key: 'preparer',
      title: 'ผู้ขอเบิก / ผู้สรุปรายการ',
    },
    {
      key: 'supervisor',
      title: 'ผู้ตรวจสอบ 1 · RM (Region Manager)',
      hasSuggestion: true,
      suggestionValue: derivedApprovalMeta.supervisorNote,
    },
    {
      key: 'hq',
      title: 'ผู้ตรวจสอบ 2 / ผู้อนุมัติ · SA Admin',
      hasSuggestion: true,
      suggestionValue: derivedApprovalMeta.hqNote,
    },
  ];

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
            <span>ใบสรุปเบิกจ่าย &amp; CSV</span>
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
            <span>Log การเก็บข้อมูลระบบ (Export Excel)</span>
          </button>
        </div>
      )}

      {canViewSystemLogs && reportTab === 'logs' ? (
        <SystemLogsPanel />
      ) : (
        <>
          {/* Controls (Hidden during Print) */}
          <div className="no-print space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-black dark:text-white">
                  รายงานและใบสรุปเบิกจ่ายส่วนกลาง
                </h1>
                <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
                  แสดงเฉพาะรายการที่ <strong className="text-black dark:text-white">ส่วนกลางอนุมัติเบิกจ่ายแล้วเท่านั้น</strong> ·
                  สแตมป์ข้อเสนอแนะและลายเซ็นจากการอนุมัติอัตโนมัติ
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={reportRows.length === 0}
                  onClick={() => exportExpensesToCSV(reportRows, 'METRO-CAT-Expenses', branches)}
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

            {/* Top Single-Line Filter Bar */}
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
                    placeholder="ทุกหมวดหมู่"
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

            {/* Quick Monthly & Filter Presets */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#696969] dark:text-neutral-400 inline-flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>ชุดตัวกรองด่วน (สรุปเบิกทั้งเดือน):</span>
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
            </div>
          </div>

          {/* Printable Voucher Sheet (A4 Landscape Optimized) */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 sm:p-7 print:bg-white print:text-black print:border-none print:p-0">
            {/* Sheet Top Title & Brand */}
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
                    ใบสรุปรายการขอเบิกค่าใช้จ่ายสาขา
                  </h2>
                  <p className="text-xs text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                    ประจำงวด: {printPeriodLabel} · ภาค: {printRegionLabel}
                  </p>
                </div>
              </div>

              <div className="text-left sm:text-right print:text-right text-xs text-[#696969] dark:text-neutral-400 print:text-[#696969] tabular-nums">
                <p>สถานะเอกสาร: ส่วนกลางอนุมัติเบิกจ่ายแล้ว</p>
                <p>จำนวนรายการในเอกสาร: {reportRows.length} รายการ</p>
              </div>
            </div>

            {/* 4.3 Document Header Metadata (ชื่อ, ตำแหน่ง, รหัสพนักงาน, สาขา (Cost Center)) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-3 py-3.5 px-4 mt-4 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/50 print:bg-[#FAFAFA] border border-neutral-200 dark:border-neutral-700 print:border-neutral-300 text-xs">
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  ชื่อ
                </span>
                <span className="font-semibold text-black dark:text-white print:text-black mt-0.5 block">
                  {headerMeta.name}
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  ตำแหน่ง
                </span>
                <span className="font-semibold text-black dark:text-white print:text-black mt-0.5 block">
                  {headerMeta.position}
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  รหัสพนักงาน
                </span>
                <span className="font-mono font-semibold text-black dark:text-white print:text-black mt-0.5 block tabular-nums">
                  {headerMeta.employeeCode}
                </span>
              </div>
              <div>
                <span className="text-[#696969] dark:text-neutral-400 print:text-[#696969] block text-[11px]">
                  สาขา (Cost Center)
                </span>
                <span className="font-semibold text-black dark:text-white print:text-black mt-0.5 block">
                  {headerMeta.branchCostCenter}
                </span>
              </div>
            </div>

            {/* 4.3 Itemized Table with Exact Requested 6 Columns */}
            <div className="overflow-x-auto mt-4">
              {reportRows.length === 0 ? (
                <p className="text-center py-10 text-sm text-[#696969] dark:text-neutral-400">
                  ไม่พบรายการที่ส่วนกลางอนุมัติเบิกจ่ายแล้วตามเงื่อนไขที่เลือก
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs print:text-[11px]">
                  <thead>
                    <tr className="border-y border-black dark:border-neutral-700 print:border-black text-black dark:text-white print:text-black font-semibold bg-[#FAFAFA] dark:bg-neutral-800 print:bg-[#FAFAFA]">
                      <th className="py-2.5 px-3 whitespace-nowrap">ชื่อผู้ขอเบิก</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">วันที่</th>
                      <th className="py-2.5 px-3">ประเภทการเบิก</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">รหัส</th>
                      <th className="py-2.5 px-3">ชื่อลูกค้า</th>
                      <th className="py-2.5 px-3 whitespace-nowrap text-right">มูลค่า</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 print:divide-neutral-300 text-black dark:text-neutral-200 print:text-black">
                    {reportRows.map((row) => {
                      const requesterLabel = [
                        row.requesterEmployeeCode ? `[${row.requesterEmployeeCode}]` : '',
                        row.requesterName || row.submittedByName,
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <tr key={row.id} className="print-break-inside-avoid">
                          <td className="py-2 px-3 align-top">
                            <span className="font-medium block whitespace-nowrap">
                              {requesterLabel}
                            </span>
                            {row.requesterPosition && (
                              <span className="block text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                                {row.requesterPosition}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 align-top tabular-nums whitespace-nowrap">
                            <span className="block">{formatThaiDate(row.expenseDate)}</span>
                            <span className="block text-[10px] font-mono text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                              {row.expenseNo}
                            </span>
                          </td>
                          <td className="py-2 px-3 align-top">
                            <span className="font-medium block">{row.subCategory}</span>
                            {row.description && (
                              <span className="block text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                                {row.description}
                              </span>
                            )}
                            {(row.licensePlate || (row.roundTripKm && row.roundTripKm > 0)) && (
                              <span className="block text-[10px] text-[#696969] dark:text-neutral-400 print:text-[#696969] tabular-nums">
                                {row.vehicleType ? VEHICLE_TYPE_LABELS[row.vehicleType] : ''}
                                {row.licensePlate ? ` · ทะเบียน ${row.licensePlate}` : ''}
                                {row.roundTripKm && row.roundTripKm > 0
                                  ? ` · ${row.roundTripKm} กม.`
                                  : ''}
                              </span>
                            )}
                            {(row.supervisorNote || row.hqNote) && (
                              <span className="block text-[10px] text-black dark:text-neutral-300 print:text-black mt-0.5">
                                {row.supervisorNote ? `ความเห็น RM: ${row.supervisorNote}` : ''}
                                {row.supervisorNote && row.hqNote ? ' · ' : ''}
                                {row.hqNote ? `ความเห็น SA Admin: ${row.hqNote}` : ''}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 align-top font-mono tabular-nums whitespace-nowrap">
                            {row.customerCode || '-'}
                          </td>
                          <td className="py-2 px-3 align-top">
                            {row.customerName ||
                              (row.fieldActivityType
                                ? FIELD_ACTIVITY_LABELS[row.fieldActivityType]
                                : '-')}
                          </td>
                          <td className="py-2 px-3 align-top font-semibold tabular-nums text-right whitespace-nowrap">
                            {formatTHB(row.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* 4.4 Bottom Summary Lines (No Boxes) */}
            <div className="mt-4 pt-3 border-t-2 border-black dark:border-neutral-700 print:border-black print-break-inside-avoid">
              <div className="flex flex-col sm:flex-row print:flex-row sm:items-start justify-between gap-4 text-xs">
                <div className="text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                  <p className="font-semibold text-black dark:text-white print:text-black">
                    สรุปยอดค่าใช้จ่ายประจำงวด (Summary)
                  </p>
                  <p className="mt-0.5 tabular-nums">
                    จำนวนรายการที่นับรวมยอด: {summary.validCount} รายการ
                  </p>
                </div>

                <div className="w-full sm:w-80 print:w-80 space-y-1.5">
                  <div className="flex items-center justify-between gap-4 text-[#696969] dark:text-neutral-300 print:text-black">
                    <span>1. {MAIN_CATEGORY_LABELS.field_ops}</span>
                    <span className="font-medium text-black dark:text-white print:text-black tabular-nums">
                      {formatTHB(summary.fieldOps)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-[#696969] dark:text-neutral-300 print:text-black">
                    <span>2. {MAIN_CATEGORY_LABELS.branch_internal}</span>
                    <span className="font-medium text-black dark:text-white print:text-black tabular-nums">
                      {formatTHB(summary.branchInternal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-black dark:border-neutral-600 print:border-black text-sm font-bold text-black dark:text-[#FFCC00] print:text-black">
                    <span>ยอดขอเบิกสุทธิ</span>
                    <span className="tabular-nums underline decoration-double underline-offset-4">
                      {formatTHB(summary.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 4.5 Approver Signature Blocks (Auto-Stamped from Approval Workflow) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-5 mt-8 pt-5 border-t border-neutral-200 dark:border-neutral-800 print:border-neutral-300 print-break-inside-avoid">
              {signatureBoxes.map((box) => {
                const stamp = getBoxStamp(box.key);
                return (
                  <div
                    key={box.key}
                    className="p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 print:border-neutral-300 bg-[#FAFAFA]/60 dark:bg-neutral-950/50 print:bg-white flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-black dark:text-white print:text-black text-center">
                        {box.title}
                      </p>

                      {box.hasSuggestion && (
                        <div className="text-left">
                          <span className="block text-[10px] font-medium text-[#696969] dark:text-neutral-400 print:text-[#696969] mb-1">
                            ข้อเสนอแนะ (สแตมป์จากขั้นตอนอนุมัติ)
                          </span>
                          <p className="text-xs print:text-[10px] text-black dark:text-neutral-200 print:text-black min-h-[34px] print:min-h-[26px] bg-white dark:bg-neutral-900 print:bg-white border border-neutral-200 dark:border-neutral-700 print:border-neutral-200 rounded-md px-2.5 py-1.5 whitespace-pre-wrap">
                            {box.suggestionValue?.trim() ? box.suggestionValue : '-'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="text-center space-y-2 pt-1">
                      <div className="h-14 flex items-center justify-center">
                        {stamp.signatureDataUrl ? (
                          <img
                            src={stamp.signatureDataUrl}
                            alt={`ลายเซ็น${box.title}`}
                            className="max-h-13 w-auto object-contain bg-white rounded px-2 py-0.5"
                          />
                        ) : null}
                      </div>

                      <div className="border-b border-neutral-400 mx-3" />

                      <p className="text-[11px] text-black dark:text-neutral-200 print:text-black">
                        ({stamp.signerName || '................................................'})
                      </p>
                      <p className="text-[11px] text-[#696969] dark:text-neutral-400 print:text-[#696969]">
                        วันที่ {stamp.signedDate || '........ / ........ / ............'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

