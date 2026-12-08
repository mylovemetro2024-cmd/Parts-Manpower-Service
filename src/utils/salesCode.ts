import { CSV_BRANCH_SEEDS } from '../data/metroCatMasterData';
import {
  HISTORICAL_SALES_CODE_ENTRIES,
  HrUpdateSheetSeed,
} from '../data/partsSalesmanSheetSeed';
import { StaffMember } from '../types/expense';
import {
  AccountChecklistKey,
  DEFAULT_ACCOUNTS_BY_TYPE,
  StaffRequest,
  StaffRequestType,
} from '../types/staffRequest';

export interface UsedSalesCodeRecord {
  salesCode: string;
  nameTh: string;
  nameEn: string;
  employeeCode: string;
  branchCode: string;
  branchName: string;
  position: string;
  status: 'Active' | 'Resigned' | 'Historical' | 'Reserved';
  source: 'checking_slmn' | 'staff_directory' | 'staff_request';
  staffId?: string;
  requestId?: string;
  requestNo?: string;
}

export interface SalesCodeCheckResult {
  normalizedCode: string;
  isValidFormat: boolean;
  isDuplicate: boolean;
  conflicts: UsedSalesCodeRecord[];
  primaryConflict?: UsedSalesCodeRecord;
}

export interface SalesCodePoolStats {
  totalSlots: number;
  usedCount: number;
  activeCount: number;
  resignedOrHistoricalCount: number;
  reservedInFlightCount: number;
  availableCount: number;
  nextSequentialCode: string;
  lowestGapCode: string;
}

export const DEFAULT_SEQUENTIAL_START = 592;

export function normalizeThreeDigitSalesCode(raw?: string): string {
  const clean = (raw || '').trim().toUpperCase();
  if (/^\d{3}$/.test(clean)) return clean;
  return clean;
}

export function isValidThreeDigitSalesCode(raw?: string): boolean {
  return /^\d{3}$/.test((raw || '').trim());
}

/**
 * Builds the consolidated "For Checking SLMN" 3-digit Sales Code registry by combining:
 * 1. Historical & Master Google Sheet registry (239 codes across Update-HR + Database)
 * 2. Live Firestore staffDirectory (Active + Resigned)
 * 3. Active/Completed Firestore staffRequests (non-cancelled)
 */
export function buildUsedSalesCodeRegistry(
  staffDirectory: StaffMember[],
  staffRequests: StaffRequest[]
): Map<string, UsedSalesCodeRecord[]> {
  const map = new Map<string, UsedSalesCodeRecord[]>();

  const pushRecord = (code: string, rec: UsedSalesCodeRecord) => {
    const existing = map.get(code) || [];
    const dedupIdx = existing.findIndex(
      (item) =>
        (rec.employeeCode &&
          item.employeeCode &&
          rec.employeeCode.toUpperCase() === item.employeeCode.toUpperCase()) ||
        (rec.staffId && item.staffId === rec.staffId) ||
        (rec.requestId && item.requestId === rec.requestId)
    );
    if (dedupIdx >= 0) {
      // Upgrade with live record metadata when available
      existing[dedupIdx] = {
        ...existing[dedupIdx],
        ...rec,
        nameTh: rec.nameTh || existing[dedupIdx].nameTh,
        employeeCode: rec.employeeCode || existing[dedupIdx].employeeCode,
      };
    } else {
      existing.push(rec);
    }
    map.set(code, existing);
  };

  // 1. Master historical baseline ("For Checking SLMN")
  for (const entry of HISTORICAL_SALES_CODE_ENTRIES) {
    if (!isValidThreeDigitSalesCode(entry.salesCode)) continue;
    pushRecord(entry.salesCode, {
      salesCode: entry.salesCode,
      nameTh: entry.nameTh,
      nameEn: entry.nameEn,
      employeeCode: entry.employeeCode,
      branchCode: entry.branchCode,
      branchName: entry.branchName,
      position: entry.position,
      status: entry.status,
      source: 'checking_slmn',
    });
  }

  // 2. Live Staff Directory (both Active and Resigned retain historical 3-digit codes)
  for (const s of staffDirectory) {
    const code = (s.salesCode || '').trim();
    if (!isValidThreeDigitSalesCode(code)) continue;
    pushRecord(code, {
      salesCode: code,
      nameTh: s.nameTh,
      nameEn: s.nameEn || '',
      employeeCode: s.employeeCode,
      branchCode: s.costCenter || '',
      branchName: s.branchName || '',
      position: s.position || '',
      status: s.isActive ? 'Active' : 'Resigned',
      source: 'staff_directory',
      staffId: s.id,
    });
  }

  // 3. In-flight or completed Staff Requests (exclude cancelled)
  for (const req of staffRequests) {
    if (req.status === 'cancelled') continue;
    const code = (req.salesCode || '').trim();
    if (!isValidThreeDigitSalesCode(code)) continue;
    const reqStatus: UsedSalesCodeRecord['status'] =
      req.requestType === 'resign' && req.status === 'completed'
        ? 'Resigned'
        : req.status === 'completed'
        ? 'Active'
        : 'Reserved';
    pushRecord(code, {
      salesCode: code,
      nameTh: req.staffNameTh,
      nameEn: req.staffNameEn || '',
      employeeCode: req.employeeCode,
      branchCode: req.targetCostCenter || '',
      branchName: req.targetBranchName || '',
      position: req.position || '',
      status: reqStatus,
      source: 'staff_request',
      staffId: req.staffId || undefined,
      requestId: req.id,
      requestNo: req.requestNo,
    });
  }

  return map;
}

/**
 * Checks whether a 3-digit Sales Code collides with another employee/historical code.
 * Ignores records belonging to the same employeeCode / staffId / requestId so edits, transfers,
 * and resignations for an existing salesperson do not trigger false duplicates.
 */
export function checkDuplicateSalesCode(
  rawCode: string,
  registry: Map<string, UsedSalesCodeRecord[]>,
  options?: {
    excludeStaffId?: string;
    excludeRequestId?: string;
    excludeEmployeeCode?: string;
  }
): SalesCodeCheckResult {
  const normalizedCode = (rawCode || '').trim().toUpperCase();
  const isValidFormat = isValidThreeDigitSalesCode(normalizedCode);

  if (!isValidFormat) {
    return {
      normalizedCode,
      isValidFormat: false,
      isDuplicate: false,
      conflicts: [],
    };
  }

  const records = registry.get(normalizedCode) || [];
  const exEmp = (options?.excludeEmployeeCode || '').trim().toUpperCase();
  const exStaff = (options?.excludeStaffId || '').trim();
  const exReq = (options?.excludeRequestId || '').trim();

  const conflicts = records.filter((rec) => {
    if (exStaff && rec.staffId && rec.staffId === exStaff) return false;
    if (exReq && rec.requestId && rec.requestId === exReq) return false;
    if (exEmp && rec.employeeCode && rec.employeeCode.trim().toUpperCase() === exEmp) return false;
    return true;
  });

  return {
    normalizedCode,
    isValidFormat: true,
    isDuplicate: conflicts.length > 0,
    conflicts,
    primaryConflict: conflicts[0],
  };
}

/**
 * Auto-runs the next non-duplicate 3-digit Sales Code in range 100..999.
 * Default strategy ('next_sequential') starts right after recent Newbie series (592 -> 593+)
 * and automatically skips every used/resigned/reserved code.
 */
export function getNextAvailableSalesCode(
  registry: Map<string, UsedSalesCodeRecord[]>,
  options?: {
    strategy?: 'next_sequential' | 'lowest_gap';
    baseStart?: number;
    extraReservedCodes?: string[];
  }
): string {
  const strategy = options?.strategy || 'next_sequential';
  const extraSet = new Set(
    (options?.extraReservedCodes || [])
      .map((c) => (c || '').trim())
      .filter((c) => isValidThreeDigitSalesCode(c))
  );

  const isFree = (num: number): boolean => {
    const code = String(num).padStart(3, '0');
    return !registry.has(code) && !extraSet.has(code);
  };

  if (strategy === 'lowest_gap') {
    for (let n = 100; n <= 999; n += 1) {
      if (isFree(n)) return String(n).padStart(3, '0');
    }
    return '';
  }

  const start = Math.max(100, Math.min(999, options?.baseStart ?? DEFAULT_SEQUENTIAL_START));
  for (let n = start; n <= 999; n += 1) {
    if (isFree(n)) return String(n).padStart(3, '0');
  }
  for (let n = 100; n < start; n += 1) {
    if (isFree(n)) return String(n).padStart(3, '0');
  }
  return '';
}

export function getSalesCodePoolStats(
  registry: Map<string, UsedSalesCodeRecord[]>
): SalesCodePoolStats {
  let activeCount = 0;
  let resignedOrHistoricalCount = 0;
  let reservedInFlightCount = 0;

  registry.forEach((records) => {
    const hasActive = records.some((r) => r.status === 'Active');
    const hasReserved = records.some((r) => r.status === 'Reserved');
    if (hasActive) activeCount += 1;
    else if (hasReserved) reservedInFlightCount += 1;
    else resignedOrHistoricalCount += 1;
  });

  const usedCount = registry.size;
  return {
    totalSlots: 900,
    usedCount,
    activeCount,
    resignedOrHistoricalCount,
    reservedInFlightCount,
    availableCount: Math.max(0, 900 - usedCount),
    nextSequentialCode: getNextAvailableSalesCode(registry, { strategy: 'next_sequential' }),
    lowestGapCode: getNextAvailableSalesCode(registry, { strategy: 'lowest_gap' }),
  };
}

export function getAvailableThreeDigitCodes(
  registry: Map<string, UsedSalesCodeRecord[]>
): string[] {
  const result: string[] = [];
  for (let n = 100; n <= 999; n += 1) {
    const code = String(n).padStart(3, '0');
    if (!registry.has(code)) result.push(code);
  }
  return result;
}

const THAI_SHORT_MONTHS: Record<string, string> = {
  'ม.ค.': '01',
  'ก.พ.': '02',
  'มี.ค.': '03',
  'เม.ย.': '04',
  'พ.ค.': '05',
  'มิ.ย.': '06',
  'ก.ค.': '07',
  'ส.ค.': '08',
  'ก.ย.': '09',
  'ต.ค.': '10',
  'พ.ย.': '11',
  'ธ.ค.': '12',
};

const EN_SHORT_MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseSheetEnDate(raw: string): string {
  const m = (raw || '').trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) {
    if (/^\d{4}-\d{2}-\d{2}$/.test((raw || '').trim())) return raw.trim();
    return new Date().toISOString().slice(0, 10);
  }
  const mon = EN_SHORT_MONTHS[m[2].toLowerCase()] || '01';
  return `${m[3]}-${mon}-${m[1].padStart(2, '0')}`;
}

function parseSheetThaiDate(raw: string, fallbackIso: string): string {
  const clean = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const m = clean.match(/^(\d{1,2})\s+([^\s]+)\s+(\d{2,4})$/);
  if (!m) return fallbackIso;
  const mon = THAI_SHORT_MONTHS[m[2]];
  if (!mon) return fallbackIso;
  let yr = parseInt(m[3], 10);
  if (yr < 100) yr += 2000;
  if (yr > 2400) yr -= 543;
  return `${yr}-${mon}-${m[1].padStart(2, '0')}`;
}

function addIsoDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Parses an exported CSV from Google Sheet "Parts Salesman Update-HR"
 * so HR/Admin can upload refreshed snapshots directly inside Settings.
 */
export function parsePartsSalesmanUpdateCsv(csvText: string): HrUpdateSheetSeed[] {
  const lines = csvText.split(/\r?\n/);
  const headerIdx = lines.findIndex((l) => l.includes('Update Date') && l.includes('Name (Thai)'));
  const startIdx = headerIdx >= 0 ? headerIdx + 1 : 0;

  const branchByStoreNo = new Map(
    CSV_BRANCH_SEEDS.filter((b) => b.id !== 'branch-02fi' && b.id !== 'branch-02pa').map((b) => [
      b.storeNo,
      b,
    ])
  );
  const fallbackBranch = branchByStoreNo.get('10') || CSV_BRANCH_SEEDS[0];

  const rows: HrUpdateSheetSeed[] = [];
  let seq = 0;

  for (let i = startIdx; i < lines.length; i += 1) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    const cols = rawLine
      .split(',')
      .map((x) => (x || '').replace(/\u00A0/g, ' ').replace(/[\u200B\uFEFF\u0E3A]/g, '').trim());

    const rawStatus = cols[2] || '';
    const rawNameTh = (cols[5] || '').replace(/^[\u0E3A\s]+/, '').trim();
    if (!rawStatus && !rawNameTh) continue;

    seq += 1;
    const padSeq = String(seq).padStart(3, '0');
    const sheetRowNo = parseInt(cols[0], 10) || seq;
    const updateDate = parseSheetEnDate(cols[1] || '');
    const probationStatus = cols[3] || '';
    const empCode =
      (cols[4] || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || `SHEET-${padSeq}`;
    const nameTh = (rawNameTh || 'ไม่ระบุชื่อ').slice(0, 120);
    const nameEn = (cols[6] || '').slice(0, 120);
    const email = (cols[7] || '')
      .toLowerCase()
      .replace('@meteocat.com', '@metrocat.com')
      .slice(0, 160);
    const salesCodeRaw = (cols[8] || '').trim();
    const salesCode = isValidThreeDigitSalesCode(salesCodeRaw) ? salesCodeRaw : '';
    const phone = cols[9] && cols[9] !== '-' ? cols[9].slice(0, 32) : '';
    const posGrade = cols[11] || '';
    const position = (cols[10] || posGrade || 'PSSR').slice(0, 80);
    const branchNameRaw = cols[12] || '';
    let branchCode = (cols[13] || '').trim();
    if (!branchCode && branchNameRaw.includes('มหาชัย')) branchCode = '22';
    const branch = branchByStoreNo.get(branchCode || '10') || fallbackBranch;

    const effectiveDate = parseSheetThaiDate(cols[15] || '', updateDate);
    const noteType = cols[16] && cols[16] !== '-' ? cols[16] : '';
    const noteBody = cols[17] || '';
    const remark = cols[18] || '';
    const finalStatus = cols[19] || '';

    let requestType: StaffRequestType = 'info_update';
    if (rawStatus === 'Newbie') requestType = 'new_hire';
    else if (rawStatus === 'Transfer') requestType = 'transfer';
    else if (rawStatus === 'Resigned') requestType = 'resign';

    const isCompleted = remark === 'Completed' || finalStatus === 'Completed';
    const isUrgent = /urgent/i.test(noteBody) || /urgent/i.test(probationStatus);
    const slaDueDate = addIsoDays(effectiveDate, isUrgent ? 1 : 2);
    const requestedAccounts: AccountChecklistKey[] = [...DEFAULT_ACCOUNTS_BY_TYPE[requestType]];
    const completedAccounts: AccountChecklistKey[] = isCompleted ? [...requestedAccounts] : [];
    const updateMs = Date.parse(`${updateDate}T09:00:00+07:00`) || Date.now();

    const hrNoteParts: string[] = [];
    if (rawStatus === 'Promote' || rawStatus === 'Demote') {
      hrNoteParts.push(`[${rawStatus}]${posGrade ? ` เกรดตำแหน่ง ${posGrade}` : ''}`);
    } else if (posGrade) {
      hrNoteParts.push(`ระดับตำแหน่ง: ${posGrade}`);
    }
    if (probationStatus) hrNoteParts.push(`สถานะทดลองงาน: ${probationStatus}`);
    if (noteType) hrNoteParts.push(`${noteType}${noteBody ? `: ${noteBody}` : ''}`);
    else if (noteBody) hrNoteParts.push(noteBody);
    hrNoteParts.push(`นำเข้าจาก Google Sheet: Parts Salesman Update-HR (No.${sheetRowNo})`);

    rows.push({
      docId: `sheet-hr-${padSeq}`,
      requestNo: `MC-SHEET-${padSeq}`,
      sheetRowNo,
      requestType,
      rawSheetStatus: rawStatus || 'Newbie',
      probationStatus,
      priority: isUrgent ? 'urgent' : 'normal',
      updateDate,
      effectiveDate,
      slaDueDate,
      employeeCode: empCode,
      salesCode,
      staffNameTh: nameTh.length >= 2 ? nameTh : `${nameTh} (HR)`,
      staffNameEn: nameEn,
      phone,
      position,
      corporateEmail: email,
      targetBranchId: branch.id,
      targetBranchName: branch.name,
      targetCostCenter: branch.costCenter,
      targetRegion: branch.region,
      requestedAccounts,
      completedAccounts,
      status: isCompleted ? 'completed' : 'pending_sa',
      hrNote: hrNoteParts.join(' · ').slice(0, 950),
      saNote: isCompleted
        ? `ดำเนินการแล้วตาม Sheet (No.${sheetRowNo}${salesCode ? ` · รหัสขาย ${salesCode}` : ''})`
        : '',
      saActionByName: isCompleted ? 'Parts MKT SA (Google Sheet)' : '',
      acceptedAtMs: isCompleted ? updateMs : 0,
      completedAtMs: isCompleted ? updateMs : 0,
    });
  }

  if (rows.length === 0) {
    throw new Error('ไม่พบข้อมูลแถวพนักงานในไฟล์ CSV ตามรูปแบบ Parts Salesman Update-HR');
  }

  return rows;
}
