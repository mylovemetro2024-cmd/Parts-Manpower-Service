import type { Timestamp } from 'firebase/firestore';
import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_COLLECTION_LABELS,
  ActivityLog,
  Branch,
  ExpenseClaim,
  FIELD_ACTIVITY_LABELS,
  LoginLog,
  MAIN_CATEGORY_LABELS,
  ROLE_META,
  STATUS_META,
  VEHICLE_TYPE_LABELS,
} from '../types/expense';
import {
  ACCOUNT_CHECKLIST_META,
  getChecklistProgress,
  getRequestSlaInfo,
  REQUEST_STATUS_META,
  REQUEST_TYPE_META,
  StaffRequest,
} from '../types/staffRequest';

export const REGION_THAI_LABELS: Record<string, string> = {
  HQ: 'HQ (สำนักงานใหญ่)',
  Central: 'Central (ภาคกลาง)',
  East: 'East (ภาคตะวันออก)',
  North: 'North (ภาคเหนือ)',
  'Upper NE': 'Upper NE (อีสานบน)',
  'Lower NE': 'Lower NE (อีสานล่าง)',
  West: 'West (ภาคตะวันตก)',
  South: 'South (ภาคใต้)',
};

export function formatRegionLabel(region?: string): string {
  const clean = (region || '').trim();
  if (!clean) return 'ไม่ระบุภาค';
  return REGION_THAI_LABELS[clean] || clean;
}

export function resolveExpenseRegion(
  expense: Pick<ExpenseClaim, 'region' | 'branchId'>,
  branches: Branch[]
): string {
  if (expense.region && expense.region.trim()) {
    return expense.region.trim();
  }
  const branch = branches.find((b) => b.id === expense.branchId);
  if (branch?.region && branch.region.trim()) {
    return branch.region.trim();
  }
  return 'ไม่ระบุภาค';
}

export function resolveStaffRequestRegion(
  req: Pick<StaffRequest, 'targetRegion' | 'targetBranchId'>,
  branches: Branch[]
): string {
  if (req.targetRegion && req.targetRegion.trim()) {
    return req.targetRegion.trim();
  }
  const branch = branches.find((b) => b.id === req.targetBranchId);
  if (branch?.region && branch.region.trim()) {
    return branch.region.trim();
  }
  return 'ไม่ระบุภาค';
}

export function formatTHB(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `฿${new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

export function formatTHBCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `฿${new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe)}`;
}

export function formatThaiDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatThaiMonthLabel(yearMonth: string): string {
  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) return yearMonth;
  const [y, m] = yearMonth.split('-').map(Number);
  const date = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: 'long',
  }).format(date);
}

export function formatThaiDateTime(ts: Timestamp | Date | number | null | undefined): string {
  if (!ts) return 'กำลังบันทึก...';
  const date =
    ts instanceof Date
      ? ts
      : typeof ts === 'number'
      ? new Date(ts)
      : ts.toDate();
  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatExpenseDateKey(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const ceYear2 = String(date.getFullYear()).slice(-2);
  return `${day}${month}${ceYear2}`;
}

export function generateExpenseNumber(seq = 1, date: Date = new Date()): string {
  const dateKey = formatExpenseDateKey(date);
  const running = String(Math.max(1, Math.floor(seq))).padStart(3, '0');
  return `MC-PSE-${dateKey}-${running}`;
}

export function generateStaffRequestNumber(seq = 1, date: Date = new Date()): string {
  const dateKey = formatExpenseDateKey(date);
  const running = String(Math.max(1, Math.floor(seq))).padStart(3, '0');
  return `MC-SR-${dateKey}-${running}`;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportExpensesToCSV(
  expenses: ExpenseClaim[],
  filenamePrefix = 'METRO-CAT-Expenses',
  branches: Branch[] = []
) {
  const headers = [
    'เลขที่เอกสาร',
    'วันที่ค่าใช้จ่าย',
    'ภาค',
    'Cost Center',
    'สาขา',
    'หมวดหมู่หลัก',
    'หมวดหมู่ย่อย',
    'กิจกรรมนอกสถานที่',
    'รหัสลูกค้า',
    'ชื่อลูกค้า',
    'ประเภทรถ',
    'ทะเบียนรถ',
    'ระยะทางไป-กลับ (กม.)',
    'รายละเอียด',
    'จำนวนเงิน (บาท)',
    'สถานะ',
    'รหัสพนักงานผู้ขอเบิก',
    'รหัสขาย',
    'ตำแหน่ง',
    'ชื่อผู้ขอเบิก',
    'ผู้บันทึกเข้าระบบ',
    'ผู้ตรวจสอบ (หัวหน้างาน)',
    'ข้อเสนอแนะหัวหน้างาน',
    'ผู้อนุมัติจ่าย (ส่วนกลาง)',
    'ข้อเสนอแนะส่วนกลาง',
    'เลขที่อ้างอิงการโอน',
    'เหตุผลการตีกลับ',
  ];

  const rows = expenses.map((item) => [
    item.expenseNo,
    item.expenseDate,
    resolveExpenseRegion(item, branches),
    item.costCenter || '-',
    item.branchName,
    MAIN_CATEGORY_LABELS[item.mainCategory],
    item.subCategory,
    item.fieldActivityType ? FIELD_ACTIVITY_LABELS[item.fieldActivityType] : '-',
    item.customerCode || '-',
    item.customerName || '-',
    item.vehicleType ? VEHICLE_TYPE_LABELS[item.vehicleType] : '-',
    item.licensePlate || '-',
    item.roundTripKm && item.roundTripKm > 0 ? item.roundTripKm.toFixed(1) : '-',
    item.description,
    item.amount.toFixed(2),
    STATUS_META[item.status].label,
    item.requesterEmployeeCode || '-',
    item.requesterSalesCode || '-',
    item.requesterPosition || '-',
    item.requesterName || item.submittedByName,
    item.submittedByName,
    item.supervisorActionByName || '-',
    item.supervisorNote || '-',
    item.hqActionByName || '-',
    item.hqNote || '-',
    item.paymentRef || '-',
    item.rejectionReason || '-',
  ]);

  downloadCsvWithBom(headers, rows, `${filenamePrefix}-${getTodayIsoDate()}.csv`);
}

function downloadCsvWithBom(
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string
) {
  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatTimestampForCsv(ts: Timestamp | null | undefined): { dateIso: string; dateTimeTh: string } {
  if (!ts) {
    return { dateIso: '-', dateTimeTh: '-' };
  }
  const d = ts.toDate();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return {
    dateIso: `${y}-${m}-${day} ${hh}:${mm}:${ss}`,
    dateTimeTh: new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d),
  };
}

export function exportActivityLogsToCSV(
  logs: ActivityLog[],
  filenamePrefix = 'METRO-CAT-System-Logs'
) {
  const headers = [
    'รหัส Log',
    'วัน-เวลา (ไทย)',
    'วัน-เวลา (ISO สำหรับเรียงใน Excel)',
    'ประเภทกิจกรรม',
    'หมวดข้อมูล',
    'เลขอ้างอิง / รหัสเอกสาร',
    'รหัสข้อมูล (Doc ID)',
    'ชื่อผู้ดำเนินการ',
    'อีเมลผู้ดำเนินการ',
    'บทบาทสิทธิ์',
    'ภาค',
    'สาขา / Cost Center',
    'จำนวนเงิน (บาท)',
    'สถานะ / ผลลัพธ์',
    'รายละเอียดเพิ่มเติม',
  ];

  const rows = logs.map((item) => {
    const formattedTs = formatTimestampForCsv(item.createdAt);
    return [
      item.id,
      formattedTs.dateTimeTh,
      formattedTs.dateIso,
      ACTIVITY_ACTION_LABELS[item.actionType] || item.actionType,
      ACTIVITY_COLLECTION_LABELS[item.targetCollection] || item.targetCollection,
      item.targetRef || '-',
      item.targetId,
      item.actorName,
      item.actorEmail || '-',
      ROLE_META[item.actorRole]?.label || item.actorRole,
      item.region || '-',
      item.branchName || (item.branchId === 'ALL' ? 'ทุกสาขา (ส่วนกลาง)' : item.branchId || '-'),
      item.amount > 0 ? item.amount.toFixed(2) : '-',
      item.status || '-',
      item.details || '-',
    ];
  });

  downloadCsvWithBom(headers, rows, `${filenamePrefix}-${getTodayIsoDate()}.csv`);
}

export function exportLoginLogsToCSV(
  logs: LoginLog[],
  branches: Branch[] = [],
  filenamePrefix = 'METRO-CAT-Login-Logs'
) {
  const headers = [
    'รหัส Log',
    'วัน-เวลาเข้าสู่ระบบ (ไทย)',
    'วัน-เวลา (ISO สำหรับเรียงใน Excel)',
    'ชื่อผู้ใช้งาน',
    'อีเมลบริษัท / บัญชี',
    'บทบาทสิทธิ์',
    'รหัสสาขา',
    'ชื่อสาขา',
  ];

  const rows = logs.map((log) => {
    const formattedTs = formatTimestampForCsv(log.loginAt);
    const branchObj = branches.find((b) => b.id === log.branchId);
    const branchLabel =
      log.branchId === 'ALL'
        ? 'ทุกสาขา (ส่วนกลาง)'
        : branchObj
        ? `${branchObj.code} · ${branchObj.name}`
        : log.branchId || 'ยังไม่ระบุสาขา';
    return [
      log.id,
      formattedTs.dateTimeTh,
      formattedTs.dateIso,
      log.displayName,
      log.email,
      ROLE_META[log.role]?.label || log.role,
      log.branchId || '-',
      branchLabel,
    ];
  });

  downloadCsvWithBom(headers, rows, `${filenamePrefix}-${getTodayIsoDate()}.csv`);
}

export function exportStaffRequestsToCSV(
  requests: StaffRequest[],
  filenamePrefix = 'METRO-CAT-Staff-Requests',
  branches: Branch[] = []
) {
  const headers = [
    'เลขที่คำขอ',
    'ประเภทคำขอ',
    'ระดับความเร่งด่วน',
    'สถานะล่าสุด',
    'SLA',
    'วันที่มีผล',
    'กำหนดแล้วเสร็จ (SLA)',
    'รหัสพนักงาน',
    'รหัสขาย (Sales Code)',
    'ชื่อ-นามสกุล (ไทย)',
    'ชื่อ-นามสกุล (อังกฤษ)',
    'ตำแหน่ง',
    'อีเมลบริษัท',
    'สาขาต้นทาง',
    'ภาคเป้าหมาย',
    'Cost Center เป้าหมาย',
    'สาขาเป้าหมาย',
    'ความคืบหน้า Account',
    'รายการ Account ที่ขอ',
    'รายการ Account ที่เสร็จแล้ว',
    'หมายเลขอ้างอิง IT / Account',
    'ผู้แจ้งเรื่อง (HR)',
    'ผู้ดำเนินการ (Parts MKT SA)',
    'หมายเหตุ HR',
    'บันทึก Parts MKT SA',
    'เหตุผลตีกลับ / ยกเลิก',
  ];

  const rows = requests.map((req) => {
    const progress = getChecklistProgress(req);
    const sla = getRequestSlaInfo(req);
    const reqListLabel = req.requestedAccounts
      .map((k) => ACCOUNT_CHECKLIST_META[k]?.label || k)
      .join(' | ');
    const compListLabel = req.completedAccounts
      .map((k) => ACCOUNT_CHECKLIST_META[k]?.label || k)
      .join(' | ');
    return [
      req.requestNo,
      REQUEST_TYPE_META[req.requestType]?.label || req.requestType,
      req.priority === 'urgent' ? 'เร่งด่วน' : 'ปกติ',
      REQUEST_STATUS_META[req.status]?.label || req.status,
      sla.label,
      req.effectiveDate,
      req.slaDueDate,
      req.employeeCode,
      req.salesCode || '-',
      req.staffNameTh,
      req.staffNameEn || '-',
      req.position,
      req.corporateEmail || '-',
      req.fromBranchName ? `${req.fromCostCenter ? `${req.fromCostCenter} - ` : ''}${req.fromBranchName}` : '-',
      resolveStaffRequestRegion(req, branches),
      req.targetCostCenter || '-',
      req.targetBranchName,
      `${progress.done}/${progress.total} (${progress.percent}%)`,
      reqListLabel || '-',
      compListLabel || '-',
      req.accountRefNote || '-',
      req.submittedByName,
      req.saActionByName || req.saAssignedName || '-',
      req.hrNote || '-',
      req.saNote || '-',
      req.reworkReason || '-',
    ];
  });

  downloadCsvWithBom(headers, rows, `${filenamePrefix}-${getTodayIsoDate()}.csv`);
}
