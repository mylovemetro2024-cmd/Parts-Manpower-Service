import { useMemo, useState } from 'react';
import { Clock, Download, FileSpreadsheet, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_COLLECTION_LABELS,
  ActivityActionType,
  ActivityTargetCollection,
  ROLE_META,
} from '../types/expense';
import {
  buildBranchOptions,
  FilterOption,
  THAI_MONTH_OPTIONS,
} from '../utils/filters';
import {
  exportActivityLogsToCSV,
  exportLoginLogsToCSV,
  formatRegionLabel,
  formatThaiDateTime,
  formatTHB,
} from '../utils/format';
import { SearchableMultiSelect } from './SearchableMultiSelect';

const ACTION_OPTIONS: FilterOption[] = (
  Object.keys(ACTIVITY_ACTION_LABELS) as ActivityActionType[]
).map((key) => ({
  value: key,
  label: ACTIVITY_ACTION_LABELS[key],
}));

const COLLECTION_OPTIONS: FilterOption[] = (
  Object.keys(ACTIVITY_COLLECTION_LABELS) as ActivityTargetCollection[]
).map((key) => ({
  value: key,
  label: ACTIVITY_COLLECTION_LABELS[key],
}));

export function SystemLogsPanel() {
  const { activityLogs, loginLogs, branches } = useFirebase();

  const [subTab, setSubTab] = useState<'activity' | 'login'>('activity');
  const [searchText, setSearchText] = useState('');
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [selectedActions, setSelectedActions] = useState<ActivityActionType[]>([]);
  const [selectedCollections, setSelectedCollections] = useState<ActivityTargetCollection[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [selectedActors, setSelectedActors] = useState<string[]>([]);

  const yearOptions = useMemo<FilterOption[]>(() => {
    const years = new Set<string>();
    const currentYear = String(new Date().getFullYear());
    years.add(currentYear);
    activityLogs.forEach((l) => {
      const d = l.createdAt?.toDate();
      if (d) years.add(String(d.getFullYear()));
    });
    loginLogs.forEach((l) => {
      const d = l.loginAt?.toDate();
      if (d) years.add(String(d.getFullYear()));
    });
    return Array.from(years)
      .sort((a, b) => b.localeCompare(a))
      .map((y) => ({
        value: y,
        label: `พ.ศ. ${Number(y) + 543} (${y})`,
      }));
  }, [activityLogs, loginLogs]);

  const regionOptions = useMemo<FilterOption[]>(() => {
    const set = new Set<string>();
    branches.forEach((b) => {
      if (b.region?.trim()) set.add(b.region.trim());
    });
    activityLogs.forEach((l) => {
      if (l.region?.trim()) set.add(l.region.trim());
    });
    return Array.from(set)
      .sort()
      .map((r) => ({ value: r, label: formatRegionLabel(r) }));
  }, [branches, activityLogs]);

  const branchOptions = useMemo(
    () => buildBranchOptions(branches, selectedRegions, selectedBranches),
    [branches, selectedRegions, selectedBranches]
  );

  const actorOptions = useMemo<FilterOption[]>(() => {
    const map = new Map<string, string>();
    activityLogs.forEach((l) => {
      if (!map.has(l.actorUid)) {
        map.set(
          l.actorUid,
          l.actorEmail ? `${l.actorName} (${l.actorEmail})` : l.actorName
        );
      }
    });
    loginLogs.forEach((l) => {
      if (!map.has(l.uid)) {
        map.set(l.uid, l.email ? `${l.displayName} (${l.email})` : l.displayName);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'th'));
  }, [activityLogs, loginLogs]);

  const activeFilterCount =
    (searchText.trim() ? 1 : 0) +
    (selectedYears.length > 0 ? 1 : 0) +
    (selectedMonths.length > 0 ? 1 : 0) +
    (selectedActions.length > 0 ? 1 : 0) +
    (selectedCollections.length > 0 ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0) +
    (selectedActors.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setSearchText('');
    setSelectedYears([]);
    setSelectedMonths([]);
    setSelectedActions([]);
    setSelectedCollections([]);
    setSelectedRegions([]);
    setSelectedBranches([]);
    setSelectedActors([]);
  };

  const filteredActivityLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return activityLogs.filter((log) => {
      const dt = log.createdAt?.toDate();
      if (selectedYears.length > 0) {
        if (!dt || !selectedYears.includes(String(dt.getFullYear()))) return false;
      }
      if (selectedMonths.length > 0) {
        const m = dt ? String(dt.getMonth() + 1).padStart(2, '0') : '';
        if (!m || !selectedMonths.includes(m)) return false;
      }
      if (selectedActions.length > 0 && !selectedActions.includes(log.actionType)) {
        return false;
      }
      if (
        selectedCollections.length > 0 &&
        !selectedCollections.includes(log.targetCollection)
      ) {
        return false;
      }
      if (selectedRegions.length > 0 && !selectedRegions.includes(log.region || '')) {
        return false;
      }
      if (selectedBranches.length > 0 && !selectedBranches.includes(log.branchId)) {
        return false;
      }
      if (selectedActors.length > 0 && !selectedActors.includes(log.actorUid)) {
        return false;
      }
      if (q) {
        const hay = [
          log.targetRef,
          log.targetId,
          log.actorName,
          log.actorEmail,
          log.branchName,
          log.region,
          log.details,
          ACTIVITY_ACTION_LABELS[log.actionType] || '',
          ACTIVITY_COLLECTION_LABELS[log.targetCollection] || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activityLogs,
    searchText,
    selectedYears,
    selectedMonths,
    selectedActions,
    selectedCollections,
    selectedRegions,
    selectedBranches,
    selectedActors,
  ]);

  const filteredLoginLogs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return loginLogs.filter((log) => {
      const dt = log.loginAt?.toDate();
      if (selectedYears.length > 0) {
        if (!dt || !selectedYears.includes(String(dt.getFullYear()))) return false;
      }
      if (selectedMonths.length > 0) {
        const m = dt ? String(dt.getMonth() + 1).padStart(2, '0') : '';
        if (!m || !selectedMonths.includes(m)) return false;
      }
      if (selectedBranches.length > 0 && !selectedBranches.includes(log.branchId)) {
        return false;
      }
      if (selectedActors.length > 0 && !selectedActors.includes(log.uid)) {
        return false;
      }
      if (q) {
        const branchObj = branches.find((b) => b.id === log.branchId);
        const hay = [
          log.displayName,
          log.email,
          ROLE_META[log.role]?.label || log.role,
          branchObj?.name || '',
          branchObj?.code || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [loginLogs, branches, searchText, selectedYears, selectedMonths, selectedBranches, selectedActors]);

  const metrics = useMemo(() => {
    let authCount = 0;
    let expenseCount = 0;
    let adminMasterCount = 0;
    filteredActivityLogs.forEach((l) => {
      if (l.actionType === 'user_registered' || l.actionType === 'user_login') {
        authCount += 1;
      } else if (l.targetCollection === 'expenses') {
        expenseCount += 1;
      } else {
        adminMasterCount += 1;
      }
    });
    return {
      total: filteredActivityLogs.length,
      authCount,
      expenseCount,
      adminMasterCount,
    };
  }, [filteredActivityLogs]);

  return (
    <div className="space-y-5">
      {/* Header + Export CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-black dark:text-white">
            Log การเก็บข้อมูลและกิจกรรมระบบ (สำหรับส่วนกลาง)
          </h2>
          <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
            บันทึกทุกเหตุการณ์ตั้งแต่การลงทะเบียน เข้าสู่ระบบ ยื่นเบิก อนุมัติ จ่ายเงิน และการตั้งค่า พร้อมส่งออกเป็นไฟล์ Excel (.csv)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredLoginLogs.length === 0}
            onClick={() =>
              exportLoginLogsToCSV(filteredLoginLogs, branches, 'METRO-CAT-Login-Logs')
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] border border-black dark:border-neutral-600 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-black dark:text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Clock className="w-4 h-4" />
            <span>Export Log เข้าสู่ระบบ ({filteredLoginLogs.length})</span>
          </button>

          <button
            type="button"
            disabled={filteredActivityLogs.length === 0}
            onClick={() =>
              exportActivityLogsToCSV(filteredActivityLogs, 'METRO-CAT-System-Logs')
            }
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export Log ข้อมูลระบบเป็น Excel ({filteredActivityLogs.length})</span>
          </button>
        </div>
      </div>

      {/* Top Single-Line Filters */}
      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="relative col-span-2 sm:col-span-3 md:col-span-2 lg:flex-[1.35] min-w-0">
            <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ค้นหาเอกสาร, อีเมล, ชื่อ..."
              className="w-full pl-8 pr-2.5 py-1.5 min-h-[36px] text-base sm:text-xs bg-white dark:bg-neutral-900 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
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

          <div className="min-w-0 lg:flex-[1.05]">
            <SearchableMultiSelect
              compact
              label="กิจกรรม"
              placeholder="ทุกกิจกรรม"
              searchPlaceholder="ค้นหากิจกรรม..."
              options={ACTION_OPTIONS}
              selected={selectedActions}
              onChange={(next) => setSelectedActions(next as ActivityActionType[])}
            />
          </div>

          <div className="min-w-0 lg:flex-[1.05]">
            <SearchableMultiSelect
              compact
              label="หมวดข้อมูล"
              placeholder="ทุกหมวด"
              searchPlaceholder="ค้นหาหมวดข้อมูล..."
              options={COLLECTION_OPTIONS}
              selected={selectedCollections}
              onChange={(next) => setSelectedCollections(next as ActivityTargetCollection[])}
            />
          </div>

          <div className="min-w-0 lg:flex-[0.85]">
            <SearchableMultiSelect
              compact
              align="right"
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
              align="right"
              label="สาขา"
              placeholder="ทุกสาขา"
              searchPlaceholder="ค้นหารหัสหรือชื่อสาขา..."
              options={branchOptions}
              selected={selectedBranches}
              onChange={setSelectedBranches}
            />
          </div>

          <div className="min-w-0 lg:flex-[1.1]">
            <SearchableMultiSelect
              compact
              align="right"
              label="ผู้ทำ"
              placeholder="ทุกคน"
              searchPlaceholder="ค้นหาชื่อหรืออีเมล..."
              options={actorOptions}
              selected={selectedActors}
              onChange={setSelectedActors}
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

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs text-[#696969] dark:text-neutral-400">บันทึกกิจกรรมที่กรองได้</p>
          <p className="text-xl font-bold text-black dark:text-white tabular-nums mt-1">
            {metrics.total.toLocaleString('th-TH')} รายการ
          </p>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs text-[#696969] dark:text-neutral-400">ลงทะเบียน / เข้าสู่ระบบ</p>
          <p className="text-xl font-bold text-black dark:text-white tabular-nums mt-1">
            {metrics.authCount.toLocaleString('th-TH')} ครั้ง
          </p>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs text-[#696969] dark:text-neutral-400">ธุรกรรมเบิกจ่าย / อนุมัติ</p>
          <p className="text-xl font-bold text-black dark:text-white tabular-nums mt-1">
            {metrics.expenseCount.toLocaleString('th-TH')} รายการ
          </p>
        </div>
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs text-[#696969] dark:text-neutral-400">จัดการสาขา / พนักงาน / สิทธิ์</p>
          <p className="text-xl font-bold text-black dark:text-white tabular-nums mt-1">
            {metrics.adminMasterCount.toLocaleString('th-TH')} รายการ
          </p>
        </div>
      </div>

      {/* Sub-view Tabs */}
      <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('activity')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'activity'
              ? 'border-black dark:border-[#FFCC00] text-black dark:text-white'
              : 'border-transparent text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Log ข้อมูลและกิจกรรมระบบ ({filteredActivityLogs.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('login')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'login'
              ? 'border-black dark:border-[#FFCC00] text-black dark:text-white'
              : 'border-transparent text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Log การเข้าสู่ระบบทั้งหมด ({filteredLoginLogs.length})</span>
        </button>
      </div>

      {subTab === 'activity' ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          {filteredActivityLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#696969] dark:text-neutral-400">
              ยังไม่มีบันทึกกิจกรรมระบบตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-[#FAFAFA] dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 text-[#696969] dark:text-neutral-400 font-semibold">
                    <tr>
                      <th className="py-3 px-4 whitespace-nowrap">วัน-เวลา</th>
                      <th className="py-3 px-4 whitespace-nowrap">กิจกรรม / หมวด</th>
                      <th className="py-3 px-4 whitespace-nowrap">อ้างอิง</th>
                      <th className="py-3 px-4 whitespace-nowrap">ผู้ดำเนินการ</th>
                      <th className="py-3 px-4 whitespace-nowrap">ภาค / สาขา</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">จำนวนเงิน</th>
                      <th className="py-3 px-4">รายละเอียด</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {filteredActivityLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                        <td className="py-3 px-4 tabular-nums text-black dark:text-neutral-200 whitespace-nowrap">
                          {formatThaiDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-semibold text-black dark:text-white">
                            {ACTIVITY_ACTION_LABELS[log.actionType] || log.actionType}
                          </p>
                          <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                            {ACTIVITY_COLLECTION_LABELS[log.targetCollection] || log.targetCollection}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-mono text-black dark:text-[#FFCC00] whitespace-nowrap">
                          {log.targetRef || log.targetId}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-medium text-black dark:text-white">{log.actorName}</p>
                          <p className="text-[11px] font-mono text-[#696969] dark:text-neutral-400">
                            {log.actorEmail || '-'} · {ROLE_META[log.actorRole]?.label || log.actorRole}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="text-black dark:text-neutral-200">
                            {log.branchName || (log.branchId === 'ALL' ? 'ทุกสาขา' : log.branchId || '-')}
                          </p>
                          {log.region && (
                            <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                              {log.region}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums text-black dark:text-white whitespace-nowrap">
                          {log.amount > 0 ? formatTHB(log.amount) : '-'}
                        </td>
                        <td className="py-3 px-4 text-[#696969] dark:text-neutral-300 max-w-sm">
                          {log.details || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredActivityLogs.map((log) => (
                  <div key={log.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-black dark:text-white">
                          {ACTIVITY_ACTION_LABELS[log.actionType] || log.actionType}
                        </p>
                        <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                          {formatThaiDateTime(log.createdAt)}
                        </p>
                      </div>
                      {log.amount > 0 && (
                        <span className="text-xs font-bold text-black dark:text-[#FFCC00] tabular-nums">
                          {formatTHB(log.amount)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-black dark:text-neutral-200">{log.details || '-'}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#696969] dark:text-neutral-400">
                      <span>
                        {log.actorName} ({log.actorEmail || '-'})
                      </span>
                      <span className="font-mono">{log.targetRef || log.targetId}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          {filteredLoginLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#696969] dark:text-neutral-400">
              ยังไม่มีบันทึกการเข้าสู่ระบบตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-[#FAFAFA] dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 text-[#696969] dark:text-neutral-400 font-semibold">
                    <tr>
                      <th className="py-3 px-4 whitespace-nowrap">วัน-เวลาที่เข้าสู่ระบบ</th>
                      <th className="py-3 px-4 whitespace-nowrap">ชื่อผู้ใช้งาน</th>
                      <th className="py-3 px-4 whitespace-nowrap">อีเมลบริษัท / บัญชี</th>
                      <th className="py-3 px-4 whitespace-nowrap">บทบาทสิทธิ์</th>
                      <th className="py-3 px-4 whitespace-nowrap">สาขา</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {filteredLoginLogs.map((log) => {
                      const branchObj = branches.find((b) => b.id === log.branchId);
                      return (
                        <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                          <td className="py-3 px-4 tabular-nums text-black dark:text-neutral-200 whitespace-nowrap">
                            {formatThaiDateTime(log.loginAt)}
                          </td>
                          <td className="py-3 px-4 font-medium text-black dark:text-white whitespace-nowrap">
                            {log.displayName}
                          </td>
                          <td className="py-3 px-4 font-mono text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                            {log.email}
                          </td>
                          <td className="py-3 px-4 text-black dark:text-neutral-200 whitespace-nowrap">
                            {ROLE_META[log.role]?.label || log.role}
                          </td>
                          <td className="py-3 px-4 text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                            {log.branchId === 'ALL'
                              ? 'ทุกสาขา (ส่วนกลาง)'
                              : branchObj
                              ? `${branchObj.code} · ${branchObj.name}`
                              : 'ยังไม่ระบุสาขา'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredLoginLogs.map((log) => {
                  const branchObj = branches.find((b) => b.id === log.branchId);
                  return (
                    <div key={log.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-black dark:text-white">
                          {log.displayName}
                        </p>
                        <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                          {ROLE_META[log.role]?.label || log.role}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#696969] dark:text-neutral-400">
                        {log.email}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                        <span>{formatThaiDateTime(log.loginAt)}</span>
                        <span>
                          {log.branchId === 'ALL'
                            ? 'ทุกสาขา'
                            : branchObj
                            ? branchObj.code
                            : 'ยังไม่ระบุสาขา'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
