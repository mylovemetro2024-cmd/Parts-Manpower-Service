import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Hash,
  Mail,
  Pencil,
  RotateCcw,
  Search,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { StaffMember } from '../types/expense';
import { StaffRequestType } from '../types/staffRequest';
import {
  buildRequestBranchOptions,
  buildRequestRegionOptions,
  formatCleanBranchName,
} from '../utils/filters';
import { formatRegionLabel } from '../utils/format';
import {
  buildUsedSalesCodeRegistry,
  getAvailableThreeDigitCodes,
  getSalesCodePoolStats,
  UsedSalesCodeRecord,
} from '../utils/salesCode';
import { SearchableMultiSelect } from './SearchableMultiSelect';

interface StaffDirectoryViewProps {
  onStartRequestForStaff: (
    type: StaffRequestType,
    staff?: StaffMember | null,
    prefillSalesCode?: string
  ) => void;
}

export function StaffDirectoryView({ onStartRequestForStaff }: StaffDirectoryViewProps) {
  const { staffDirectory, staffRequests, branches, effectiveActor } = useFirebase();
  const role = effectiveActor?.role || 'hr';
  const canCreateRequest = role === 'hr' || role === 'admin';

  const [searchTerm, setSearchTerm] = useState('');
  const [statusTab, setStatusTab] = useState<'ACTIVE' | 'RESIGNED' | 'ALL'>('ACTIVE');
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [slmnModalOpen, setSlmnModalOpen] = useState(false);
  const [slmnTab, setSlmnTab] = useState<'USED' | 'AVAILABLE'>('USED');
  const [slmnSearch, setSlmnSearch] = useState('');

  const regionOptions = useMemo(
    () => buildRequestRegionOptions(branches, staffRequests),
    [branches, staffRequests]
  );
  const branchOptions = useMemo(
    () =>
      buildRequestBranchOptions(branches, selectedRegions, selectedBranches, staffRequests),
    [branches, selectedRegions, selectedBranches, staffRequests]
  );

  const openRequestsByStaffKey = useMemo(() => {
    const map = new Map<string, number>();
    staffRequests.forEach((r) => {
      if (r.status === 'completed' || r.status === 'cancelled') return;
      const empKey = (r.employeeCode || '').trim().toUpperCase();
      if (empKey) map.set(`emp:${empKey}`, (map.get(`emp:${empKey}`) || 0) + 1);
      if (r.staffId) map.set(`id:${r.staffId}`, (map.get(`id:${r.staffId}`) || 0) + 1);
    });
    return map;
  }, [staffRequests]);

  const summary = useMemo(() => {
    const active = staffDirectory.filter((s) => s.isActive);
    const resigned = staffDirectory.filter((s) => !s.isActive);
    const missingSalesCode = active.filter((s) => !s.salesCode?.trim()).length;
    const missingEmail = active.filter((s) => !s.email?.trim()).length;
    return {
      total: staffDirectory.length,
      activeCount: active.length,
      resignedCount: resigned.length,
      missingSalesCode,
      missingEmail,
    };
  }, [staffDirectory]);

  const salesCodeRegistry = useMemo(
    () => buildUsedSalesCodeRegistry(staffDirectory, staffRequests),
    [staffDirectory, staffRequests]
  );

  const salesCodePoolStats = useMemo(
    () => getSalesCodePoolStats(salesCodeRegistry),
    [salesCodeRegistry]
  );

  const usedSalesCodeRows = useMemo(() => {
    const rows: Array<{ code: string; primary: UsedSalesCodeRecord; all: UsedSalesCodeRecord[] }> = [];
    salesCodeRegistry.forEach((records, code) => {
      const sorted = [...records].sort((a, b) => {
        const rank = { Active: 0, Reserved: 1, Resigned: 2, Historical: 3 };
        return rank[a.status] - rank[b.status];
      });
      rows.push({ code, primary: sorted[0], all: sorted });
    });
    return rows.sort((a, b) => a.code.localeCompare(b.code));
  }, [salesCodeRegistry]);

  const availableSalesCodes = useMemo(
    () => getAvailableThreeDigitCodes(salesCodeRegistry),
    [salesCodeRegistry]
  );

  const filteredUsedSalesCodes = useMemo(() => {
    const q = slmnSearch.trim().toLowerCase();
    if (!q) return usedSalesCodeRows;
    return usedSalesCodeRows.filter(({ code, all }) =>
      [
        code,
        ...all.flatMap((r) => [r.nameTh, r.nameEn, r.employeeCode, r.branchName, r.branchCode, r.position, r.status]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [usedSalesCodeRows, slmnSearch]);

  const filteredAvailableSalesCodes = useMemo(() => {
    const q = slmnSearch.trim();
    if (!q) return availableSalesCodes;
    return availableSalesCodes.filter((c) => c.includes(q));
  }, [availableSalesCodes, slmnSearch]);

  const filteredStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffDirectory
      .filter((s) => {
        if (statusTab === 'ACTIVE' && !s.isActive) return false;
        if (statusTab === 'RESIGNED' && s.isActive) return false;
        if (selectedRegions.length > 0 && !selectedRegions.includes((s.region || '').trim())) {
          return false;
        }
        if (selectedBranches.length > 0 && !selectedBranches.includes(s.branchId)) {
          return false;
        }
        if (q) {
          const hay = [
            s.employeeCode,
            s.salesCode,
            s.nameTh,
            s.nameEn,
            s.position,
            s.branchName,
            s.costCenter,
            s.region,
            s.email,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return (a.employeeCode || '').localeCompare(b.employeeCode || '');
      });
  }, [staffDirectory, statusTab, selectedRegions, selectedBranches, searchTerm]);

  const activeFilterCount =
    (searchTerm.trim() ? 1 : 0) +
    (selectedRegions.length > 0 ? 1 : 0) +
    (selectedBranches.length > 0 ? 1 : 0);

  const handleClearFilters = () => {
    setSearchTerm('');
    setSelectedRegions([]);
    setSelectedBranches([]);
    setStatusTab('ACTIVE');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-black dark:text-white">
            ทำเนียบพนักงานขายกลาง (Sales Staff Directory)
          </h1>
          <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
            ข้อมูลพนักงานขาย รหัสขาย (Sales Code) และสถานะปัจจุบันที่ซิงค์อัตโนมัติหลังปิดคำขอ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSlmnModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 border border-black dark:border-neutral-600 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-black dark:text-white text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap tabular-nums"
          >
            <Hash className="w-4 h-4 shrink-0" />
            <span>เช็ครหัสขาย 3 หลัก (ถัดไป: {salesCodePoolStats.nextSequentialCode})</span>
          </button>

          {canCreateRequest && (
            <button
              type="button"
              onClick={() => onStartRequestForStaff('new_hire', null)}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>แจ้งพนักงานใหม่</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            พนักงานขายปฏิบัติงานอยู่
          </p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {summary.activeCount} คน
          </p>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            ลาออก / ปิดรหัสแล้ว
          </p>
          <p className="text-2xl font-bold text-neutral-700 dark:text-neutral-300 tabular-nums mt-1">
            {summary.resignedCount} คน
          </p>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            ยังไม่มีรหัสขาย (Sales Code)
          </p>
          <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums mt-1">
            {summary.missingSalesCode} คน
          </p>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <p className="text-xs font-medium text-[#696969] dark:text-neutral-400">
            ยังไม่มีอีเมลบริษัท
          </p>
          <p className="text-2xl font-bold text-black dark:text-[#FFCC00] tabular-nums mt-1">
            {summary.missingEmail} คน
          </p>
        </div>
      </div>

      {/* Status Tabs & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 self-start">
          {(
            [
              { id: 'ACTIVE', label: `กำลังทำงาน (${summary.activeCount})` },
              { id: 'RESIGNED', label: `ลาออกแล้ว (${summary.resignedCount})` },
              { id: 'ALL', label: `ทั้งหมด (${summary.total})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                statusTab === tab.id
                  ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-semibold'
                  : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-2.5 sm:p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-nowrap lg:items-center gap-2 lg:gap-1.5">
          <div className="relative lg:flex-[1.5] min-w-0">
            <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาชื่อ-สกุล, รหัสพนักงาน, รหัสขาย, อีเมล, สาขา..."
              className="w-full pl-8 pr-2.5 py-1.5 min-h-[36px] text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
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

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={activeFilterCount === 0 && statusTab === 'ACTIVE'}
            className={`lg:w-auto lg:shrink-0 inline-flex items-center justify-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              activeFilterCount > 0 || statusTab !== 'ACTIVE'
                ? 'border-black dark:border-[#FFCC00] bg-black dark:bg-[#FFCC00] text-white dark:text-black hover:opacity-90 cursor-pointer'
                : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-400 dark:text-neutral-600 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>ล้าง</span>
          </button>
        </div>
      </div>

      {/* Directory List */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/60 flex items-center justify-between text-xs text-[#696969] dark:text-neutral-400">
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Users className="w-3.5 h-3.5" />
            แสดงรายชื่อ {filteredStaff.length} คน
          </span>
          {canCreateRequest && (
            <span>HR สามารถกดสร้างคำขอโอนย้าย / ลาออก / แก้ไขข้อมูลได้ทันทีจากรายชื่อด้านล่าง</span>
          )}
        </div>

        {filteredStaff.length === 0 ? (
          <div className="py-12 px-6 text-center text-sm text-[#696969] dark:text-neutral-400">
            ไม่พบรายชื่อพนักงานตามเงื่อนไขที่เลือก
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredStaff.map((s) => {
                const openCount =
                  openRequestsByStaffKey.get(`emp:${s.employeeCode.trim().toUpperCase()}`) ||
                  openRequestsByStaffKey.get(`id:${s.id}`) ||
                  0;
                return (
                  <div key={s.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-black dark:text-white truncate">
                          {s.nameTh}
                          {s.nameEn ? ` (${s.nameEn})` : ''}
                        </p>
                        <p className="font-mono text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                          EMP: {s.employeeCode} · รหัสขาย: {s.salesCode || '-'}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          s.isActive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {s.isActive ? 'ทำงานอยู่' : 'ลาออกแล้ว'}
                      </span>
                    </div>

                    <p className="text-xs text-[#696969] dark:text-neutral-400">
                      {s.position} · {s.costCenter ? `${s.costCenter} - ` : ''}
                      {formatCleanBranchName(s.branchName)} ({formatRegionLabel(s.region)})
                    </p>

                    {s.email && (
                      <p className="text-xs font-mono text-[#696969] dark:text-neutral-400 flex items-center gap-1 truncate">
                        <Mail className="w-3 h-3 shrink-0" />
                        <span>{s.email}</span>
                      </p>
                    )}

                    {openCount > 0 && (
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-[#FFCC00]">
                        มีคำขอค้างดำเนินการ {openCount} เรื่อง
                      </p>
                    )}

                    {canCreateRequest && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onStartRequestForStaff('transfer', s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                          <span>แจ้งโอนย้าย</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartRequestForStaff('info_update', s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>แก้ไขข้อมูล</span>
                        </button>
                        {s.isActive && (
                          <button
                            type="button"
                            onClick={() => onStartRequestForStaff('resign', s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 dark:border-red-900 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <UserMinus className="w-3 h-3" />
                            <span>แจ้งลาออก</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                    <th className="py-3 px-4 whitespace-nowrap">รหัสพนักงาน / ขาย</th>
                    <th className="py-3 px-4 whitespace-nowrap">ชื่อ-นามสกุล</th>
                    <th className="py-3 px-4 whitespace-nowrap">ตำแหน่ง</th>
                    <th className="py-3 px-4 whitespace-nowrap">ภาค · สาขา / Cost Center</th>
                    <th className="py-3 px-4 whitespace-nowrap">อีเมลบริษัท</th>
                    <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                    {canCreateRequest && (
                      <th className="py-3 px-4 whitespace-nowrap text-right">แจ้งเรื่อง HR</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm">
                  {filteredStaff.map((s) => {
                    const openCount =
                      openRequestsByStaffKey.get(`emp:${s.employeeCode.trim().toUpperCase()}`) ||
                      openRequestsByStaffKey.get(`id:${s.id}`) ||
                      0;
                    return (
                      <tr
                        key={s.id}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs whitespace-nowrap tabular-nums">
                          <span className="font-semibold text-black dark:text-white block">
                            {s.employeeCode}
                          </span>
                          <span
                            className={`text-[11px] ${
                              s.salesCode
                                ? 'text-black dark:text-[#FFCC00]'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            ขาย: {s.salesCode || 'ยังไม่ระบุ'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="font-semibold text-black dark:text-white block">
                            {s.nameTh}
                          </span>
                          {s.nameEn && (
                            <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                              {s.nameEn}
                            </span>
                          )}
                          {openCount > 0 && (
                            <span className="block text-[11px] font-semibold text-amber-700 dark:text-[#FFCC00] mt-0.5">
                              คำขอค้างอยู่ {openCount} เรื่อง
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-black dark:text-neutral-200 whitespace-nowrap">
                          {s.position || '-'}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span className="font-medium text-black dark:text-white block">
                            {s.costCenter ? `${s.costCenter} - ` : ''}
                            {formatCleanBranchName(s.branchName)}
                          </span>
                          <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                            {formatRegionLabel(s.region)}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                          {s.email || (
                            <span className="text-amber-700 dark:text-amber-400 font-sans">
                              ยังไม่มีอีเมล
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              s.isActive
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                s.isActive ? 'bg-emerald-600' : 'bg-red-600'
                              }`}
                            />
                            <span>{s.isActive ? 'ทำงานอยู่' : 'ลาออกแล้ว'}</span>
                          </span>
                        </td>
                        {canCreateRequest && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onStartRequestForStaff('transfer', s)}
                                className="px-2.5 py-1 border border-neutral-300 dark:border-neutral-700 rounded-md text-[11px] font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                              >
                                แจ้งโอนย้าย
                              </button>
                              <button
                                type="button"
                                onClick={() => onStartRequestForStaff('info_update', s)}
                                className="px-2.5 py-1 border border-neutral-300 dark:border-neutral-700 rounded-md text-[11px] font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                              >
                                แก้ไขข้อมูล
                              </button>
                              {s.isActive && (
                                <button
                                  type="button"
                                  onClick={() => onStartRequestForStaff('resign', s)}
                                  className="px-2.5 py-1 border border-red-200 dark:border-red-900 rounded-md text-[11px] font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                                >
                                  แจ้งลาออก
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* For Checking SLMN Modal */}
      {slmnModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="คลังตรวจสอบรหัสขาย 3 หลัก (For Checking SLMN)"
          onClick={() => setSlmnModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-4xl bg-white dark:bg-neutral-900 rounded-t-2xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-black dark:text-white">
                  คลังตรวจสอบรหัสขาย 3 หลัก (For Checking SLMN)
                </h2>
                <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                  รวมรหัสขายที่ใช้งานอยู่ ลาออกแล้ว ประวัติย้อนหลัง และรหัสที่กำลังขอเปิด เพื่อป้องกันการออกรหัสซ้ำ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlmnModalOpen(false)}
                aria-label="ปิดหน้าต่างเช็ครหัสขาย"
                className="p-2 rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4 flex-1 overflow-y-auto">
              {/* Pool Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
                  <p className="text-[11px] font-medium text-[#696969] dark:text-neutral-400">
                    รหัสทั้งหมด (100–999)
                  </p>
                  <p className="text-xl font-bold text-black dark:text-white tabular-nums mt-0.5">
                    {salesCodePoolStats.totalSlots} รหัส
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
                  <p className="text-[11px] font-medium text-[#696969] dark:text-neutral-400">
                    ถูกใช้ไปแล้ว (Active/History)
                  </p>
                  <p className="text-xl font-bold text-red-700 dark:text-red-400 tabular-nums mt-0.5">
                    {salesCodePoolStats.usedCount} รหัส
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
                  <p className="text-[11px] font-medium text-[#696969] dark:text-neutral-400">
                    รหัสว่างพร้อมใช้
                  </p>
                  <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                    {salesCodePoolStats.availableCount} รหัส
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-black dark:border-[#FFCC00] bg-[#FFCC00]/15 dark:bg-[#FFCC00]/10">
                  <p className="text-[11px] font-semibold text-black dark:text-neutral-200">
                    รันนิ่งอัตโนมัติถัดไป
                  </p>
                  <p className="text-xl font-mono font-bold text-black dark:text-[#FFCC00] tabular-nums mt-0.5">
                    {salesCodePoolStats.nextSequentialCode || '-'}
                  </p>
                </div>
              </div>

              {/* Tabs & Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 self-start">
                  <button
                    type="button"
                    onClick={() => setSlmnTab('USED')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer tabular-nums ${
                      slmnTab === 'USED'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-semibold'
                        : 'text-[#696969] dark:text-neutral-400'
                    }`}
                  >
                    รหัสที่ใช้แล้ว ({usedSalesCodeRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlmnTab('AVAILABLE')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer tabular-nums ${
                      slmnTab === 'AVAILABLE'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-semibold'
                        : 'text-[#696969] dark:text-neutral-400'
                    }`}
                  >
                    รหัสว่าง ({availableSalesCodes.length})
                  </button>
                </div>

                <div className="relative flex-1 sm:max-w-xs">
                  <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={slmnSearch}
                    onChange={(e) => setSlmnSearch(e.target.value)}
                    placeholder="ค้นหารหัส 3 หลัก, ชื่อ, EMP หรือสาขา..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                  />
                </div>
              </div>

              {slmnTab === 'USED' ? (
                <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto max-h-[42vh] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#FAFAFA] dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700 text-[#696969] dark:text-neutral-400">
                      <tr>
                        <th className="py-2.5 px-3 whitespace-nowrap">Sales Code</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">สถานะ</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">พนักงานขาย</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">รหัสพนักงาน</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">สาขา / ตำแหน่ง</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {filteredUsedSalesCodes.map(({ code, primary }) => (
                        <tr key={code} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                          <td className="py-2 px-3 font-mono font-bold text-black dark:text-[#FFCC00] whitespace-nowrap">
                            {code}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-semibold">
                            <span
                              className={
                                primary.status === 'Active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : primary.status === 'Reserved'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#696969] dark:text-neutral-400'
                              }
                            >
                              {primary.status === 'Active'
                                ? 'ใช้งานอยู่'
                                : primary.status === 'Reserved'
                                ? 'กำลังรอดำเนินการ'
                                : primary.status === 'Resigned'
                                ? 'ลาออกแล้ว'
                                : 'ประวัติย้อนหลัง'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-black dark:text-white font-medium">
                            {primary.nameTh}
                            {primary.nameEn ? (
                              <span className="text-[#696969] dark:text-neutral-400 font-normal">
                                {' '}
                                ({primary.nameEn})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 px-3 font-mono text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                            {primary.employeeCode || '-'}
                          </td>
                          <td className="py-2 px-3 text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                            {primary.branchCode ? `${primary.branchCode} · ` : ''}
                            {primary.branchName || '-'}
                            {primary.position ? ` (${primary.position})` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#696969] dark:text-neutral-400">
                    {canCreateRequest
                      ? 'คลิกที่รหัส 3 หลักที่ว่างเพื่อเปิดฟอร์มแจ้งพนักงานใหม่พร้อมจองรหัสทันที'
                      : 'รายการรหัสขาย 3 หลักที่ยังไม่เคยถูกใช้งาน (ช่วง 100–999)'}
                  </p>
                  <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2 max-h-[42vh] overflow-y-auto p-1">
                    {filteredAvailableSalesCodes.slice(0, 200).map((code) => {
                      const isRecommended = code === salesCodePoolStats.nextSequentialCode;
                      return (
                        <button
                          key={code}
                          type="button"
                          disabled={!canCreateRequest}
                          onClick={() => {
                            if (!canCreateRequest) return;
                            setSlmnModalOpen(false);
                            onStartRequestForStaff('new_hire', null, code);
                          }}
                          className={`py-2 px-1 rounded-lg font-mono text-xs font-semibold border transition-colors tabular-nums ${
                            isRecommended
                              ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black'
                              : 'border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00]'
                          } ${canCreateRequest ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                  {filteredAvailableSalesCodes.length > 200 && (
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                      แสดง 200 รหัสแรกจากทั้งหมด {filteredAvailableSalesCodes.length} รหัสว่าง (พิมพ์ค้นหาตัวเลขเพื่อกรองได้)
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#696969] dark:text-neutral-400 tabular-nums">
                Active {salesCodePoolStats.activeCount} · History/Resigned{' '}
                {salesCodePoolStats.resignedOrHistoricalCount} · Reserved{' '}
                {salesCodePoolStats.reservedInFlightCount}
              </span>
              <div className="flex items-center gap-2">
                {canCreateRequest && salesCodePoolStats.nextSequentialCode && (
                  <button
                    type="button"
                    onClick={() => {
                      setSlmnModalOpen(false);
                      onStartRequestForStaff(
                        'new_hire',
                        null,
                        salesCodePoolStats.nextSequentialCode
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-bold rounded-lg cursor-pointer tabular-nums"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>แจ้งพนักงานใหม่ (รหัส {salesCodePoolStats.nextSequentialCode})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSlmnModalOpen(false)}
                  className="px-3.5 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-xs font-medium text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
