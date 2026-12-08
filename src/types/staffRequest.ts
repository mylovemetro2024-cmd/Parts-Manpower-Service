import type { Timestamp } from 'firebase/firestore';
import type { UserRole } from './expense';

export type StaffRequestType = 'new_hire' | 'transfer' | 'resign' | 'info_update';

export type StaffRequestStatus =
  | 'pending_sa'
  | 'in_progress'
  | 'rework_hr'
  | 'completed'
  | 'cancelled';

export type StaffRequestPriority = 'normal' | 'urgent';

export type AccountChecklistKey =
  | 'sales_code'
  | 'company_email'
  | 'erp_dms'
  | 'crm_mobile'
  | 'expense_portal'
  | 'master_roster';

export type StaffRequestAuditAction =
  | 'submitted'
  | 'resubmitted'
  | 'sa_accepted'
  | 'sa_progress_saved'
  | 'sa_rework'
  | 'sa_completed'
  | 'cancelled'
  | 'admin_updated';

export interface StaffRequest {
  id: string;
  requestNo: string;
  requestType: StaffRequestType;
  priority: StaffRequestPriority;
  effectiveDate: string; // YYYY-MM-DD
  slaDueDate: string; // YYYY-MM-DD
  staffId: string;
  employeeCode: string;
  salesCode: string;
  staffNameTh: string;
  staffNameEn: string;
  phone?: string;
  position: string;
  previousPosition?: string;
  corporateEmail: string;
  fromBranchId: string;
  fromBranchName: string;
  fromCostCenter?: string;
  fromRegion?: string;
  targetBranchId: string;
  targetBranchName: string;
  targetCostCenter?: string;
  targetRegion?: string;
  requestedAccounts: AccountChecklistKey[];
  completedAccounts: AccountChecklistKey[];
  accountRefNote: string;
  status: StaffRequestStatus;
  hrNote: string;
  saNote: string;
  reworkReason: string;
  attachmentCount: number;
  submittedByUid: string;
  submittedByName: string;
  submittedByEmail?: string;
  hrSignatureDataUrl?: string;
  saAssignedUid: string;
  saAssignedName: string;
  saActionByName: string;
  saSignatureDataUrl?: string;
  acceptedAtMs: number;
  completedAtMs: number;
  staffSynced: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StaffRequestAttachment {
  id: string;
  requestId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataUrl: string;
  fileSizeBytes: number;
  uploadedByUid: string;
  createdAt: Timestamp | null;
}

export interface StaffRequestAuditLog {
  id: string;
  requestId: string;
  action: StaffRequestAuditAction;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  note: string;
  createdAt: Timestamp | null;
}

export const STAFF_REQ_LIMITS = {
  EMPLOYEE_CODE_MAX: 24,
  SALES_CODE_MAX: 24,
  NAME_MAX: 120,
  PHONE_MAX: 32,
  POSITION_MAX: 80,
  EMAIL_MAX: 160,
  ACCOUNT_REF_MAX: 300,
  NOTE_MAX: 1000,
  REWORK_REASON_MAX: 500,
  MAX_ATTACHMENTS: 5,
  MAX_CHECKLIST_ITEMS: 12,
} as const;

export const REQUEST_TYPE_META: Record<
  StaffRequestType,
  {
    label: string;
    shortLabel: string;
    description: string;
    accentText: string;
    accentBg: string;
    accentBorder: string;
    chartColor: string;
  }
> = {
  new_hire: {
    label: 'พนักงานใหม่ (New Hire)',
    shortLabel: 'พนักงานใหม่',
    description: 'สร้างรหัสขาย (Sales Code) และขอเปิด Account ระบบงานต่างๆ',
    accentText: 'text-emerald-800 dark:text-emerald-300',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    accentBorder: 'border-emerald-200 dark:border-emerald-800',
    chartColor: '#10B981',
  },
  transfer: {
    label: 'โอนย้ายสาขา / ปรับตำแหน่ง',
    shortLabel: 'โอนย้ายสาขา',
    description: 'ย้าย Cost Center สาขา หรือปรับเปลี่ยนบทบาทและสิทธิ์การเข้าถึง',
    accentText: 'text-sky-800 dark:text-sky-300',
    accentBg: 'bg-sky-50 dark:bg-sky-950/40',
    accentBorder: 'border-sky-200 dark:border-sky-800',
    chartColor: '#0284C7',
  },
  resign: {
    label: 'ลาออก / พ้นสภาพ (Resign)',
    shortLabel: 'ลาออก / ปิดสิทธิ์',
    description: 'ปรับสถานะพนักงานเป็นลาออก และปิดใช้งานรหัสขาย / Account ทั้งหมด',
    accentText: 'text-red-800 dark:text-red-400',
    accentBg: 'bg-red-50 dark:bg-red-950/40',
    accentBorder: 'border-red-200 dark:border-red-800',
    chartColor: '#EF4444',
  },
  info_update: {
    label: 'ปรับปรุงข้อมูล / ขอสิทธิ์เพิ่ม',
    shortLabel: 'ปรับปรุงข้อมูล',
    description: 'แก้ไขอีเมล ชื่อ ตำแหน่ง รหัสขาย หรือขอเปิด Account เพิ่มเติม',
    accentText: 'text-amber-800 dark:text-amber-300',
    accentBg: 'bg-amber-50 dark:bg-amber-950/40',
    accentBorder: 'border-amber-200 dark:border-amber-800',
    chartColor: '#F59E0B',
  },
};

export const REQUEST_STATUS_META: Record<
  StaffRequestStatus,
  {
    label: string;
    shortLabel: string;
    dotColor: string;
    textColor: string;
    bgColor: string;
    borderColor: string;
  }
> = {
  pending_sa: {
    label: 'รอ Parts MKT SA รับเรื่อง',
    shortLabel: 'รอ SA รับเรื่อง',
    dotColor: 'bg-amber-500',
    textColor: 'text-amber-800 dark:text-amber-300',
    bgColor: 'bg-amber-50 dark:bg-amber-950/40',
    borderColor: 'border-amber-200 dark:border-amber-800',
  },
  in_progress: {
    label: 'Parts MKT SA กำลังดำเนินการ',
    shortLabel: 'กำลังดำเนินการ',
    dotColor: 'bg-sky-600',
    textColor: 'text-sky-900 dark:text-sky-300',
    bgColor: 'bg-sky-50 dark:bg-sky-950/40',
    borderColor: 'border-sky-200 dark:border-sky-800',
  },
  rework_hr: {
    label: 'ตีกลับ HR แก้ไขข้อมูล (Rework)',
    shortLabel: 'ตีกลับ HR',
    dotColor: 'bg-orange-600',
    textColor: 'text-orange-800 dark:text-orange-300',
    bgColor: 'bg-orange-50 dark:bg-orange-950/40',
    borderColor: 'border-orange-200 dark:border-orange-800',
  },
  completed: {
    label: 'ดำเนินการเสร็จสิ้น (Complete)',
    shortLabel: 'เสร็จสิ้นแล้ว',
    dotColor: 'bg-emerald-600',
    textColor: 'text-emerald-900 dark:text-emerald-300',
    bgColor: 'bg-emerald-50 dark:bg-emerald-950/40',
    borderColor: 'border-emerald-200 dark:border-emerald-800',
  },
  cancelled: {
    label: 'ยกเลิกคำขอ',
    shortLabel: 'ยกเลิก',
    dotColor: 'bg-neutral-500',
    textColor: 'text-neutral-700 dark:text-neutral-400',
    bgColor: 'bg-neutral-100 dark:bg-neutral-800',
    borderColor: 'border-neutral-300 dark:border-neutral-700',
  },
};

export const ACCOUNT_CHECKLIST_META: Record<
  AccountChecklistKey,
  {
    key: AccountChecklistKey;
    label: string;
    actionHintByType: Record<StaffRequestType, string>;
  }
> = {
  sales_code: {
    key: 'sales_code',
    label: 'รหัสพนักงานขาย (Sales Code)',
    actionHintByType: {
      new_hire: 'สร้างรหัสขายใหม่',
      transfer: 'อัปเดตรหัสขาย/พื้นที่',
      resign: 'ปิดใช้งานรหัสขาย',
      info_update: 'ปรับปรุงข้อมูลรหัสขาย',
    },
  },
  company_email: {
    key: 'company_email',
    label: 'อีเมลบริษัท (@metrocat.com)',
    actionHintByType: {
      new_hire: 'เปิดบัญชีอีเมลใหม่',
      transfer: 'อัปเดตกลุ่มสาขาอีเมล',
      resign: 'ระงับ/ปิดบัญชีอีเมล',
      info_update: 'ปรับปรุงบัญชีอีเมล',
    },
  },
  erp_dms: {
    key: 'erp_dms',
    label: 'ระบบ ERP / DMS (SAP / DBS)',
    actionHintByType: {
      new_hire: 'สร้าง User และกำหนด Cost Center',
      transfer: 'ย้าย Cost Center สาขาใน ERP',
      resign: 'ยกเลิกสิทธิ์เข้าใช้งาน ERP/DMS',
      info_update: 'ปรับปรุงสิทธิ์ ERP/DMS',
    },
  },
  crm_mobile: {
    key: 'crm_mobile',
    label: 'ระบบ CRM / Sales App',
    actionHintByType: {
      new_hire: 'เปิดสิทธิ์เข้าใช้ CRM และกำหนดเขตขาย',
      transfer: 'โอนย้ายลูกค้า/เขตขายใน CRM',
      resign: 'ระงับบัญชีและโอนลูกค้าคืนสาขา',
      info_update: 'อัปเดตสิทธิ์ CRM',
    },
  },
  expense_portal: {
    key: 'expense_portal',
    label: 'ระบบจัดการค่าใช้จ่ายสาขา',
    actionHintByType: {
      new_hire: 'เปิดสิทธิ์และผูกสาขาประจำ',
      transfer: 'ย้ายสาขาประจำในระบบเบิกจ่าย',
      resign: 'ปิดสิทธิ์การยื่นเบิกค่าใช้จ่าย',
      info_update: 'อัปเดตสาขา/บทบาทระบบเบิกจ่าย',
    },
  },
  master_roster: {
    key: 'master_roster',
    label: 'ทำเนียบพนักงานขายกลาง (Master Roster)',
    actionHintByType: {
      new_hire: 'เพิ่มรายชื่อเข้าทำเนียบขายกลาง',
      transfer: 'อัปเดตสาขา/ตำแหน่งในทำเนียบ',
      resign: 'ปรับสถานะเป็น "ลาออกแล้ว"',
      info_update: 'ซิงค์ข้อมูลทำเนียบขายกลาง',
    },
  },
};

export const ALL_ACCOUNT_CHECKLIST_KEYS: AccountChecklistKey[] = [
  'sales_code',
  'company_email',
  'erp_dms',
  'crm_mobile',
  'expense_portal',
  'master_roster',
];

export const DEFAULT_ACCOUNTS_BY_TYPE: Record<StaffRequestType, AccountChecklistKey[]> = {
  new_hire: ['sales_code', 'company_email', 'erp_dms', 'crm_mobile', 'expense_portal', 'master_roster'],
  transfer: ['sales_code', 'erp_dms', 'crm_mobile', 'expense_portal', 'master_roster'],
  resign: ['sales_code', 'company_email', 'erp_dms', 'crm_mobile', 'expense_portal', 'master_roster'],
  info_update: ['sales_code', 'master_roster'],
};

export const REQUEST_AUDIT_LABELS: Record<StaffRequestAuditAction, string> = {
  submitted: 'HR ส่งคำขอเข้าระบบกลาง',
  resubmitted: 'HR แก้ไขข้อมูลและส่งเรื่องซ้ำ',
  sa_accepted: 'Parts MKT SA กดรับเรื่องเข้าคิวงาน',
  sa_progress_saved: 'Parts MKT SA อัปเดตความคืบหน้ารหัสขาย / Account',
  sa_rework: 'Parts MKT SA ตีกลับให้ HR ตรวจสอบแก้ไข',
  sa_completed: 'Parts MKT SA ดำเนินการเสร็จสิ้น & ซิงค์ทำเนียบพนักงาน',
  cancelled: 'ยกเลิกคำขอ',
  admin_updated: 'ผู้ดูแลระบบแก้ไขข้อมูลคำขอ',
};

export function isTerminalStaffRequestStatus(status: StaffRequestStatus): boolean {
  return status === 'completed' || status === 'cancelled';
}

export function computeDefaultSlaDate(effectiveDateIso: string, priority: StaffRequestPriority): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(effectiveDateIso)
    ? new Date(`${effectiveDateIso}T00:00:00`)
    : new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // SLA target is either 1 day (urgent) or 2 days (normal) before effective date, or +1/+3 business days from today
  const target = new Date(Math.max(today.getTime(), base.getTime()));
  const offsetDays = priority === 'urgent' ? 1 : 2;
  if (base.getTime() > today.getTime()) {
    target.setDate(base.getDate() - 1);
    if (target.getTime() < today.getTime()) {
      target.setTime(today.getTime());
    }
  } else {
    target.setDate(today.getDate() + offsetDays);
  }
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface RequestSlaInfo {
  state: 'completed' | 'cancelled' | 'overdue' | 'due_soon' | 'on_track';
  label: string;
  daysDelta: number;
}

export function getRequestSlaInfo(req: Pick<StaffRequest, 'status' | 'slaDueDate' | 'effectiveDate'>): RequestSlaInfo {
  if (req.status === 'completed') {
    return { state: 'completed', label: 'เสร็จสิ้นตามกำหนด', daysDelta: 0 };
  }
  if (req.status === 'cancelled') {
    return { state: 'cancelled', label: 'ยกเลิกแล้ว', daysDelta: 0 };
  }
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dueIso = req.slaDueDate || req.effectiveDate || todayIso;
  const todayMs = new Date(`${todayIso}T00:00:00`).getTime();
  const dueMs = new Date(`${dueIso}T00:00:00`).getTime();
  const daysDelta = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

  if (daysDelta < 0) {
    return { state: 'overdue', label: `เกินกำหนด ${Math.abs(daysDelta)} วัน`, daysDelta };
  }
  if (daysDelta === 0) {
    return { state: 'due_soon', label: 'ครบกำหนดวันนี้', daysDelta: 0 };
  }
  if (daysDelta <= 2) {
    return { state: 'due_soon', label: `ครบกำหนดใน ${daysDelta} วัน`, daysDelta };
  }
  return { state: 'on_track', label: `เหลือเวลา ${daysDelta} วัน`, daysDelta };
}

export function getChecklistProgress(req: Pick<StaffRequest, 'requestedAccounts' | 'completedAccounts'>): {
  done: number;
  total: number;
  percent: number;
} {
  const reqList = Array.isArray(req.requestedAccounts) ? req.requestedAccounts : [];
  const compSet = new Set(Array.isArray(req.completedAccounts) ? req.completedAccounts : []);
  const total = reqList.length;
  if (total === 0) return { done: 0, total: 0, percent: 100 };
  const done = reqList.filter((k) => compSet.has(k)).length;
  return { done, total, percent: Math.round((done / total) * 100) };
}
