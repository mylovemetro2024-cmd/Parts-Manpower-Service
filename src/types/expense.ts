import type { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'hr'
  | 'parts_sa'
  | 'viewer'
  | 'admin'
  | 'salesperson'
  | 'supervisor'
  | 'hq_finance';

export type MainCategory = 'field_ops' | 'branch_internal';

export type ExpenseStatus =
  | 'pending_supervisor'
  | 'pending_hq'
  | 'disbursed'
  | 'rejected'
  | 'final_rejected';

export type ApprovalTierKey =
  | ''
  | 'sa_supervisor'
  | 'sa_manager'
  | 'general_manager'
  | 'managing_director';

export interface ApprovalAuthorityTier {
  key: Exclude<ApprovalTierKey, ''>;
  title: string;
  budgetLabel: string;
  minExclusive: number;
  maxInclusive: number | null;
}

export const APPROVAL_AUTHORITY_TIERS: ApprovalAuthorityTier[] = [
  {
    key: 'sa_supervisor',
    title: 'Parts Sales SA Supervisor',
    budgetLabel: 'ไม่เกิน 10,000 บาท',
    minExclusive: 0,
    maxInclusive: 10000,
  },
  {
    key: 'sa_manager',
    title: 'Parts Sales SA Manager',
    budgetLabel: 'ไม่เกิน 30,000 บาท',
    minExclusive: 10000,
    maxInclusive: 30000,
  },
  {
    key: 'general_manager',
    title: 'Parts Sales General Manager',
    budgetLabel: 'ไม่เกิน 50,000 บาท',
    minExclusive: 30000,
    maxInclusive: 50000,
  },
  {
    key: 'managing_director',
    title: 'Managing Director',
    budgetLabel: 'มากกว่า 50,000 บาท',
    minExclusive: 50000,
    maxInclusive: null,
  },
];

export function getRequiredApprovalTier(amount: number): ApprovalAuthorityTier {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  if (safe <= 10000) return APPROVAL_AUTHORITY_TIERS[0];
  if (safe <= 30000) return APPROVAL_AUTHORITY_TIERS[1];
  if (safe <= 50000) return APPROVAL_AUTHORITY_TIERS[2];
  return APPROVAL_AUTHORITY_TIERS[3];
}

export function canTierApproveAmount(
  userTier: ApprovalTierKey | undefined,
  amount: number
): boolean {
  if (!userTier) return true; // SA Admin coordinator / unrestricted approver
  const rank: Record<Exclude<ApprovalTierKey, ''>, number> = {
    sa_supervisor: 1,
    sa_manager: 2,
    general_manager: 3,
    managing_director: 4,
  };
  const required = getRequiredApprovalTier(amount);
  return rank[userTier] >= rank[required.key];
}

export function isInactiveExpenseStatus(status: ExpenseStatus): boolean {
  return status === 'rejected' || status === 'final_rejected';
}

export type AuditAction =
  | 'submitted'
  | 'resubmitted'
  | 'admin_updated'
  | 'supervisor_approved'
  | 'supervisor_rejected'
  | 'supervisor_final_rejected'
  | 'hq_disbursed'
  | 'hq_rejected'
  | 'hq_final_rejected';

export type VehicleType = '' | 'company' | 'personal';

export type FieldActivityType = '' | 'customer_visit' | 'internal_meeting';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  branchId: string;
  assignedBranchIds?: string[];
  approvalTier?: ApprovalTierKey;
  employeeCode?: string;
  salesCode?: string;
  position?: string;
  costCenter?: string;
  region?: string;
  avatarDataUrl?: string;
  signatureDataUrl?: string;
  notificationsReadAt?: Timestamp | null;
  lastLoginAt?: Timestamp | null;
  loginCount?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LoginLog {
  id: string;
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  branchId: string;
  loginAt: Timestamp | null;
}

export type ActivityActionType =
  | 'user_registered'
  | 'user_login'
  | 'expense_submitted'
  | 'expense_resubmitted'
  | 'expense_edited'
  | 'expense_deleted'
  | 'expense_supervisor_approved'
  | 'expense_supervisor_rejected'
  | 'expense_supervisor_final_rejected'
  | 'expense_hq_disbursed'
  | 'expense_hq_rejected'
  | 'expense_hq_final_rejected'
  | 'branch_created'
  | 'branch_updated'
  | 'branch_deleted'
  | 'staff_created'
  | 'staff_updated'
  | 'staff_deleted'
  | 'customer_created'
  | 'customer_updated'
  | 'customer_deleted'
  | 'user_role_updated'
  | 'master_synced'
  | 'staff_request_submitted'
  | 'staff_request_accepted'
  | 'staff_request_progress'
  | 'staff_request_rework'
  | 'staff_request_resubmitted'
  | 'staff_request_completed'
  | 'staff_request_cancelled'
  | 'staff_request_edited'
  | 'staff_request_deleted';

export type ActivityTargetCollection =
  | 'users'
  | 'expenses'
  | 'branches'
  | 'staffDirectory'
  | 'customers'
  | 'staffRequests';

export interface ActivityLog {
  id: string;
  actionType: ActivityActionType;
  targetCollection: ActivityTargetCollection;
  targetId: string;
  targetRef: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: UserRole;
  branchId: string;
  branchName: string;
  region: string;
  amount: number;
  status: string;
  details: string;
  createdAt: Timestamp | null;
}

export const COMPANY_EMAIL_DOMAIN = '@metrocat.com';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'mylovemetro2024@gmail.com';

export function isCompanyEmailAllowed(email: string | null | undefined): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  return clean === BOOTSTRAPPED_ADMIN_EMAIL || clean.endsWith(COMPANY_EMAIL_DOMAIN);
}

export function isStrictCompanyEmail(email: string | null | undefined): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  return /^[^@\s]+@metrocat\.com$/.test(clean);
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  region?: string;
  storeNo?: string;
  cc?: string;
  storeCode?: string;
  costCenter?: string;
  monthlyBudget: number;
  alertThresholdPercent: number;
  isActive: boolean;
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StaffMember {
  id: string;
  employeeCode: string;
  salesCode: string;
  nameTh: string;
  nameEn: string;
  position: string;
  suggestedRole: UserRole;
  region: string;
  branchId: string;
  branchName: string;
  storeCode: string;
  costCenter: string;
  email: string;
  status: string;
  listCheckResult: string;
  isActive: boolean;
  lastUpdate: string;
  createdByUid?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ExpenseClaim {
  id: string;
  expenseNo: string;
  expenseDate: string; // YYYY-MM-DD
  branchId: string;
  branchName: string;
  costCenter?: string;
  region?: string;
  mainCategory: MainCategory;
  subCategory: string;
  fieldActivityType?: FieldActivityType;
  customerCode?: string;
  customerName?: string;
  amount: number;
  description: string;
  status: ExpenseStatus;
  approvalTierLabel?: string;
  attachmentCount: number;
  submittedByUid: string;
  submittedByName: string;
  requesterName?: string;
  requesterEmployeeCode?: string;
  requesterSalesCode?: string;
  requesterPosition?: string;
  vehicleType?: VehicleType;
  licensePlate?: string;
  roundTripKm?: number;
  supervisorActionByName: string;
  supervisorNote?: string;
  supervisorSignatureDataUrl?: string;
  rejectionReason: string;
  hqActionByName: string;
  hqNote?: string;
  hqSignatureDataUrl?: string;
  paymentRef: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ExpenseAttachment {
  id: string;
  expenseId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataUrl: string;
  fileSizeBytes: number;
  uploadedByUid: string;
  createdAt: Timestamp | null;
}

export interface ExpenseAuditLog {
  id: string;
  expenseId: string;
  action: AuditAction;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  note: string;
  createdAt: Timestamp | null;
}

export interface PendingAttachmentDraft {
  id: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataUrl: string;
  fileSizeBytes: number;
}

export const VALIDATION_LIMITS = {
  DISPLAY_NAME_MAX: 120,
  REQUESTER_NAME_MAX: 120,
  EMPLOYEE_CODE_MAX: 24,
  POSITION_MAX: 80,
  REGION_MAX: 40,
  COST_CENTER_MAX: 24,
  LICENSE_PLATE_MAX: 40,
  CUSTOMER_CODE_MAX: 40,
  CUSTOMER_NAME_MAX: 160,
  BRANCH_CODE_MAX: 24,
  BRANCH_NAME_MAX: 120,
  DESCRIPTION_MAX: 1000,
  REJECTION_REASON_MAX: 500,
  PAYMENT_REF_MAX: 120,
  NOTE_MAX: 500,
  SUGGESTION_MAX: 500,
  AVATAR_MAX_CHARS: 120000,
  SIGNATURE_MAX_CHARS: 80000,
  ATTACHMENT_MAX_CHARS: 450000,
  MAX_ATTACHMENTS_PER_CLAIM: 5,
} as const;

export const VEHICLE_TYPE_LABELS: Record<Exclude<VehicleType, ''>, string> = {
  company: 'รถบริษัท',
  personal: 'รถส่วนตัว',
};

export const FIELD_ACTIVITY_LABELS: Record<Exclude<FieldActivityType, ''>, string> = {
  customer_visit: 'เยี่ยมลูกค้า',
  internal_meeting: 'ประชุมกิจกรรมภายใน',
};

export function isFuelCategory(subCategory: string): boolean {
  return subCategory.includes('น้ำมัน');
}

export const MAIN_CATEGORY_LABELS: Record<MainCategory, string> = {
  field_ops: 'ค่าปฏิบัติงานนอกสถานที่',
  branch_internal: 'ค่าใช้จ่ายภายในสาขา',
};

export const SUBCATEGORIES_BY_MAIN: Record<MainCategory, string[]> = {
  field_ops: [
    'ค่าน้ำมัน',
    'ค่าทางด่วน',
    'ค่าเบี้ยเลี้ยง',
    'ค่าที่พักนอกสถานที่',
    'ค่าใช้จ่ายหน้างานอื่นๆ',
  ],
  branch_internal: [
    'ค่าโทรศัพท์',
    'ค่าเสื่อม',
    'ค่าที่พัก',
    'ภาษี',
    'ค่าใช้จ่ายสำนักงานอื่นๆ',
  ],
};

export const STATUS_META: Record<
  ExpenseStatus,
  { label: string; shortLabel: string; dotColor: string; textColor: string; bgColor: string; borderColor: string }
> = {
  pending_supervisor: {
    label: 'Waiting For RM (รอ RM ตรวจสอบ 1)',
    shortLabel: 'Waiting For RM',
    dotColor: 'bg-amber-500',
    textColor: 'text-amber-800 dark:text-amber-300',
    bgColor: 'bg-amber-50 dark:bg-amber-950/40',
    borderColor: 'border-amber-200 dark:border-amber-800',
  },
  pending_hq: {
    label: 'Waiting For SA Admin (รอ SA Admin ตรวจสอบ 2)',
    shortLabel: 'Waiting For SA Admin',
    dotColor: 'bg-sky-600',
    textColor: 'text-sky-900 dark:text-sky-300',
    bgColor: 'bg-sky-50 dark:bg-sky-950/40',
    borderColor: 'border-sky-200 dark:border-sky-800',
  },
  disbursed: {
    label: 'Complete',
    shortLabel: 'Complete',
    dotColor: 'bg-emerald-600',
    textColor: 'text-emerald-900 dark:text-emerald-300',
    bgColor: 'bg-emerald-50 dark:bg-emerald-950/40',
    borderColor: 'border-emerald-200 dark:border-emerald-800',
  },
  rejected: {
    label: 'Rework (ตีกลับแก้ไข)',
    shortLabel: 'Rework',
    dotColor: 'bg-orange-600',
    textColor: 'text-orange-800 dark:text-orange-300',
    bgColor: 'bg-orange-50 dark:bg-orange-950/40',
    borderColor: 'border-orange-200 dark:border-orange-800',
  },
  final_rejected: {
    label: 'Reject (ไม่อนุมัติ)',
    shortLabel: 'Reject',
    dotColor: 'bg-red-600',
    textColor: 'text-red-800 dark:text-red-400',
    bgColor: 'bg-red-50 dark:bg-red-950/40',
    borderColor: 'border-red-200 dark:border-red-800',
  },
};

export const ROLE_META: Record<UserRole, { label: string; description: string }> = {
  hr: {
    label: 'HR (ฝ่ายบุคคล)',
    description: 'แจ้งเรื่องพนักงานขายเข้าใหม่ โอนย้ายสาขา ลาออก และติดตามสถานะคำขอ',
  },
  parts_sa: {
    label: 'Parts MKT SA',
    description: 'รับเรื่องสร้างรหัสขาย (Sales Code) เปิด/ปิด Account และซิงค์ทำเนียบพนักงาน',
  },
  viewer: {
    label: 'ผู้บริหาร / ผู้ติดตาม',
    description: 'ดูแดชบอร์ดภาพรวม ติดตามสถานะคำขอ และตรวจสอบรายงาน (Read-only)',
  },
  admin: {
    label: 'ผู้ดูแลระบบ',
    description: 'จัดการสาขา ทำเนียบพนักงาน สิทธิ์ผู้ใช้งาน (RBAC) และตรวจสอบทุกรายการ',
  },
  salesperson: {
    label: 'พนักงานขาย (Legacy)',
    description: 'สิทธิ์พนักงานขายเดิม (สามารถดูรายการหรือปรับสิทธิ์เป็น HR / Parts MKT SA)',
  },
  supervisor: {
    label: 'RM (Region Manager)',
    description: 'ผู้จัดการเขต/สาขา ติดตามคำขอพนักงานในสาขาที่รับผิดชอบ',
  },
  hq_finance: {
    label: 'SA Admin (ตรวจสอบ 2)',
    description: 'ผู้ดูแลส่วนกลาง สามารถดูรายการและรายงานติดตามผล',
  },
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  submitted: 'ยื่นเบิกค่าใช้จ่าย',
  resubmitted: 'แก้ไข Rework และส่งตรวจใหม่',
  admin_updated: 'ผู้ดูแลระบบแก้ไขข้อมูล / ปรับสถานะรายการ',
  supervisor_approved: 'RM ตรวจสอบ 1 ผ่าน · ส่งต่อ SA Admin',
  supervisor_rejected: 'RM ส่งกลับ Rework (ตีกลับแก้ไข)',
  supervisor_final_rejected: 'RM ปฏิเสธรายการ (Reject)',
  hq_disbursed: 'SA Admin ตรวจสอบ 2 ผ่าน · อนุมัติเบิกจ่ายสำเร็จ',
  hq_rejected: 'SA Admin ส่งกลับ Rework (ตีกลับแก้ไข)',
  hq_final_rejected: 'SA Admin ปฏิเสธรายการ (Reject)',
};

export const ACTIVITY_ACTION_LABELS: Record<ActivityActionType, string> = {
  user_registered: 'ลงทะเบียนผู้ใช้งานใหม่',
  user_login: 'เข้าสู่ระบบ',
  expense_submitted: 'ยื่นเบิกค่าใช้จ่าย',
  expense_resubmitted: 'แก้ไข Rework / ส่งตรวจใหม่',
  expense_edited: 'แก้ไขข้อมูล / ปรับสถานะรายการ (Admin)',
  expense_deleted: 'ลบรายการค่าใช้จ่าย (Admin)',
  expense_supervisor_approved: 'RM อนุมัติส่ง SA Admin',
  expense_supervisor_rejected: 'RM ส่งกลับ Rework',
  expense_supervisor_final_rejected: 'RM ปฏิเสธรายการ (Reject)',
  expense_hq_disbursed: 'SA Admin อนุมัติเบิกจ่ายสำเร็จ',
  expense_hq_rejected: 'SA Admin ส่งกลับ Rework',
  expense_hq_final_rejected: 'SA Admin ปฏิเสธรายการ (Reject)',
  branch_created: 'เพิ่มสาขาใหม่',
  branch_updated: 'แก้ไขข้อมูล/งบประมาณสาขา',
  branch_deleted: 'ลบสาขา/รวมสาขาซ้ำ',
  staff_created: 'เพิ่มข้อมูลพนักงาน',
  staff_updated: 'ปรับสถานะพนักงาน',
  staff_deleted: 'ลบรายชื่อพนักงาน',
  customer_created: 'เพิ่มรหัสลูกค้า',
  customer_updated: 'แก้ไขข้อมูลลูกค้า',
  customer_deleted: 'ลบข้อมูลลูกค้า',
  user_role_updated: 'ปรับสิทธิ์/สาขาผู้ใช้งาน (RBAC)',
  master_synced: 'ซิงค์ฐานข้อมูลหลัก (CSV)',
  staff_request_submitted: 'HR แจ้งเรื่องพนักงานขายใหม่',
  staff_request_accepted: 'Parts MKT SA กดรับเรื่อง',
  staff_request_progress: 'Parts MKT SA อัปเดตรหัสขาย/Account',
  staff_request_rework: 'Parts MKT SA ตีกลับ HR แก้ไข',
  staff_request_resubmitted: 'HR ส่งเรื่องแก้ไขกลับให้ SA',
  staff_request_completed: 'Parts MKT SA ปิดงาน & ซิงค์ทำเนียบ',
  staff_request_cancelled: 'ยกเลิกคำขอพนักงานขาย',
  staff_request_edited: 'Admin แก้ไขข้อมูลคำขอ',
  staff_request_deleted: 'Admin ลบคำขอพนักงานขาย',
};

export const ACTIVITY_COLLECTION_LABELS: Record<ActivityTargetCollection, string> = {
  users: 'บัญชีผู้ใช้งาน',
  expenses: 'รายการค่าใช้จ่าย',
  branches: 'ข้อมูลสาขา/งบประมาณ',
  staffDirectory: 'ทำเนียบพนักงาน',
  customers: 'ฐานข้อมูลลูกค้า',
  staffRequests: 'คำขอพนักงานขาย (HR ↔ SA)',
};

export const DEFAULT_CUSTOMER_SEEDS: Array<{
  id: string;
  code: string;
  name: string;
}> = [
  { id: 'cust-c12345', code: 'C12345', name: 'บริษัท เมโทร ก่อสร้างและเหมืองแร่ จำกัด' },
  { id: 'cust-c10088', code: 'C10088', name: 'บริษัท สยามวิศวกรรมเครื่องจักรกล จำกัด (มหาชน)' },
  { id: 'cust-c20410', code: 'C20410', name: 'ห้างหุ้นส่วนจำกัด ภาคเหนือคอนสตรัคชั่น' },
  { id: 'cust-c30512', code: 'C30512', name: 'บริษัท อีสานโลจิสติกส์ แอนด์ เหมืองหิน จำกัด' },
  { id: 'cust-c40890', code: 'C40890', name: 'บริษัท บูรพาพัฒนาโครงสร้างพื้นฐาน จำกัด' },
];

