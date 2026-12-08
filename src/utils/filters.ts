import { CSV_STAFF_SEEDS, METRO_REGIONS } from '../data/metroCatMasterData';
import {
  Branch,
  ExpenseClaim,
  MAIN_CATEGORY_LABELS,
  MainCategory,
  StaffMember,
  UserProfile,
} from '../types/expense';
import { formatRegionLabel, resolveExpenseRegion, resolveStaffRequestRegion } from './format';
import { REQUEST_TYPE_META, StaffRequest, StaffRequestType } from '../types/staffRequest';

export interface FilterOption {
  value: string;
  label: string;
  subLabel?: string;
  searchText?: string;
}

export const THAI_MONTH_OPTIONS: FilterOption[] = [
  { value: '01', label: 'มกราคม', subLabel: 'เดือน 01', searchText: '01 มกราคม มค jan january' },
  { value: '02', label: 'กุมภาพันธ์', subLabel: 'เดือน 02', searchText: '02 กุมภาพันธ์ กพ feb february' },
  { value: '03', label: 'มีนาคม', subLabel: 'เดือน 03', searchText: '03 มีนาคม มีค mar march' },
  { value: '04', label: 'เมษายน', subLabel: 'เดือน 04', searchText: '04 เมษายน เมย apr april' },
  { value: '05', label: 'พฤษภาคม', subLabel: 'เดือน 05', searchText: '05 พฤษภาคม พค may' },
  { value: '06', label: 'มิถุนายน', subLabel: 'เดือน 06', searchText: '06 มิถุนายน มิย jun june' },
  { value: '07', label: 'กรกฎาคม', subLabel: 'เดือน 07', searchText: '07 กรกฎาคม กค jul july' },
  { value: '08', label: 'สิงหาคม', subLabel: 'เดือน 08', searchText: '08 สิงหาคม สค aug august' },
  { value: '09', label: 'กันยายน', subLabel: 'เดือน 09', searchText: '09 กันยายน กย sep september' },
  { value: '10', label: 'ตุลาคม', subLabel: 'เดือน 10', searchText: '10 ตุลาคม ตค oct october' },
  { value: '11', label: 'พฤศจิกายน', subLabel: 'เดือน 11', searchText: '11 พฤศจิกายน พย nov november' },
  { value: '12', label: 'ธันวาคม', subLabel: 'เดือน 12', searchText: '12 ธันวาคม ธค dec december' },
];

export const CATEGORY_FILTER_OPTIONS: FilterOption[] = [
  {
    value: 'field_ops',
    label: MAIN_CATEGORY_LABELS.field_ops,
    subLabel: 'หมวด 1',
    searchText: 'ค่าปฏิบัติงานนอกสถานที่ นอกสถานที่ field_ops น้ำมัน ทางด่วน เบี้ยเลี้ยง',
  },
  {
    value: 'branch_internal',
    label: MAIN_CATEGORY_LABELS.branch_internal,
    subLabel: 'หมวด 2',
    searchText: 'ค่าใช้จ่ายภายในสาขา ภายในสาขา branch_internal โทรศัพท์ ค่าเสื่อม ที่พัก ภาษี',
  },
];

export function formatCleanBranchName(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\s*\([A-Za-z0-9]{2,6}\)\s*$/, '').trim() || trimmed;
}

export function buildYearOptions(expenses: ExpenseClaim[]): FilterOption[] {
  const years = new Set<string>([String(new Date().getFullYear())]);
  expenses.forEach((e) => {
    if (e.expenseDate && /^\d{4}/.test(e.expenseDate)) {
      years.add(e.expenseDate.slice(0, 4));
    }
  });
  return Array.from(years)
    .sort((a, b) => b.localeCompare(a))
    .map((y) => {
      const beYear = Number(y) + 543;
      return {
        value: y,
        label: `พ.ศ. ${beYear} (${y})`,
        searchText: `${y} ${beYear} พ.ศ.`,
      };
    });
}

export function buildRegionOptions(branches: Branch[], expenses: ExpenseClaim[]): FilterOption[] {
  const present = new Set<string>();
  branches.forEach((b) => {
    if (b.region?.trim()) present.add(b.region.trim());
  });
  let hasUnspecified = false;
  expenses.forEach((e) => {
    const reg = resolveExpenseRegion(e, branches);
    if (reg === 'ไม่ระบุภาค') hasUnspecified = true;
    else present.add(reg);
  });

  const ordered = [
    ...METRO_REGIONS,
    ...Array.from(present).filter((r) => !METRO_REGIONS.includes(r)),
  ];
  if (hasUnspecified) ordered.push('ไม่ระบุภาค');

  return ordered.map((reg) => {
    const label = formatRegionLabel(reg);
    return {
      value: reg,
      label,
      searchText: `${reg} ${label}`,
    };
  });
}

export function buildBranchOptions(
  branches: Branch[],
  selectedRegions: string[],
  selectedBranches: string[] = [],
  expenses: ExpenseClaim[] = []
): FilterOption[] {
  const byId = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      region: string;
      costCenter: string;
    }
  >();

  branches.forEach((b) => {
    byId.set(b.id, {
      id: b.id,
      code: b.code,
      name: b.name,
      region: (b.region || 'ไม่ระบุภาค').trim(),
      costCenter: b.costCenter || b.code,
    });
  });

  expenses.forEach((e) => {
    if (!e.branchId || byId.has(e.branchId)) return;
    byId.set(e.branchId, {
      id: e.branchId,
      code: e.costCenter || e.branchId,
      name: e.branchName || e.branchId,
      region: resolveExpenseRegion(e, branches),
      costCenter: e.costCenter || e.branchId,
    });
  });

  return Array.from(byId.values())
    .sort((a, b) => (a.costCenter || a.code).localeCompare(b.costCenter || b.code))
    .filter((b) => {
      if (selectedRegions.length === 0) return true;
      if (selectedBranches.includes(b.id)) return true;
      return selectedRegions.includes(b.region);
    })
    .map((b) => {
      const regionLabel = b.region && b.region !== 'ไม่ระบุภาค' ? formatRegionLabel(b.region) : 'ไม่ระบุภาค';
      const costCode = (b.costCenter || b.code).trim();
      const cleanName = formatCleanBranchName(b.name);
      return {
        value: b.id,
        label: `${costCode} - ${cleanName}`,
        searchText: `${costCode} ${b.code} ${b.name} ${cleanName} ${b.region} ${regionLabel}`,
      };
    });
}

interface InternalEmployeeRecord {
  key: string;
  label: string;
  nameTh: string;
  nameEn: string;
  employeeCode: string;
  salesCode: string;
  position: string;
  branchId: string;
  branchName: string;
  region: string;
  email: string;
  uids: Set<string>;
  names: Set<string>;
  searchParts: Set<string>;
}

export interface EmployeeFilterIndex {
  visibleOptions: FilterOption[];
  matchesExpense: (expense: ExpenseClaim, selectedKeys: string[]) => boolean;
}

export function buildEmployeeFilterIndex(
  staffDirectory: StaffMember[],
  allUsers: UserProfile[],
  expenses: ExpenseClaim[],
  branches: Branch[],
  selectedRegions: string[],
  selectedBranches: string[],
  selectedEmployees: string[] = []
): EmployeeFilterIndex {
  const map = new Map<string, InternalEmployeeRecord>();

  // Pre-index CSV staff master for English name & position enrichment
  const csvByEmpCode = new Map<string, (typeof CSV_STAFF_SEEDS)[number]>();
  const csvByEmail = new Map<string, (typeof CSV_STAFF_SEEDS)[number]>();
  const csvByNameTh = new Map<string, (typeof CSV_STAFF_SEEDS)[number]>();
  CSV_STAFF_SEEDS.forEach((s) => {
    if (s.employeeCode) csvByEmpCode.set(s.employeeCode.trim().toUpperCase(), s);
    if (s.email) csvByEmail.set(s.email.trim().toLowerCase(), s);
    if (s.nameTh) csvByNameTh.set(s.nameTh.trim().toLowerCase(), s);
  });

  const ensureRecord = (
    key: string,
    seed: Partial<Omit<InternalEmployeeRecord, 'key' | 'uids' | 'names' | 'searchParts'>>
  ): InternalEmployeeRecord => {
    const existing = map.get(key);
    if (existing) {
      if (!existing.label && seed.label) existing.label = seed.label;
      if (!existing.nameTh && seed.nameTh) existing.nameTh = seed.nameTh;
      if (!existing.nameEn && seed.nameEn) existing.nameEn = seed.nameEn;
      if (!existing.employeeCode && seed.employeeCode) existing.employeeCode = seed.employeeCode;
      if (!existing.salesCode && seed.salesCode) existing.salesCode = seed.salesCode;
      if (!existing.position && seed.position) existing.position = seed.position;
      if (!existing.branchId && seed.branchId) existing.branchId = seed.branchId;
      if (!existing.branchName && seed.branchName) existing.branchName = seed.branchName;
      if (!existing.region && seed.region) existing.region = seed.region;
      if (!existing.email && seed.email) existing.email = seed.email;
      return existing;
    }
    const created: InternalEmployeeRecord = {
      key,
      label: seed.label || 'พนักงาน',
      nameTh: seed.nameTh || '',
      nameEn: seed.nameEn || '',
      employeeCode: seed.employeeCode || '',
      salesCode: seed.salesCode || '',
      position: seed.position || '',
      branchId: seed.branchId || '',
      branchName: seed.branchName || '',
      region: seed.region || '',
      email: seed.email || '',
      uids: new Set<string>(),
      names: new Set<string>(),
      searchParts: new Set<string>(),
    };
    map.set(key, created);
    return created;
  };

  const makeKey = (employeeCode?: string, name?: string, fallbackId?: string) => {
    const code = (employeeCode || '').trim().toUpperCase();
    if (code) return `emp:${code}`;
    const cleanName = (name || '').trim().toLowerCase();
    if (cleanName) return `name:${cleanName}`;
    return `id:${fallbackId || 'unknown'}`;
  };

  // 1. From master staffDirectory
  staffDirectory.forEach((s) => {
    const empCode = (s.employeeCode || '').trim();
    const csvMatch = empCode ? csvByEmpCode.get(empCode.toUpperCase()) : undefined;
    const nameEn = (s.nameEn || csvMatch?.nameEn || '').trim();
    const nameTh = (s.nameTh || csvMatch?.nameTh || '').trim();
    const key = makeKey(empCode, nameEn || nameTh, s.id);
    const rec = ensureRecord(key, {
      label: nameEn || nameTh || empCode,
      nameTh,
      nameEn,
      employeeCode: empCode,
      salesCode: s.salesCode || csvMatch?.salesCode || '',
      position: s.position || csvMatch?.position || '',
      branchId: s.branchId || '',
      branchName: s.branchName || '',
      region: s.region || '',
      email: (s.email || '').toLowerCase(),
    });
    if (nameTh) rec.names.add(nameTh.toLowerCase());
    if (nameEn) rec.names.add(nameEn.toLowerCase());
    [empCode, s.salesCode, nameTh, nameEn, s.branchName, s.region, s.email, s.position]
      .filter(Boolean)
      .forEach((p) => rec.searchParts.add(String(p).trim()));
  });

  // 2. From registered users (link UIDs by email or employeeCode)
  allUsers.forEach((u) => {
    const uEmail = (u.email || '').trim().toLowerCase();
    const empCode = (u.employeeCode || '').trim().toUpperCase();
    const csvMatch =
      (empCode && csvByEmpCode.get(empCode)) ||
      (uEmail && csvByEmail.get(uEmail)) ||
      (u.displayName && csvByNameTh.get(u.displayName.trim().toLowerCase())) ||
      undefined;

    let matchedRec: InternalEmployeeRecord | undefined;
    if (empCode) {
      matchedRec = map.get(`emp:${empCode}`);
    }
    if (!matchedRec && uEmail) {
      matchedRec = Array.from(map.values()).find((r) => r.email && r.email === uEmail);
    }
    if (!matchedRec) {
      const resolvedCode = empCode || csvMatch?.employeeCode || '';
      const resolvedEn = csvMatch?.nameEn || '';
      const key = makeKey(resolvedCode, u.displayName || resolvedEn, u.uid);
      const branch = branches.find((b) => b.id === u.branchId);
      matchedRec = ensureRecord(key, {
        label: resolvedEn || u.displayName || u.email || u.uid,
        nameTh: csvMatch?.nameTh || u.displayName || '',
        nameEn: resolvedEn,
        employeeCode: resolvedCode,
        salesCode: u.salesCode || csvMatch?.salesCode || '',
        position: u.position || csvMatch?.position || '',
        branchId: u.branchId || '',
        branchName: branch?.name || '',
        region: u.region || branch?.region || '',
        email: uEmail,
      });
    }
    matchedRec.uids.add(u.uid);
    if (u.displayName) matchedRec.names.add(u.displayName.trim().toLowerCase());
    if (csvMatch?.nameEn && !matchedRec.nameEn) {
      matchedRec.nameEn = csvMatch.nameEn;
      matchedRec.names.add(csvMatch.nameEn.trim().toLowerCase());
    }
    [u.displayName, matchedRec.nameEn, u.email, u.employeeCode, u.salesCode, u.position]
      .filter(Boolean)
      .forEach((p) => matchedRec!.searchParts.add(String(p).trim()));
  });

  // 3. From actual expense claims (requester + submitter so historical claims never miss a person)
  expenses.forEach((e) => {
    const reqName = (e.requesterName || '').trim();
    const reqCode = (e.requesterEmployeeCode || '').trim();
    const csvMatch =
      (reqCode && csvByEmpCode.get(reqCode.toUpperCase())) ||
      (reqName && csvByNameTh.get(reqName.toLowerCase())) ||
      undefined;
    if (reqName || reqCode) {
      const resolvedCode = reqCode || csvMatch?.employeeCode || '';
      const key = makeKey(resolvedCode, reqName, e.submittedByUid);
      const reg = resolveExpenseRegion(e, branches);
      const rec = ensureRecord(key, {
        label: csvMatch?.nameEn || reqName || resolvedCode,
        nameTh: csvMatch?.nameTh || reqName,
        nameEn: csvMatch?.nameEn || (/^[A-Za-z\s.'-]+$/.test(reqName) ? reqName : ''),
        employeeCode: resolvedCode,
        salesCode: e.requesterSalesCode || csvMatch?.salesCode || '',
        position: e.requesterPosition || csvMatch?.position || '',
        branchId: e.branchId,
        branchName: e.branchName,
        region: reg === 'ไม่ระบุภาค' ? '' : reg,
      });
      if (reqName) rec.names.add(reqName.toLowerCase());
      if (csvMatch?.nameEn) rec.names.add(csvMatch.nameEn.toLowerCase());
      if (!reqName && !reqCode && e.submittedByUid) rec.uids.add(e.submittedByUid);
      if (reqName && reqName.toLowerCase() === (e.submittedByName || '').trim().toLowerCase()) {
        rec.uids.add(e.submittedByUid);
      }
      [reqName, csvMatch?.nameEn, resolvedCode, e.requesterSalesCode, e.branchName, reg]
        .filter(Boolean)
        .forEach((p) => rec.searchParts.add(String(p).trim()));
    } else if (e.submittedByName || e.submittedByUid) {
      const existingByUid = Array.from(map.values()).find((r) => r.uids.has(e.submittedByUid));
      if (!existingByUid) {
        const key = makeKey('', e.submittedByName, e.submittedByUid);
        const reg = resolveExpenseRegion(e, branches);
        const rec = ensureRecord(key, {
          label: e.submittedByName || e.submittedByUid,
          nameTh: e.submittedByName || '',
          branchId: e.branchId,
          branchName: e.branchName,
          region: reg === 'ไม่ระบุภาค' ? '' : reg,
        });
        rec.uids.add(e.submittedByUid);
        if (e.submittedByName) rec.names.add(e.submittedByName.trim().toLowerCase());
        [e.submittedByName, e.branchName, reg]
          .filter(Boolean)
          .forEach((p) => rec.searchParts.add(String(p).trim()));
      }
    }
  });

  const formatEmployeeOptionLabel = (rec: InternalEmployeeRecord): string => {
    const engOrFallback = (rec.nameEn || rec.nameTh || rec.label || '').trim();
    return rec.employeeCode ? `${rec.employeeCode} - ${engOrFallback}` : engOrFallback;
  };

  const allRecords = Array.from(map.values()).sort((a, b) => {
    const codeA = a.employeeCode || 'ZZZZZZ';
    const codeB = b.employeeCode || 'ZZZZZZ';
    const codeCmp = codeA.localeCompare(codeB);
    if (codeCmp !== 0) return codeCmp;
    return formatEmployeeOptionLabel(a).localeCompare(formatEmployeeOptionLabel(b), 'en');
  });

  const visibleOptions: FilterOption[] = allRecords
    .filter((rec) => {
      if (selectedEmployees.includes(rec.key)) return true;
      if (selectedRegions.length > 0 && rec.region && !selectedRegions.includes(rec.region)) {
        return false;
      }
      if (selectedBranches.length > 0 && rec.branchId && !selectedBranches.includes(rec.branchId)) {
        return false;
      }
      return true;
    })
    .map((rec) => ({
      value: rec.key,
      label: formatEmployeeOptionLabel(rec),
      searchText: Array.from(rec.searchParts).join(' '),
    }));

  const matchesExpense = (expense: ExpenseClaim, selectedKeys: string[]): boolean => {
    if (selectedKeys.length === 0) return true;
    const expCode = (expense.requesterEmployeeCode || '').trim().toUpperCase();
    const expSales = (expense.requesterSalesCode || '').trim().toUpperCase();
    const expReqName = (expense.requesterName || '').trim().toLowerCase();
    const expSubName = (expense.submittedByName || '').trim().toLowerCase();

    return selectedKeys.some((key) => {
      const rec = map.get(key);
      if (!rec) return false;
      if (rec.employeeCode && expCode && rec.employeeCode.trim().toUpperCase() === expCode) {
        return true;
      }
      if (rec.salesCode && expSales && rec.salesCode.trim().toUpperCase() === expSales) {
        return true;
      }
      if (expReqName && rec.names.has(expReqName)) return true;
      if (!expReqName && expSubName && rec.names.has(expSubName)) return true;
      if (!expReqName && !expCode && rec.uids.has(expense.submittedByUid)) return true;
      if (expSubName && rec.names.has(expSubName) && (!expReqName || expReqName === expSubName)) {
        return true;
      }
      return false;
    });
  };

  return { visibleOptions, matchesExpense };
}

export interface PositionFilterIndex {
  options: FilterOption[];
  resolveExpensePosition: (expense: ExpenseClaim) => string;
  matchesExpense: (expense: ExpenseClaim, selectedPositions: string[]) => boolean;
}

export function buildPositionFilterIndex(
  staffDirectory: StaffMember[],
  allUsers: UserProfile[],
  expenses: ExpenseClaim[]
): PositionFilterIndex {
  const empCodeToPosition = new Map<string, string>();
  const uidToPosition = new Map<string, string>();
  const nameToPosition = new Map<string, string>();
  const positionCounts = new Map<string, number>();

  const registerPos = (posRaw?: string) => {
    const clean = (posRaw || '').trim();
    if (!clean) return;
    if (!positionCounts.has(clean)) positionCounts.set(clean, 0);
  };

  CSV_STAFF_SEEDS.forEach((s) => {
    const pos = (s.position || '').trim();
    if (!pos) return;
    if (s.employeeCode) empCodeToPosition.set(s.employeeCode.trim().toUpperCase(), pos);
    if (s.nameTh) nameToPosition.set(s.nameTh.trim().toLowerCase(), pos);
    if (s.nameEn) nameToPosition.set(s.nameEn.trim().toLowerCase(), pos);
  });

  staffDirectory.forEach((s) => {
    const pos = (s.position || '').trim();
    if (!pos) return;
    registerPos(pos);
    if (s.employeeCode) empCodeToPosition.set(s.employeeCode.trim().toUpperCase(), pos);
    if (s.nameTh) nameToPosition.set(s.nameTh.trim().toLowerCase(), pos);
    if (s.nameEn) nameToPosition.set(s.nameEn.trim().toLowerCase(), pos);
  });

  allUsers.forEach((u) => {
    const pos = (u.position || '').trim();
    if (!pos) return;
    registerPos(pos);
    uidToPosition.set(u.uid, pos);
    if (u.employeeCode) empCodeToPosition.set(u.employeeCode.trim().toUpperCase(), pos);
    if (u.displayName) nameToPosition.set(u.displayName.trim().toLowerCase(), pos);
  });

  const resolveExpensePosition = (expense: ExpenseClaim): string => {
    if (expense.requesterPosition?.trim()) {
      return expense.requesterPosition.trim();
    }
    const empCode = (expense.requesterEmployeeCode || '').trim().toUpperCase();
    if (empCode && empCodeToPosition.has(empCode)) {
      return empCodeToPosition.get(empCode)!;
    }
    const reqName = (expense.requesterName || '').trim().toLowerCase();
    if (reqName && nameToPosition.has(reqName)) {
      return nameToPosition.get(reqName)!;
    }
    if (expense.submittedByUid && uidToPosition.has(expense.submittedByUid)) {
      return uidToPosition.get(expense.submittedByUid)!;
    }
    return 'ไม่ระบุตำแหน่ง';
  };

  expenses.forEach((e) => {
    const pos = resolveExpensePosition(e);
    positionCounts.set(pos, (positionCounts.get(pos) || 0) + 1);
  });

  const options: FilterOption[] = Array.from(positionCounts.entries())
    .filter(([pos, count]) => pos !== 'ไม่ระบุตำแหน่ง' || count > 0)
    .sort(([a], [b]) => {
      if (a === 'ไม่ระบุตำแหน่ง') return 1;
      if (b === 'ไม่ระบุตำแหน่ง') return -1;
      return a.localeCompare(b, 'en');
    })
    .map(([pos, count]) => ({
      value: pos,
      label: pos,
      subLabel: count > 0 ? `พบ ${count} รายการเบิก` : undefined,
      searchText: pos,
    }));

  const matchesExpense = (expense: ExpenseClaim, selectedPositions: string[]): boolean => {
    if (selectedPositions.length === 0) return true;
    const pos = resolveExpensePosition(expense);
    return selectedPositions.includes(pos);
  };

  return { options, resolveExpensePosition, matchesExpense };
}

export function matchesDateRange(
  expenseDate: string | undefined,
  dateFrom: string,
  dateTo: string
): boolean {
  if (!dateFrom && !dateTo) return true;
  if (!expenseDate) return false;
  if (dateFrom && expenseDate < dateFrom) return false;
  if (dateTo && expenseDate > dateTo) return false;
  return true;
}

export function matchesCategoryFilter(
  category: MainCategory,
  selectedCategories: MainCategory[]
): boolean {
  if (selectedCategories.length === 0) return true;
  return selectedCategories.includes(category);
}

export const REQUEST_TYPE_FILTER_OPTIONS: FilterOption[] = (
  Object.keys(REQUEST_TYPE_META) as StaffRequestType[]
).map((typeKey) => ({
  value: typeKey,
  label: REQUEST_TYPE_META[typeKey].shortLabel,
  subLabel: REQUEST_TYPE_META[typeKey].label,
  searchText: `${typeKey} ${REQUEST_TYPE_META[typeKey].label} ${REQUEST_TYPE_META[typeKey].shortLabel}`,
}));

export function buildRequestYearOptions(requests: StaffRequest[]): FilterOption[] {
  const years = new Set<string>([String(new Date().getFullYear())]);
  requests.forEach((r) => {
    if (r.effectiveDate && /^\d{4}/.test(r.effectiveDate)) {
      years.add(r.effectiveDate.slice(0, 4));
    }
  });
  return Array.from(years)
    .sort((a, b) => b.localeCompare(a))
    .map((y) => {
      const beYear = Number(y) + 543;
      return {
        value: y,
        label: `พ.ศ. ${beYear} (${y})`,
        searchText: `${y} ${beYear} พ.ศ.`,
      };
    });
}

export function buildRequestRegionOptions(
  branches: Branch[],
  requests: StaffRequest[]
): FilterOption[] {
  const present = new Set<string>();
  branches.forEach((b) => {
    if (b.region?.trim()) present.add(b.region.trim());
  });
  let hasUnspecified = false;
  requests.forEach((r) => {
    const reg = resolveStaffRequestRegion(r, branches);
    if (reg === 'ไม่ระบุภาค') hasUnspecified = true;
    else present.add(reg);
  });

  const ordered = [
    ...METRO_REGIONS,
    ...Array.from(present).filter((r) => !METRO_REGIONS.includes(r)),
  ];
  if (hasUnspecified) ordered.push('ไม่ระบุภาค');

  return ordered.map((reg) => {
    const label = formatRegionLabel(reg);
    return {
      value: reg,
      label,
      searchText: `${reg} ${label}`,
    };
  });
}

export function buildRequestBranchOptions(
  branches: Branch[],
  selectedRegions: string[],
  selectedBranches: string[] = [],
  requests: StaffRequest[] = []
): FilterOption[] {
  const byId = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      region: string;
      costCenter: string;
    }
  >();

  branches.forEach((b) => {
    byId.set(b.id, {
      id: b.id,
      code: b.code,
      name: b.name,
      region: (b.region || 'ไม่ระบุภาค').trim(),
      costCenter: b.costCenter || b.code,
    });
  });

  requests.forEach((r) => {
    if (r.targetBranchId && !byId.has(r.targetBranchId)) {
      byId.set(r.targetBranchId, {
        id: r.targetBranchId,
        code: r.targetCostCenter || r.targetBranchId,
        name: r.targetBranchName || r.targetBranchId,
        region: resolveStaffRequestRegion(r, branches),
        costCenter: r.targetCostCenter || r.targetBranchId,
      });
    }
  });

  return Array.from(byId.values())
    .sort((a, b) => (a.costCenter || a.code).localeCompare(b.costCenter || b.code))
    .filter((b) => {
      if (selectedRegions.length === 0) return true;
      if (selectedBranches.includes(b.id)) return true;
      return selectedRegions.includes(b.region);
    })
    .map((b) => {
      const regionLabel =
        b.region && b.region !== 'ไม่ระบุภาค' ? formatRegionLabel(b.region) : 'ไม่ระบุภาค';
      const costCode = (b.costCenter || b.code).trim();
      const cleanName = formatCleanBranchName(b.name);
      return {
        value: b.id,
        label: `${costCode} - ${cleanName}`,
        searchText: `${costCode} ${b.code} ${b.name} ${cleanName} ${b.region} ${regionLabel}`,
      };
    });
}

