import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  CSV_BRANCH_SEEDS,
  CSV_STAFF_SEEDS,
  CsvBranchSeed,
  CsvStaffSeed,
  mapPositionToSuggestedRole,
} from '../data/metroCatMasterData';
import {
  ActivityActionType,
  ActivityTargetCollection,
  ApprovalTierKey,
  Branch,
  Customer,
  ExpenseAttachment,
  ExpenseAuditLog,
  ExpenseClaim,
  ExpenseStatus,
  FieldActivityType,
  getRequiredApprovalTier,
  isFuelCategory,
  MainCategory,
  PendingAttachmentDraft,
  StaffMember,
  STATUS_META,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
  VehicleType,
} from '../types/expense';
import { formatExpenseDateKey, generateExpenseNumber } from '../utils/format';

function sanitizeSignatureDataUrl(val?: string): string {
  const clean = (val || '').trim();
  if (!clean) return '';
  if (
    clean.length <= VALIDATION_LIMITS.SIGNATURE_MAX_CHARS &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(clean)
  ) {
    return clean;
  }
  return '';
}

function sanitizeAvatarDataUrl(val?: string): string {
  const clean = (val || '').trim();
  if (!clean) return '';
  if (
    clean.length <= VALIDATION_LIMITS.AVATAR_MAX_CHARS &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(clean)
  ) {
    return clean;
  }
  return '';
}

function resolveSafeActorName(
  actor: Pick<UserProfile, 'displayName' | 'email'> | null | undefined,
  fallback = 'ผู้ใช้งานระบบ'
): string {
  return (
    (actor?.displayName || actor?.email || fallback)
      .trim()
      .slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || fallback
  );
}

const KNOWN_EXPENSE_FIELDS = new Set<string>([
  'expenseNo',
  'expenseDate',
  'branchId',
  'branchName',
  'costCenter',
  'region',
  'mainCategory',
  'subCategory',
  'fieldActivityType',
  'customerCode',
  'customerName',
  'amount',
  'description',
  'status',
  'approvalTierLabel',
  'attachmentCount',
  'submittedByUid',
  'submittedByName',
  'requesterName',
  'requesterEmployeeCode',
  'requesterSalesCode',
  'requesterPosition',
  'vehicleType',
  'licensePlate',
  'roundTripKm',
  'supervisorActionByName',
  'supervisorNote',
  'supervisorSignatureDataUrl',
  'rejectionReason',
  'hqActionByName',
  'hqNote',
  'hqSignatureDataUrl',
  'paymentRef',
  'createdAt',
  'updatedAt',
]);

function buildLegacyExpenseSanitizePatch(
  expense: ExpenseClaim,
  pendingPayload: Record<string, unknown>,
  fallbackActorUid?: string
): Record<string, unknown> {
  const raw = expense as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  const hasKey = (k: string) => Object.prototype.hasOwnProperty.call(raw, k);
  const willSet = (k: string) => Object.prototype.hasOwnProperty.call(pendingPayload, k);

  // Strip unknown legacy fields (e.g. supervisorActionBy, hqActionBy, disbursedAt)
  Object.keys(raw).forEach((key) => {
    if (key === 'id') return;
    if (!KNOWN_EXPENSE_FIELDS.has(key)) {
      patch[key] = deleteField();
    }
  });

  if (!willSet('expenseNo')) {
    const rawNo = typeof raw.expenseNo === 'string' ? raw.expenseNo.trim() : '';
    if (rawNo.length < 4 || rawNo.length > 40 || !/^[a-zA-Z0-9_-]+$/.test(rawNo)) {
      const cleanedId = expense.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28) || 'LEGACY';
      patch.expenseNo = `EXP-${cleanedId}`.slice(0, 40);
    } else if (rawNo !== raw.expenseNo) {
      patch.expenseNo = rawNo;
    }
  }

  if (!willSet('expenseDate')) {
    const rawDate = typeof raw.expenseDate === 'string' ? raw.expenseDate.trim().slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      patch.expenseDate = new Date().toISOString().slice(0, 10);
    } else if (rawDate !== raw.expenseDate) {
      patch.expenseDate = rawDate;
    }
  }

  if (!willSet('branchId')) {
    const rawBranchId = typeof raw.branchId === 'string' ? raw.branchId.trim() : '';
    if (rawBranchId.length < 1 || rawBranchId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(rawBranchId)) {
      patch.branchId = 'ALL';
    } else if (rawBranchId !== raw.branchId) {
      patch.branchId = rawBranchId;
    }
  }

  if (!willSet('branchName')) {
    const rawBranchName = typeof raw.branchName === 'string' ? raw.branchName.trim() : '';
    if (rawBranchName.length < 1) {
      patch.branchName = 'สาขา';
    } else if (rawBranchName.length > VALIDATION_LIMITS.BRANCH_NAME_MAX || rawBranchName !== raw.branchName) {
      patch.branchName = rawBranchName.slice(0, VALIDATION_LIMITS.BRANCH_NAME_MAX);
    }
  }

  if (!willSet('mainCategory')) {
    if (raw.mainCategory !== 'field_ops' && raw.mainCategory !== 'branch_internal') {
      patch.mainCategory = 'field_ops';
    }
  }

  if (!willSet('subCategory')) {
    const rawSub = typeof raw.subCategory === 'string' ? raw.subCategory.trim() : '';
    if (rawSub.length < 1) {
      patch.subCategory = 'ค่าใช้จ่ายหน้างานอื่นๆ';
    } else if (rawSub.length > 80 || rawSub !== raw.subCategory) {
      patch.subCategory = rawSub.slice(0, 80);
    }
  }

  if (!willSet('amount')) {
    const numAmt = Number(raw.amount);
    if (typeof raw.amount !== 'number' || !Number.isFinite(numAmt) || numAmt <= 0 || numAmt > 50000000) {
      patch.amount = Math.max(1, Math.min(50000000, Number.isFinite(numAmt) && numAmt > 0 ? Math.round(numAmt * 100) / 100 : 1));
    }
  }

  if (!willSet('status')) {
    const validStatuses = ['pending_supervisor', 'pending_hq', 'disbursed', 'rejected', 'final_rejected'];
    if (typeof raw.status !== 'string' || !validStatuses.includes(raw.status)) {
      patch.status = 'pending_supervisor';
    }
  }

  if (!willSet('submittedByUid')) {
    const rawUid = typeof raw.submittedByUid === 'string' ? raw.submittedByUid.trim() : '';
    if (rawUid.length < 1 || rawUid.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(rawUid)) {
      const safeUid = (fallbackActorUid || auth.currentUser?.uid || 'system').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || 'system';
      patch.submittedByUid = safeUid;
    } else if (rawUid !== raw.submittedByUid) {
      patch.submittedByUid = rawUid;
    }
  }

  // Backfill required fields if missing or invalid on legacy documents
  if (!willSet('submittedByName')) {
    if (typeof raw.submittedByName !== 'string' || raw.submittedByName.trim().length < 1) {
      patch.submittedByName = (
        (typeof raw.requesterName === 'string' && raw.requesterName.trim()) ||
        'ผู้ขอเบิก'
      ).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    } else if (raw.submittedByName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      patch.submittedByName = raw.submittedByName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    }
  }
  if (!willSet('supervisorActionByName')) {
    if (typeof raw.supervisorActionByName !== 'string') {
      const legacySup = typeof raw.supervisorActionBy === 'string' ? raw.supervisorActionBy : '';
      patch.supervisorActionByName = legacySup.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    } else if (raw.supervisorActionByName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      patch.supervisorActionByName = raw.supervisorActionByName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    }
  }
  if (!willSet('hqActionByName')) {
    if (typeof raw.hqActionByName !== 'string') {
      const legacyHq = typeof raw.hqActionBy === 'string' ? raw.hqActionBy : '';
      patch.hqActionByName = legacyHq.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    } else if (raw.hqActionByName.length > VALIDATION_LIMITS.DISPLAY_NAME_MAX) {
      patch.hqActionByName = raw.hqActionByName.slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
    }
  }
  if (!willSet('rejectionReason')) {
    if (typeof raw.rejectionReason !== 'string') {
      patch.rejectionReason = '';
    } else if (raw.rejectionReason.length > VALIDATION_LIMITS.REJECTION_REASON_MAX) {
      patch.rejectionReason = raw.rejectionReason.slice(0, VALIDATION_LIMITS.REJECTION_REASON_MAX);
    }
  }
  if (!willSet('paymentRef')) {
    if (typeof raw.paymentRef !== 'string') {
      patch.paymentRef = '';
    } else if (raw.paymentRef.length > VALIDATION_LIMITS.PAYMENT_REF_MAX) {
      patch.paymentRef = raw.paymentRef.slice(0, VALIDATION_LIMITS.PAYMENT_REF_MAX);
    }
  }
  if (!willSet('attachmentCount')) {
    if (
      typeof raw.attachmentCount !== 'number' ||
      !Number.isFinite(raw.attachmentCount) ||
      raw.attachmentCount < 1 ||
      raw.attachmentCount > 10
    ) {
      patch.attachmentCount = Math.max(
        1,
        Math.min(10, Math.round(Number(raw.attachmentCount) || 1))
      );
    }
  }
  if (!willSet('description')) {
    if (typeof raw.description !== 'string' || raw.description.trim().length < 2) {
      const cleanDesc = typeof raw.description === 'string' ? raw.description.trim() : '';
      patch.description = cleanDesc ? `${cleanDesc} -` : 'รายการเบิกค่าใช้จ่าย';
    } else if (raw.description.length > VALIDATION_LIMITS.DESCRIPTION_MAX) {
      patch.description = raw.description.slice(0, VALIDATION_LIMITS.DESCRIPTION_MAX);
    }
  }
  if (!willSet('createdAt')) {
    const tsCandidate = raw.createdAt as { toMillis?: unknown } | null | undefined;
    if (!tsCandidate || typeof tsCandidate.toMillis !== 'function') {
      patch.createdAt = serverTimestamp();
    }
  }

  // Normalize optional fields that may be null or out of range in legacy documents
  const optionalStringMax: Array<[string, number]> = [
    ['costCenter', VALIDATION_LIMITS.COST_CENTER_MAX],
    ['region', VALIDATION_LIMITS.REGION_MAX],
    ['customerCode', VALIDATION_LIMITS.CUSTOMER_CODE_MAX],
    ['customerName', VALIDATION_LIMITS.CUSTOMER_NAME_MAX],
    ['approvalTierLabel', 80],
    ['requesterEmployeeCode', VALIDATION_LIMITS.EMPLOYEE_CODE_MAX],
    ['requesterSalesCode', VALIDATION_LIMITS.EMPLOYEE_CODE_MAX],
    ['requesterPosition', VALIDATION_LIMITS.POSITION_MAX],
    ['licensePlate', VALIDATION_LIMITS.LICENSE_PLATE_MAX],
    ['supervisorNote', VALIDATION_LIMITS.SUGGESTION_MAX],
    ['hqNote', VALIDATION_LIMITS.SUGGESTION_MAX],
  ];
  optionalStringMax.forEach(([key, maxLen]) => {
    if (willSet(key) || !hasKey(key)) return;
    if (typeof raw[key] !== 'string') {
      patch[key] = '';
    } else if ((raw[key] as string).length > maxLen) {
      patch[key] = (raw[key] as string).slice(0, maxLen);
    }
  });

  if (!willSet('requesterName') && hasKey('requesterName')) {
    if (typeof raw.requesterName !== 'string' || raw.requesterName.trim().length < 1) {
      patch.requesterName = (
        (typeof raw.submittedByName === 'string' && raw.submittedByName.trim()) ||
        'ผู้ขอเบิก'
      ).slice(0, VALIDATION_LIMITS.REQUESTER_NAME_MAX);
    } else if (raw.requesterName.length > VALIDATION_LIMITS.REQUESTER_NAME_MAX) {
      patch.requesterName = raw.requesterName.slice(0, VALIDATION_LIMITS.REQUESTER_NAME_MAX);
    }
  }
  if (!willSet('fieldActivityType') && hasKey('fieldActivityType')) {
    if (
      raw.fieldActivityType !== '' &&
      raw.fieldActivityType !== 'customer_visit' &&
      raw.fieldActivityType !== 'internal_meeting'
    ) {
      patch.fieldActivityType = '';
    }
  }
  if (!willSet('vehicleType') && hasKey('vehicleType')) {
    if (
      raw.vehicleType !== '' &&
      raw.vehicleType !== 'company' &&
      raw.vehicleType !== 'personal'
    ) {
      patch.vehicleType = '';
    }
  }
  if (!willSet('roundTripKm') && hasKey('roundTripKm')) {
    if (
      typeof raw.roundTripKm !== 'number' ||
      !Number.isFinite(raw.roundTripKm) ||
      raw.roundTripKm < 0 ||
      raw.roundTripKm > 100000
    ) {
      patch.roundTripKm = Math.max(0, Math.min(100000, Number(raw.roundTripKm) || 0));
    }
  }
  if (!willSet('supervisorSignatureDataUrl') && hasKey('supervisorSignatureDataUrl')) {
    const clean = sanitizeSignatureDataUrl(
      typeof raw.supervisorSignatureDataUrl === 'string' ? raw.supervisorSignatureDataUrl : ''
    );
    if (raw.supervisorSignatureDataUrl !== clean) {
      patch.supervisorSignatureDataUrl = clean;
    }
  }
  if (!willSet('hqSignatureDataUrl') && hasKey('hqSignatureDataUrl')) {
    const clean = sanitizeSignatureDataUrl(
      typeof raw.hqSignatureDataUrl === 'string' ? raw.hqSignatureDataUrl : ''
    );
    if (raw.hqSignatureDataUrl !== clean) {
      patch.hqSignatureDataUrl = clean;
    }
  }

  return patch;
}

export async function allocateNextExpenseNumber(): Promise<string> {
  const now = new Date();
  const dateKey = formatExpenseDateKey(now);
  const counterRef = doc(db, 'counters', `expense_${dateKey}`);
  try {
    const seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (snap.exists()) {
        const current = Number(snap.data()?.seq || 0);
        const nextSeq = Number.isFinite(current) && current >= 1 ? current + 1 : 1;
        tx.update(counterRef, {
          seq: nextSeq,
          updatedAt: serverTimestamp(),
        });
        return nextSeq;
      }
      tx.set(counterRef, {
        dateKey,
        seq: 1,
        updatedAt: serverTimestamp(),
      });
      return 1;
    });
    return generateExpenseNumber(seq, now);
  } catch (err) {
    console.warn('Counter transaction fallback:', err);
    const fallbackSeq = (now.getHours() * 60 + now.getMinutes()) % 900 + 100;
    return generateExpenseNumber(fallbackSeq, now);
  }
}

export interface ActivityLogInput {
  actionType: ActivityActionType;
  targetCollection: ActivityTargetCollection;
  targetId: string;
  targetRef?: string;
  actorUid?: string;
  actor?: Pick<UserProfile, 'uid' | 'displayName' | 'email' | 'role' | 'branchId' | 'region'> | null;
  branchId?: string;
  branchName?: string;
  region?: string;
  amount?: number;
  status?: string;
  details?: string;
}

export function createActivityLogId(prefix = 'act'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildActivityLogPayload(input: ActivityLogInput) {
  const currentAuth = auth.currentUser;
  const actorUid = (input.actor?.uid || input.actorUid || currentAuth?.uid || 'system').slice(0, 128);
  const actorName = (
    input.actor?.displayName ||
    currentAuth?.displayName ||
    currentAuth?.email ||
    'ผู้ใช้งานระบบ'
  )
    .trim()
    .slice(0, 120);
  const actorEmail = (input.actor?.email || currentAuth?.email || '').trim().toLowerCase().slice(0, 160);
  const actorRole: UserRole = input.actor?.role || 'salesperson';
  const safeAmount =
    typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount >= 0
      ? Math.min(50000000, Math.round(input.amount * 100) / 100)
      : 0;

  return {
    actionType: input.actionType,
    targetCollection: input.targetCollection,
    targetId: (input.targetId || 'unknown').slice(0, 128),
    targetRef: (input.targetRef || '').slice(0, 160),
    actorUid,
    actorName: actorName || 'ผู้ใช้งานระบบ',
    actorEmail,
    actorRole,
    branchId: (input.branchId ?? input.actor?.branchId ?? '').slice(0, 128),
    branchName: (input.branchName || '').slice(0, 120),
    region: (input.region ?? input.actor?.region ?? '').slice(0, 40),
    amount: safeAmount,
    status: (input.status || '').slice(0, 60),
    details: (input.details || '').slice(0, 1000),
    createdAt: serverTimestamp(),
  };
}

export function addActivityLogToBatch(
  batch: ReturnType<typeof writeBatch>,
  input: ActivityLogInput
): string {
  const logId = createActivityLogId();
  batch.set(doc(db, 'activityLogs', logId), buildActivityLogPayload(input));
  return logId;
}

export async function recordActivityLog(input: ActivityLogInput): Promise<void> {
  const logId = createActivityLogId();
  try {
    await setDoc(doc(db, 'activityLogs', logId), buildActivityLogPayload(input));
  } catch (err) {
    console.warn('Unable to write activityLog:', err);
  }
}

export interface SubmitExpenseInput {
  expenseDate: string;
  branchId: string;
  branchName: string;
  costCenter?: string;
  region?: string;
  mainCategory: MainCategory;
  subCategory: string;
  fieldActivityType: FieldActivityType;
  customerCode: string;
  customerName: string;
  amount: number;
  description: string;
  requesterName: string;
  requesterEmployeeCode?: string;
  requesterSalesCode?: string;
  requesterPosition?: string;
  vehicleType: VehicleType;
  licensePlate: string;
  roundTripKm: number;
  attachments: PendingAttachmentDraft[];
  actor: UserProfile;
}

export async function submitNewExpense(input: SubmitExpenseInput): Promise<string> {
  const description = input.description.trim();
  const requesterName = input.requesterName.trim().slice(0, VALIDATION_LIMITS.REQUESTER_NAME_MAX);
  const fuelMode = isFuelCategory(input.subCategory);
  const vehicleType: VehicleType = fuelMode ? input.vehicleType : '';
  const licensePlate = fuelMode ? input.licensePlate.trim().slice(0, VALIDATION_LIMITS.LICENSE_PLATE_MAX) : '';
  const roundTripKm = fuelMode ? Math.round(input.roundTripKm * 100) / 100 : 0;

  const isFieldOps = input.mainCategory === 'field_ops';
  const fieldActivityType: FieldActivityType = isFieldOps ? input.fieldActivityType : '';
  const isCustomerVisit = isFieldOps && fieldActivityType === 'customer_visit';
  const customerCode = isCustomerVisit
    ? input.customerCode.trim().toUpperCase().slice(0, VALIDATION_LIMITS.CUSTOMER_CODE_MAX)
    : '';
  const customerName = isCustomerVisit
    ? input.customerName.trim().slice(0, VALIDATION_LIMITS.CUSTOMER_NAME_MAX)
    : '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) {
    throw new Error('กรุณาระบุวันที่ค่าใช้จ่ายให้ถูกต้อง');
  }
  if (!input.branchId) {
    throw new Error('กรุณาเลือกสาขา');
  }
  if (requesterName.length < 1) {
    throw new Error('กรุณาระบุชื่อผู้ขอเบิก');
  }
  if (!input.subCategory.trim()) {
    throw new Error('กรุณาเลือกหมวดหมู่ย่อย');
  }
  if (isFieldOps) {
    if (fieldActivityType !== 'customer_visit' && fieldActivityType !== 'internal_meeting') {
      throw new Error('กรุณาเลือกลักษณะการปฏิบัติงานนอกสถานที่ (เยี่ยมลูกค้า หรือ ประชุมกิจกรรมภายใน)');
    }
    if (isCustomerVisit && (customerCode.length < 2 || customerName.length < 2)) {
      throw new Error('กรุณาระบุรหัสลูกค้าที่ถูกต้องในระบบเพื่อแมพปิ้งชื่อลูกค้า');
    }
  }
  if (fuelMode) {
    if (vehicleType !== 'company' && vehicleType !== 'personal') {
      throw new Error('กรุณาเลือกประเภทรถ (รถบริษัท หรือ รถส่วนตัว)');
    }
    if (licensePlate.length < 2) {
      throw new Error('กรุณากรอกทะเบียนรถ');
    }
    if (!Number.isFinite(roundTripKm) || roundTripKm <= 0) {
      throw new Error('กรุณาระบุระยะทางไป - กลับ (กม.) ให้มากกว่า 0');
    }
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('จำนวนเงินต้องมากกว่า 0 บาท');
  }
  if (description.length < 2 || description.length > VALIDATION_LIMITS.DESCRIPTION_MAX) {
    throw new Error(`รายละเอียดต้องมีอย่างน้อย 2 ตัวอักษร และไม่เกิน ${VALIDATION_LIMITS.DESCRIPTION_MAX} ตัวอักษร`);
  }
  if (input.attachments.length < 1 || input.attachments.length > VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM) {
    throw new Error(`กรุณาแนบเอกสารหลักฐานอย่างน้อย 1 ไฟล์ (สูงสุด ${VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM} ไฟล์)`);
  }

  const expenseId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const expenseNo = await allocateNextExpenseNumber();
  const expenseRef = doc(db, 'expenses', expenseId);
  const batch = writeBatch(db);
  const roundedAmount = Math.round(input.amount * 100) / 100;
  const approvalTierLabel = getRequiredApprovalTier(roundedAmount).title.slice(0, 80);

  const actorName = resolveSafeActorName(input.actor);

  batch.set(expenseRef, {
    expenseNo,
    expenseDate: input.expenseDate,
    branchId: input.branchId,
    branchName: input.branchName.slice(0, VALIDATION_LIMITS.BRANCH_NAME_MAX),
    costCenter: (input.costCenter || '').trim().slice(0, VALIDATION_LIMITS.COST_CENTER_MAX),
    region: (input.region || '').trim().slice(0, VALIDATION_LIMITS.REGION_MAX),
    mainCategory: input.mainCategory,
    subCategory: input.subCategory.slice(0, 80),
    fieldActivityType,
    customerCode,
    customerName,
    amount: roundedAmount,
    description,
    status: 'pending_supervisor',
    approvalTierLabel,
    attachmentCount: input.attachments.length,
    submittedByUid: input.actor.uid,
    submittedByName: actorName,
    requesterName,
    requesterEmployeeCode: (input.requesterEmployeeCode || '').trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
    requesterSalesCode: (input.requesterSalesCode || '').trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
    requesterPosition: (input.requesterPosition || '').trim().slice(0, VALIDATION_LIMITS.POSITION_MAX),
    vehicleType,
    licensePlate,
    roundTripKm,
    supervisorActionByName: '',
    supervisorNote: '',
    supervisorSignatureDataUrl: '',
    rejectionReason: '',
    hqActionByName: '',
    hqNote: '',
    hqSignatureDataUrl: '',
    paymentRef: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  input.attachments.forEach((att, idx) => {
    const attId = `att_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    const attRef = doc(db, 'expenses', expenseId, 'attachments', attId);
    batch.set(attRef, {
      expenseId,
      fileName: att.fileName.slice(0, 180),
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      fileSizeBytes: att.fileSizeBytes,
      uploadedByUid: input.actor.uid,
      createdAt: serverTimestamp(),
    });
  });

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const logRef = doc(db, 'expenses', expenseId, 'auditLogs', logId);
  batch.set(logRef, {
    expenseId,
    action: 'submitted',
    actorUid: input.actor.uid,
    actorName,
    actorRole: input.actor.role,
    note: `ผู้ขอเบิก: ${requesterName}${isCustomerVisit ? ` · เยี่ยมลูกค้า ${customerCode}` : ''} · แนบเอกสารประกอบ ${input.attachments.length} ไฟล์`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: 'expense_submitted',
      targetCollection: 'expenses',
      targetId: expenseId,
      targetRef: expenseNo,
      actor: input.actor,
      branchId: input.branchId,
      branchName: input.branchName,
      region: input.region || '',
      amount: roundedAmount,
      status: 'pending_supervisor',
      details: `${input.subCategory} · ผู้ขอเบิก ${requesterName} · ${description}`,
    });
    return expenseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `expenses/${expenseId}`);
  }
}

export interface ResubmitExpenseInput {
  expense: ExpenseClaim;
  expenseDate: string;
  branchId: string;
  branchName: string;
  costCenter?: string;
  region?: string;
  mainCategory: MainCategory;
  subCategory: string;
  fieldActivityType: FieldActivityType;
  customerCode: string;
  customerName: string;
  amount: number;
  description: string;
  requesterName: string;
  requesterEmployeeCode?: string;
  requesterSalesCode?: string;
  requesterPosition?: string;
  vehicleType: VehicleType;
  licensePlate: string;
  roundTripKm: number;
  keptExistingAttachmentIds: string[];
  existingAttachments: ExpenseAttachment[];
  newAttachments: PendingAttachmentDraft[];
  nextStatus?: ExpenseStatus;
  statusNote?: string;
  auditMode?: 'resubmit' | 'admin_edit';
  isAdminUser?: boolean;
  actor: UserProfile;
}

export async function resubmitOrEditExpense(input: ResubmitExpenseInput): Promise<void> {
  const description = input.description.trim();
  const requesterName = input.requesterName.trim().slice(0, VALIDATION_LIMITS.REQUESTER_NAME_MAX);
  const fuelMode = isFuelCategory(input.subCategory);
  const vehicleType: VehicleType = fuelMode ? input.vehicleType : '';
  const licensePlate = fuelMode ? input.licensePlate.trim().slice(0, VALIDATION_LIMITS.LICENSE_PLATE_MAX) : '';
  const roundTripKm = fuelMode ? Math.round(input.roundTripKm * 100) / 100 : 0;
  const totalAttachments = input.keptExistingAttachmentIds.length + input.newAttachments.length;

  const isFieldOps = input.mainCategory === 'field_ops';
  const fieldActivityType: FieldActivityType = isFieldOps ? input.fieldActivityType : '';
  const isCustomerVisit = isFieldOps && fieldActivityType === 'customer_visit';
  const customerCode = isCustomerVisit
    ? input.customerCode.trim().toUpperCase().slice(0, VALIDATION_LIMITS.CUSTOMER_CODE_MAX)
    : '';
  const customerName = isCustomerVisit
    ? input.customerName.trim().slice(0, VALIDATION_LIMITS.CUSTOMER_NAME_MAX)
    : '';

  if (requesterName.length < 1) {
    throw new Error('กรุณาระบุชื่อผู้ขอเบิก');
  }
  if (isFieldOps) {
    if (fieldActivityType !== 'customer_visit' && fieldActivityType !== 'internal_meeting') {
      throw new Error('กรุณาเลือกลักษณะการปฏิบัติงานนอกสถานที่ (เยี่ยมลูกค้า หรือ ประชุมกิจกรรมภายใน)');
    }
    if (isCustomerVisit && (customerCode.length < 2 || customerName.length < 2)) {
      throw new Error('กรุณาระบุรหัสลูกค้าที่ถูกต้องในระบบเพื่อแมพปิ้งชื่อลูกค้า');
    }
  }
  if (fuelMode) {
    if (vehicleType !== 'company' && vehicleType !== 'personal') {
      throw new Error('กรุณาเลือกประเภทรถ (รถบริษัท หรือ รถส่วนตัว)');
    }
    if (licensePlate.length < 2) {
      throw new Error('กรุณากรอกทะเบียนรถ');
    }
    if (!Number.isFinite(roundTripKm) || roundTripKm <= 0) {
      throw new Error('กรุณาระบุระยะทางไป - กลับ (กม.) ให้มากกว่า 0');
    }
  }
  if (description.length < 2 || description.length > VALIDATION_LIMITS.DESCRIPTION_MAX) {
    throw new Error(`รายละเอียดต้องมีอย่างน้อย 2 ตัวอักษร และไม่เกิน ${VALIDATION_LIMITS.DESCRIPTION_MAX} ตัวอักษร`);
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('จำนวนเงินต้องมากกว่า 0 บาท');
  }
  if (totalAttachments < 1 || totalAttachments > VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM) {
    throw new Error(`ต้องมีเอกสารหลักฐาน 1–${VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM} ไฟล์`);
  }

  const targetStatus: ExpenseStatus =
    input.nextStatus ??
    (input.expense.status === 'rejected' ? 'pending_supervisor' : input.expense.status);

  const nextRejectionReason =
    targetStatus === 'rejected' || targetStatus === 'final_rejected'
      ? (input.statusNote?.trim() || input.expense.rejectionReason || 'ปรับสถานะโดยผู้ดูแลระบบ').slice(
          0,
          VALIDATION_LIMITS.REJECTION_REASON_MAX
        )
      : '';

  const isAdminContext = Boolean(input.isAdminUser || input.actor.role === 'admin');
  const isAdminEdit =
    input.auditMode === 'admin_edit' ||
    (isAdminContext &&
      (input.expense.submittedByUid !== input.actor.uid || targetStatus !== 'pending_supervisor'));

  const expenseRef = doc(db, 'expenses', input.expense.id);
  const batch = writeBatch(db);
  const roundedAmount = Math.round(input.amount * 100) / 100;
  const approvalTierLabel = getRequiredApprovalTier(roundedAmount).title.slice(0, 80);
  const actorName = resolveSafeActorName(input.actor);

  const coreUpdatePayload: Record<string, unknown> = {
    expenseDate: input.expenseDate,
    branchId: input.branchId,
    branchName: input.branchName.slice(0, VALIDATION_LIMITS.BRANCH_NAME_MAX),
    costCenter: (input.costCenter || '').trim().slice(0, VALIDATION_LIMITS.COST_CENTER_MAX),
    region: (input.region || '').trim().slice(0, VALIDATION_LIMITS.REGION_MAX),
    mainCategory: input.mainCategory,
    subCategory: input.subCategory.slice(0, 80),
    fieldActivityType,
    customerCode,
    customerName,
    amount: roundedAmount,
    description,
    requesterName,
    requesterEmployeeCode: (input.requesterEmployeeCode || '').trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
    requesterSalesCode: (input.requesterSalesCode || '').trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
    requesterPosition: (input.requesterPosition || '').trim().slice(0, VALIDATION_LIMITS.POSITION_MAX),
    vehicleType,
    licensePlate,
    roundTripKm,
    attachmentCount: totalAttachments,
    status: targetStatus,
    approvalTierLabel,
    rejectionReason: nextRejectionReason,
    updatedAt: serverTimestamp(),
  };

  const legacySanitize = isAdminContext
    ? buildLegacyExpenseSanitizePatch(input.expense, coreUpdatePayload, auth.currentUser?.uid || input.actor.uid)
    : {};

  batch.update(expenseRef, {
    ...legacySanitize,
    ...coreUpdatePayload,
  });

  // Delete removed attachments
  input.existingAttachments.forEach((existingAtt) => {
    if (!input.keptExistingAttachmentIds.includes(existingAtt.id)) {
      batch.delete(doc(db, 'expenses', input.expense.id, 'attachments', existingAtt.id));
    }
  });

  // Add newly uploaded attachments
  input.newAttachments.forEach((att, idx) => {
    const attId = `att_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    const attRef = doc(db, 'expenses', input.expense.id, 'attachments', attId);
    batch.set(attRef, {
      expenseId: input.expense.id,
      fileName: att.fileName.slice(0, 180),
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      fileSizeBytes: att.fileSizeBytes,
      uploadedByUid: auth.currentUser?.uid || input.actor.uid,
      createdAt: serverTimestamp(),
    });
  });

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const logRef = doc(db, 'expenses', input.expense.id, 'auditLogs', logId);
  const statusSuffix =
    targetStatus !== input.expense.status
      ? ` · สถานะ: ${STATUS_META[targetStatus].shortLabel}`
      : '';
  const auditNote = (
    isAdminEdit
      ? `ผู้ดูแลระบบแก้ไขข้อมูลรายการ (ผู้ขอเบิก: ${requesterName}${isCustomerVisit ? ` · ลูกค้า ${customerCode}` : ''} · เอกสาร ${totalAttachments} ไฟล์${statusSuffix})`
      : `แก้ไขข้อมูลและส่งตรวจสอบใหม่ (ผู้ขอเบิก: ${requesterName}${isCustomerVisit ? ` · ลูกค้า ${customerCode}` : ''} · เอกสาร ${totalAttachments} ไฟล์)`
  ).slice(0, VALIDATION_LIMITS.NOTE_MAX);

  batch.set(logRef, {
    expenseId: input.expense.id,
    action: isAdminEdit ? 'admin_updated' : 'resubmitted',
    actorUid: auth.currentUser?.uid || input.actor.uid,
    actorName,
    actorRole: input.actor.role,
    note: auditNote,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: isAdminEdit ? 'expense_edited' : 'expense_resubmitted',
      targetCollection: 'expenses',
      targetId: input.expense.id,
      targetRef: input.expense.expenseNo,
      actor: input.actor,
      branchId: input.branchId,
      branchName: input.branchName,
      region: input.region || input.expense.region || '',
      amount: roundedAmount,
      status: targetStatus,
      details: `${isAdminEdit ? 'Admin แก้ไขรายการ' : 'แก้ไข/ส่งตรวจใหม่'} · ${input.subCategory}${statusSuffix} · ${description}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${input.expense.id}`);
  }
}

export async function deleteExpenseClaim(params: {
  expense: ExpenseClaim;
  actor: UserProfile;
}): Promise<void> {
  const { expense, actor } = params;
  const path = `expenses/${expense.id}`;
  try {
    const [attSnap, logSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'expenses', expense.id, 'attachments'),
          where('expenseId', '==', expense.id)
        )
      ),
      getDocs(
        query(
          collection(db, 'expenses', expense.id, 'auditLogs'),
          where('expenseId', '==', expense.id)
        )
      ),
    ]);

    const batch = writeBatch(db);
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    logSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'expenses', expense.id));
    await batch.commit();

    await recordActivityLog({
      actionType: 'expense_deleted',
      targetCollection: 'expenses',
      targetId: expense.id,
      targetRef: expense.expenseNo,
      actor,
      branchId: expense.branchId,
      branchName: expense.branchName,
      region: expense.region || '',
      amount: expense.amount,
      status: 'deleted',
      details: `ลบรายการค่าใช้จ่าย ${expense.expenseNo} (${expense.subCategory} · ${expense.requesterName || expense.submittedByName})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function supervisorDecision(params: {
  expense: ExpenseClaim;
  decision: 'approve' | 'rework' | 'reject';
  note: string;
  signatureDataUrl?: string;
  isAdminUser?: boolean;
  actor: UserProfile;
}): Promise<void> {
  const cleanNote = params.note.trim().slice(0, VALIDATION_LIMITS.REJECTION_REASON_MAX);
  if (params.decision === 'rework' && cleanNote.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการส่งกลับ Rework อย่างน้อย 2 ตัวอักษร');
  }
  if (params.decision === 'reject' && cleanNote.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการปฏิเสธ (Reject) อย่างน้อย 2 ตัวอักษร');
  }

  const isAdminContext = Boolean(params.isAdminUser || params.actor.role === 'admin');
  const expenseRef = doc(db, 'expenses', params.expense.id);
  const batch = writeBatch(db);
  const nextStatus =
    params.decision === 'approve'
      ? 'pending_hq'
      : params.decision === 'rework'
      ? 'rejected'
      : 'final_rejected';
  const cleanSignature = sanitizeSignatureDataUrl(
    params.signatureDataUrl ?? params.actor.signatureDataUrl
  );
  const approvalTierLabel = getRequiredApprovalTier(params.expense.amount).title.slice(0, 80);
  const actorName = resolveSafeActorName(params.actor);

  const coreUpdatePayload: Record<string, unknown> = {
    status: nextStatus,
    approvalTierLabel,
    supervisorActionByName: actorName,
    supervisorNote: params.decision === 'approve' ? cleanNote : '',
    supervisorSignatureDataUrl: params.decision === 'approve' ? cleanSignature : '',
    rejectionReason: params.decision === 'approve' ? '' : cleanNote,
    updatedAt: serverTimestamp(),
  };

  const legacySanitize = isAdminContext
    ? buildLegacyExpenseSanitizePatch(params.expense, coreUpdatePayload, auth.currentUser?.uid || params.actor.uid)
    : {};

  batch.update(expenseRef, {
    ...legacySanitize,
    ...coreUpdatePayload,
  });

  const auditAction =
    params.decision === 'approve'
      ? 'supervisor_approved'
      : params.decision === 'rework'
      ? 'supervisor_rejected'
      : 'supervisor_final_rejected';

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  batch.set(doc(db, 'expenses', params.expense.id, 'auditLogs', logId), {
    expenseId: params.expense.id,
    action: auditAction,
    actorUid: auth.currentUser?.uid || params.actor.uid,
    actorName,
    actorRole: params.actor.role,
    note:
      params.decision === 'approve'
        ? cleanNote || 'RM ตรวจสอบ 1 ครบถ้วน ส่งต่อ SA Admin'
        : cleanNote,
    createdAt: serverTimestamp(),
  });

  const activityAction =
    params.decision === 'approve'
      ? 'expense_supervisor_approved'
      : params.decision === 'rework'
      ? 'expense_supervisor_rejected'
      : 'expense_supervisor_final_rejected';

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: activityAction,
      targetCollection: 'expenses',
      targetId: params.expense.id,
      targetRef: params.expense.expenseNo,
      actor: params.actor,
      branchId: params.expense.branchId,
      branchName: params.expense.branchName,
      region: params.expense.region || '',
      amount: params.expense.amount,
      status: nextStatus,
      details:
        params.decision === 'approve'
          ? cleanNote || 'RM ตรวจสอบ 1 ผ่าน · ส่งต่อ SA Admin'
          : params.decision === 'rework'
          ? `RM ส่งกลับ Rework: ${cleanNote}`
          : `RM ปฏิเสธรายการ (Reject): ${cleanNote}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${params.expense.id}`);
  }
}

export async function hqDecision(params: {
  expense: ExpenseClaim;
  decision: 'disburse' | 'rework' | 'reject';
  paymentRef: string;
  note: string;
  signatureDataUrl?: string;
  isAdminUser?: boolean;
  actor: UserProfile;
}): Promise<void> {
  const cleanRef = params.paymentRef.trim().slice(0, VALIDATION_LIMITS.PAYMENT_REF_MAX);
  const cleanNote = params.note.trim().slice(0, VALIDATION_LIMITS.REJECTION_REASON_MAX);

  if (params.decision === 'rework' && cleanNote.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการส่งกลับ Rework อย่างน้อย 2 ตัวอักษร');
  }
  if (params.decision === 'reject' && cleanNote.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการปฏิเสธ (Reject) อย่างน้อย 2 ตัวอักษร');
  }

  const isAdminContext = Boolean(params.isAdminUser || params.actor.role === 'admin');
  const expenseRef = doc(db, 'expenses', params.expense.id);
  const batch = writeBatch(db);
  const nextStatus =
    params.decision === 'disburse'
      ? 'disbursed'
      : params.decision === 'rework'
      ? 'rejected'
      : 'final_rejected';
  const cleanSignature = sanitizeSignatureDataUrl(
    params.signatureDataUrl ?? params.actor.signatureDataUrl
  );
  const approvalTierLabel = getRequiredApprovalTier(params.expense.amount).title.slice(0, 80);
  const actorName = resolveSafeActorName(params.actor);

  const coreUpdatePayload: Record<string, unknown> =
    params.decision === 'disburse'
      ? {
          status: 'disbursed',
          approvalTierLabel,
          hqActionByName: actorName,
          hqNote: cleanNote,
          hqSignatureDataUrl: cleanSignature,
          paymentRef: cleanRef,
          rejectionReason: '',
          updatedAt: serverTimestamp(),
        }
      : {
          status: nextStatus,
          approvalTierLabel,
          hqActionByName: actorName,
          hqNote: '',
          hqSignatureDataUrl: '',
          rejectionReason: cleanNote,
          updatedAt: serverTimestamp(),
        };

  const legacySanitize = isAdminContext
    ? buildLegacyExpenseSanitizePatch(params.expense, coreUpdatePayload, auth.currentUser?.uid || params.actor.uid)
    : {};

  batch.update(expenseRef, {
    ...legacySanitize,
    ...coreUpdatePayload,
  });

  const auditAction =
    params.decision === 'disburse'
      ? 'hq_disbursed'
      : params.decision === 'rework'
      ? 'hq_rejected'
      : 'hq_final_rejected';

  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  batch.set(doc(db, 'expenses', params.expense.id, 'auditLogs', logId), {
    expenseId: params.expense.id,
    action: auditAction,
    actorUid: auth.currentUser?.uid || params.actor.uid,
    actorName,
    actorRole: params.actor.role,
    note: (
      params.decision === 'disburse'
        ? cleanRef
          ? `อ้างอิงการเบิกจ่าย: ${cleanRef}${cleanNote ? ` · ${cleanNote}` : ''}`
          : cleanNote || 'SA Admin อนุมัติเบิกจ่ายเรียบร้อยแล้ว'
        : cleanNote
    ).slice(0, VALIDATION_LIMITS.NOTE_MAX),
    createdAt: serverTimestamp(),
  });

  const activityAction =
    params.decision === 'disburse'
      ? 'expense_hq_disbursed'
      : params.decision === 'rework'
      ? 'expense_hq_rejected'
      : 'expense_hq_final_rejected';

  try {
    await batch.commit();
    await recordActivityLog({
      actionType: activityAction,
      targetCollection: 'expenses',
      targetId: params.expense.id,
      targetRef: params.expense.expenseNo,
      actor: params.actor,
      branchId: params.expense.branchId,
      branchName: params.expense.branchName,
      region: params.expense.region || '',
      amount: params.expense.amount,
      status: nextStatus,
      details:
        params.decision === 'disburse'
          ? `SA Admin อนุมัติเบิกจ่าย (${approvalTierLabel})${cleanRef ? ` · อ้างอิง: ${cleanRef}` : ''}${cleanNote ? ` · ${cleanNote}` : ''}`
          : params.decision === 'rework'
          ? `SA Admin ส่งกลับ Rework: ${cleanNote}`
          : `SA Admin ปฏิเสธรายการ (Reject): ${cleanNote}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `expenses/${params.expense.id}`);
  }
}

export async function fetchExpenseAttachments(expenseId: string): Promise<ExpenseAttachment[]> {
  const path = `expenses/${expenseId}/attachments`;
  try {
    const q = query(collection(db, path), where('expenseId', '==', expenseId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExpenseAttachment, 'id'>),
      }))
      .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchExpenseAuditLogs(expenseId: string): Promise<ExpenseAuditLog[]> {
  const path = `expenses/${expenseId}/auditLogs`;
  try {
    const q = query(collection(db, path), where('expenseId', '==', expenseId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ExpenseAuditLog, 'id'>),
      }))
      .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createBranch(params: {
  code: string;
  name: string;
  region?: string;
  storeNo?: string;
  cc?: string;
  storeCode?: string;
  costCenter?: string;
  monthlyBudget: number;
  alertThresholdPercent: number;
  actorUid: string;
  actor?: UserProfile | null;
}): Promise<void> {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
  const cleanName = params.name.trim().slice(0, VALIDATION_LIMITS.BRANCH_NAME_MAX);
  if (cleanCode.length < 2 || cleanCode.length > VALIDATION_LIMITS.BRANCH_CODE_MAX) {
    throw new Error('รหัสสาขา / Cost Center ต้องมี 2–24 ตัวอักษร (ภาษาอังกฤษ/ตัวเลข/-)');
  }
  if (cleanName.length < 2) {
    throw new Error('กรุณาระบุชื่อสาขา');
  }
  if (!Number.isFinite(params.monthlyBudget) || params.monthlyBudget < 0) {
    throw new Error('งบประมาณรายเดือนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  const existingBranchesSnap = await getDocs(collection(db, 'branches'));
  const normalizedNewName = cleanName.toLowerCase();
  const hasDuplicate = existingBranchesSnap.docs.some((d) => {
    const data = d.data() as Branch;
    const existingCode = (data.costCenter || data.code || '').trim().toUpperCase();
    const existingName = (data.name || '').trim().toLowerCase();
    return existingCode === cleanCode || existingName === normalizedNewName;
  });
  if (hasDuplicate) {
    throw new Error(`มีสาขาหรือ Cost Center "${cleanCode}" อยู่ในระบบแล้ว ไม่สามารถสร้างซ้ำได้`);
  }

  const branchId = `branch-${cleanCode.toLowerCase()}`;
  const path = `branches/${branchId}`;
  const cleanRegion = (params.region || '').trim().slice(0, VALIDATION_LIMITS.REGION_MAX);
  const roundedBudget = Math.round(params.monthlyBudget);
  try {
    await setDoc(doc(db, 'branches', branchId), {
      code: cleanCode,
      name: cleanName,
      region: cleanRegion,
      storeNo: (params.storeNo || '').trim().slice(0, 16),
      cc: (params.cc || '').trim().slice(0, 16),
      storeCode: (params.storeCode || '').trim().toUpperCase().slice(0, 16),
      costCenter: (params.costCenter || cleanCode).trim().toUpperCase().slice(0, VALIDATION_LIMITS.COST_CENTER_MAX),
      monthlyBudget: roundedBudget,
      alertThresholdPercent: Math.min(100, Math.max(1, Math.round(params.alertThresholdPercent))),
      isActive: true,
      createdByUid: params.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'branch_created',
      targetCollection: 'branches',
      targetId: branchId,
      targetRef: cleanCode,
      actorUid: params.actorUid,
      actor: params.actor || undefined,
      branchId,
      branchName: cleanName,
      region: cleanRegion,
      amount: roundedBudget,
      status: 'active',
      details: `สร้างสาขาใหม่ ${cleanCode} · ${cleanName} (งบ ${roundedBudget.toLocaleString('th-TH')} บาท)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBranch(branch: Branch, updates: {
  code: string;
  name: string;
  region?: string;
  storeCode?: string;
  costCenter?: string;
  monthlyBudget: number;
  alertThresholdPercent: number;
  isActive: boolean;
  actor?: UserProfile | null;
}): Promise<void> {
  const cleanCode = updates.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');
  const cleanName = updates.name.trim().slice(0, VALIDATION_LIMITS.BRANCH_NAME_MAX);
  if (cleanCode.length < 2 || cleanCode.length > VALIDATION_LIMITS.BRANCH_CODE_MAX) {
    throw new Error('รหัสสาขาต้องมี 2–24 ตัวอักษร');
  }
  if (cleanName.length < 2) {
    throw new Error('กรุณาระบุชื่อสาขา');
  }

  const path = `branches/${branch.id}`;
  const cleanRegion = (updates.region ?? branch.region ?? '').trim().slice(0, VALIDATION_LIMITS.REGION_MAX);
  const nextBudget = Math.max(0, Math.round(updates.monthlyBudget));
  try {
    await updateDoc(doc(db, 'branches', branch.id), {
      code: cleanCode,
      name: cleanName,
      region: cleanRegion,
      storeCode: (updates.storeCode ?? branch.storeCode ?? '').trim().toUpperCase().slice(0, 16),
      costCenter: (updates.costCenter ?? branch.costCenter ?? cleanCode).trim().toUpperCase().slice(0, VALIDATION_LIMITS.COST_CENTER_MAX),
      monthlyBudget: nextBudget,
      alertThresholdPercent: Math.min(100, Math.max(1, Math.round(updates.alertThresholdPercent))),
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'branch_updated',
      targetCollection: 'branches',
      targetId: branch.id,
      targetRef: cleanCode,
      actor: updates.actor || undefined,
      branchId: branch.id,
      branchName: cleanName,
      region: cleanRegion,
      amount: nextBudget,
      status: updates.isActive ? 'active' : 'inactive',
      details: `อัปเดตสาขา ${cleanCode} · ${cleanName} (งบ ${nextBudget.toLocaleString('th-TH')} บาท · ${updates.isActive ? 'เปิดใช้งาน' : 'ปิดชั่วคราว'})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const VALID_APPROVAL_TIERS: ApprovalTierKey[] = [
  '',
  'sa_supervisor',
  'sa_manager',
  'general_manager',
  'managing_director',
];

export async function updateUserRoleAndBranch(params: {
  targetUid: string;
  role: UserRole;
  branchId: string;
  assignedBranchIds?: string[];
  approvalTier?: ApprovalTierKey;
  displayName: string;
  employeeCode?: string;
  salesCode?: string;
  position?: string;
  costCenter?: string;
  region?: string;
  actor?: UserProfile | null;
}): Promise<void> {
  const path = `users/${params.targetUid}`;
  const cleanName = params.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);

  let effectivePrimaryBranchId = params.branchId;
  let cleanBranchIds: string[] | undefined;
  if (params.assignedBranchIds !== undefined) {
    const deduped = Array.from(
      new Set(
        params.assignedBranchIds
          .map((id) => id.trim())
          .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id))
      )
    ).slice(0, 50);
    if (deduped.includes('ALL')) {
      cleanBranchIds = ['ALL'];
      effectivePrimaryBranchId = 'ALL';
    } else {
      cleanBranchIds = deduped;
      effectivePrimaryBranchId = deduped[0] || '';
    }
  }

  const payload: Record<string, unknown> = {
    role: params.role,
    branchId: effectivePrimaryBranchId,
    displayName: cleanName,
    updatedAt: serverTimestamp(),
  };
  if (cleanBranchIds !== undefined) {
    payload.assignedBranchIds = cleanBranchIds;
  }
  if (params.approvalTier !== undefined && VALID_APPROVAL_TIERS.includes(params.approvalTier)) {
    payload.approvalTier = params.approvalTier;
  }
  if (params.employeeCode !== undefined) {
    payload.employeeCode = params.employeeCode.trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX);
  }
  if (params.salesCode !== undefined) {
    payload.salesCode = params.salesCode.trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX);
  }
  if (params.position !== undefined) {
    payload.position = params.position.trim().slice(0, VALIDATION_LIMITS.POSITION_MAX);
  }
  if (params.costCenter !== undefined) {
    payload.costCenter = params.costCenter.trim().slice(0, VALIDATION_LIMITS.COST_CENTER_MAX);
  }
  if (params.region !== undefined) {
    payload.region = params.region.trim().slice(0, VALIDATION_LIMITS.REGION_MAX);
  }

  const branchSummary =
    cleanBranchIds !== undefined
      ? cleanBranchIds.length > 0
        ? cleanBranchIds.join(', ')
        : '-'
      : effectivePrimaryBranchId || '-';

  try {
    await updateDoc(doc(db, 'users', params.targetUid), payload);
    await recordActivityLog({
      actionType: 'user_role_updated',
      targetCollection: 'users',
      targetId: params.targetUid,
      targetRef: cleanName,
      actor: params.actor || undefined,
      branchId: effectivePrimaryBranchId,
      branchName: params.costCenter || branchSummary,
      region: params.region || '',
      amount: 0,
      status: params.role,
      details: `ปรับสิทธิ์ผู้ใช้ ${cleanName} เป็น ${params.role} (สาขา: ${branchSummary}${
        params.approvalTier ? ` · ระดับอนุมัติ ${params.approvalTier}` : ''
      })`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnBranchOrName(params: {
  uid: string;
  role: UserRole;
  displayName: string;
  branchId: string;
  avatarDataUrl?: string;
  signatureDataUrl?: string;
}): Promise<void> {
  const path = `users/${params.uid}`;
  try {
    const payload: Record<string, unknown> = {
      displayName: params.displayName.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      updatedAt: serverTimestamp(),
    };
    if (params.role === 'salesperson' || params.role === 'admin') {
      payload.branchId = params.branchId;
      if (params.role === 'admin') {
        payload.assignedBranchIds = params.branchId ? [params.branchId] : [];
      }
    }
    if (params.avatarDataUrl !== undefined) {
      payload.avatarDataUrl = sanitizeAvatarDataUrl(params.avatarDataUrl);
    }
    if (params.signatureDataUrl !== undefined) {
      payload.signatureDataUrl = sanitizeSignatureDataUrl(params.signatureDataUrl);
    }
    await updateDoc(doc(db, 'users', params.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnAvatar(uid: string, avatarDataUrl: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      avatarDataUrl: sanitizeAvatarDataUrl(avatarDataUrl),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateOwnSignature(uid: string, signatureDataUrl: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      signatureDataUrl: sanitizeSignatureDataUrl(signatureDataUrl),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllNotificationsRead(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      notificationsReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Unable to sync notificationsReadAt:', error);
  }
}

export async function createCustomer(params: {
  code: string;
  name: string;
  actorUid: string;
  actor?: UserProfile | null;
}): Promise<void> {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const cleanName = params.name.trim().slice(0, VALIDATION_LIMITS.CUSTOMER_NAME_MAX);
  if (cleanCode.length < 2 || cleanCode.length > VALIDATION_LIMITS.CUSTOMER_CODE_MAX) {
    throw new Error('รหัสลูกค้าต้องมี 2–40 ตัวอักษร (ภาษาอังกฤษ/ตัวเลข/-/_)');
  }
  if (cleanName.length < 2) {
    throw new Error('กรุณาระบุชื่อลูกค้าอย่างน้อย 2 ตัวอักษร');
  }

  const customerId = `cust-${cleanCode.toLowerCase()}-${Date.now().toString(36).slice(-4)}`;
  const path = `customers/${customerId}`;
  try {
    await setDoc(doc(db, 'customers', customerId), {
      code: cleanCode,
      name: cleanName,
      isActive: true,
      createdByUid: params.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'customer_created',
      targetCollection: 'customers',
      targetId: customerId,
      targetRef: cleanCode,
      actorUid: params.actorUid,
      actor: params.actor || undefined,
      branchId: 'ALL',
      branchName: 'ส่วนกลาง',
      region: 'HQ',
      amount: 0,
      status: 'active',
      details: `เพิ่มลูกค้า ${cleanCode} · ${cleanName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomer(
  customer: Customer,
  updates: {
    code: string;
    name: string;
    isActive: boolean;
    actor?: UserProfile | null;
  }
): Promise<void> {
  const cleanCode = updates.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const cleanName = updates.name.trim().slice(0, VALIDATION_LIMITS.CUSTOMER_NAME_MAX);
  if (cleanCode.length < 2 || cleanCode.length > VALIDATION_LIMITS.CUSTOMER_CODE_MAX) {
    throw new Error('รหัสลูกค้าต้องมี 2–40 ตัวอักษร (ภาษาอังกฤษ/ตัวเลข/-/_)');
  }
  if (cleanName.length < 2) {
    throw new Error('กรุณาระบุชื่อลูกค้าอย่างน้อย 2 ตัวอักษร');
  }

  const path = `customers/${customer.id}`;
  try {
    await updateDoc(doc(db, 'customers', customer.id), {
      code: cleanCode,
      name: cleanName,
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'customer_updated',
      targetCollection: 'customers',
      targetId: customer.id,
      targetRef: cleanCode,
      actor: updates.actor || undefined,
      branchId: 'ALL',
      branchName: 'ส่วนกลาง',
      region: 'HQ',
      amount: 0,
      status: updates.isActive ? 'active' : 'inactive',
      details: `แก้ไขข้อมูลลูกค้า ${cleanCode} · ${cleanName} (${updates.isActive ? 'ใช้งาน' : 'ปิดชั่วคราว'})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomer(
  customer: Customer,
  actor?: UserProfile | null
): Promise<void> {
  const path = `customers/${customer.id}`;
  try {
    await deleteDoc(doc(db, 'customers', customer.id));
    await recordActivityLog({
      actionType: 'customer_deleted',
      targetCollection: 'customers',
      targetId: customer.id,
      targetRef: customer.code,
      actor: actor || undefined,
      branchId: 'ALL',
      branchName: 'ส่วนกลาง',
      region: 'HQ',
      amount: 0,
      status: 'deleted',
      details: `ลบลูกค้า ${customer.code} · ${customer.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export const LEGACY_TO_CANONICAL_BRANCH_MAP: Record<string, string> = {
  'branch-bkk-01': 'branch-10qc',
  'branch-cnx-01': 'branch-23qc',
  'branch-kkn-01': 'branch-26qc',
  'branch-ryg-01': 'branch-42qc',
  'branch-hdy-01': 'branch-24qc',
};

const LEGACY_SAMPLE_BRANCH_IDS = Object.keys(LEGACY_TO_CANONICAL_BRANCH_MAP);

export interface DuplicateBranchPair {
  duplicate: Branch;
  target: Branch;
  reason: string;
}

export function findDuplicateBranchPairs(branches: Branch[]): DuplicateBranchPair[] {
  if (branches.length === 0) return [];

  const byId = new Map<string, Branch>();
  branches.forEach((b) => byId.set(b.id, b));

  const pairs: DuplicateBranchPair[] = [];
  const markedDupIds = new Set<string>();

  // 1. Legacy sample branches that duplicate real CSV Cost Center branches
  LEGACY_SAMPLE_BRANCH_IDS.forEach((legacyId) => {
    const legacyBranch = byId.get(legacyId);
    const targetId = LEGACY_TO_CANONICAL_BRANCH_MAP[legacyId];
    const targetBranch = byId.get(targetId);
    if (legacyBranch && targetBranch && legacyBranch.id !== targetBranch.id) {
      markedDupIds.add(legacyBranch.id);
      pairs.push({
        duplicate: legacyBranch,
        target: targetBranch,
        reason: `สาขาตัวอย่างเดิม (ซ้ำกับ ${targetBranch.code})`,
      });
    }
  });

  // 2. Group remaining branches by normalized costCenter / code
  const codeGroups = new Map<string, Branch[]>();
  branches.forEach((b) => {
    if (markedDupIds.has(b.id)) return;
    const key = (b.costCenter || b.code || '').trim().toUpperCase();
    if (!key) return;
    const arr = codeGroups.get(key) || [];
    arr.push(b);
    codeGroups.set(key, arr);
  });

  codeGroups.forEach((group, key) => {
    if (group.length <= 1) return;
    const canonicalId = `branch-${key.toLowerCase()}`;
    const sorted = [...group].sort((a, b) => {
      if (a.id === canonicalId) return -1;
      if (b.id === canonicalId) return 1;
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
    });
    const keeper = sorted[0];
    sorted.slice(1).forEach((dup) => {
      markedDupIds.add(dup.id);
      pairs.push({
        duplicate: dup,
        target: keeper,
        reason: `รหัสสาขา/Cost Center ${key} ซ้ำกัน`,
      });
    });
  });

  // 3. Group remaining branches by exact normalized name
  const nameGroups = new Map<string, Branch[]>();
  branches.forEach((b) => {
    if (markedDupIds.has(b.id)) return;
    const key = (b.name || '').trim().toLowerCase();
    if (!key) return;
    const arr = nameGroups.get(key) || [];
    arr.push(b);
    nameGroups.set(key, arr);
  });

  nameGroups.forEach((group) => {
    if (group.length <= 1) return;
    const sorted = [...group].sort((a, b) => {
      const aCsv = CSV_BRANCH_SEEDS.some((s) => s.id === a.id);
      const bCsv = CSV_BRANCH_SEEDS.some((s) => s.id === b.id);
      if (aCsv !== bCsv) return aCsv ? -1 : 1;
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
    });
    const keeper = sorted[0];
    sorted.slice(1).forEach((dup) => {
      markedDupIds.add(dup.id);
      pairs.push({
        duplicate: dup,
        target: keeper,
        reason: `ชื่อสาขา "${dup.name}" ซ้ำกัน`,
      });
    });
  });

  return pairs;
}

export async function cleanupDuplicateBranches(params: {
  actorUid: string;
}): Promise<{
  removedCount: number;
  removedBranches: string[];
  migratedExpenses: number;
  migratedUsers: number;
  migratedStaff: number;
}> {
  try {
    const branchSnap = await getDocs(collection(db, 'branches'));
    const allBranches: Branch[] = branchSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Branch, 'id'>),
    }));

    // Ensure canonical targets exist for any legacy sample branches still present
    const existingIds = new Set(allBranches.map((b) => b.id));
    for (const legacyId of LEGACY_SAMPLE_BRANCH_IDS) {
      const targetId = LEGACY_TO_CANONICAL_BRANCH_MAP[legacyId];
      if (existingIds.has(legacyId) && !existingIds.has(targetId)) {
        const seed = CSV_BRANCH_SEEDS.find((s) => s.id === targetId);
        if (seed) {
          await setDoc(doc(db, 'branches', seed.id), {
            code: seed.code,
            name: seed.name,
            region: seed.region,
            storeNo: seed.storeNo,
            cc: seed.cc,
            storeCode: seed.storeCode,
            costCenter: seed.costCenter,
            monthlyBudget: seed.monthlyBudget,
            alertThresholdPercent: seed.alertThresholdPercent,
            isActive: true,
            createdByUid: params.actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          allBranches.push({
            id: seed.id,
            code: seed.code,
            name: seed.name,
            region: seed.region,
            storeNo: seed.storeNo,
            cc: seed.cc,
            storeCode: seed.storeCode,
            costCenter: seed.costCenter,
            monthlyBudget: seed.monthlyBudget,
            alertThresholdPercent: seed.alertThresholdPercent,
            isActive: true,
            createdByUid: params.actorUid,
            createdAt: null,
            updatedAt: null,
          });
          existingIds.add(seed.id);
        }
      }
    }

    const pairs = findDuplicateBranchPairs(allBranches);
    if (pairs.length === 0) {
      return {
        removedCount: 0,
        removedBranches: [],
        migratedExpenses: 0,
        migratedUsers: 0,
        migratedStaff: 0,
      };
    }

    let batch = writeBatch(db);
    let opCount = 0;
    const batches = [batch];
    const pushOp = (fn: (b: ReturnType<typeof writeBatch>) => void) => {
      if (opCount >= 400) {
        batch = writeBatch(db);
        batches.push(batch);
        opCount = 0;
      }
      fn(batch);
      opCount += 1;
    };

    let migratedExpenses = 0;
    let migratedUsers = 0;
    let migratedStaff = 0;
    const removedBranches: string[] = [];

    for (const { duplicate, target } of pairs) {
      const targetCostCenter = target.costCenter || target.code;

      const [expSnap, userSnap, staffSnap] = await Promise.all([
        getDocs(query(collection(db, 'expenses'), where('branchId', '==', duplicate.id))),
        getDocs(query(collection(db, 'users'), where('branchId', '==', duplicate.id))),
        getDocs(query(collection(db, 'staffDirectory'), where('branchId', '==', duplicate.id))),
      ]);

      expSnap.docs.forEach((d) => {
        migratedExpenses += 1;
        pushOp((b) =>
          b.update(d.ref, {
            branchId: target.id,
            branchName: target.name,
            costCenter: targetCostCenter,
            region: target.region || '',
            updatedAt: serverTimestamp(),
          })
        );
      });

      userSnap.docs.forEach((d) => {
        migratedUsers += 1;
        pushOp((b) =>
          b.update(d.ref, {
            branchId: target.id,
            costCenter: targetCostCenter,
            region: target.region || '',
            updatedAt: serverTimestamp(),
          })
        );
      });

      staffSnap.docs.forEach((d) => {
        migratedStaff += 1;
        pushOp((b) =>
          b.update(d.ref, {
            branchId: target.id,
            branchName: target.name,
            costCenter: targetCostCenter,
            region: target.region || 'HQ',
            updatedAt: serverTimestamp(),
          })
        );
      });

      pushOp((b) => b.delete(doc(db, 'branches', duplicate.id)));
      removedBranches.push(`${duplicate.code} (${duplicate.name})`);
    }

    for (const b of batches) {
      await b.commit();
    }

    await recordActivityLog({
      actionType: 'branch_deleted',
      targetCollection: 'branches',
      targetId: 'deduplicate',
      targetRef: `${pairs.length} สาขา`,
      actorUid: params.actorUid,
      branchId: 'ALL',
      branchName: 'ทุกสาขา',
      region: 'HQ',
      amount: 0,
      status: 'cleaned',
      details: `รวม/ลบสาขาซ้ำ ${pairs.length} สาขา (${removedBranches.join(', ')}) · ย้าย ${migratedExpenses} ใบเบิก, ${migratedUsers} ผู้ใช้, ${migratedStaff} พนักงาน`,
    });

    return {
      removedCount: pairs.length,
      removedBranches,
      migratedExpenses,
      migratedUsers,
      migratedStaff,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'branches');
  }
}

export async function deleteSingleBranch(params: {
  branch: Branch;
  migrateToBranch?: Branch;
  actor?: UserProfile | null;
}): Promise<{ migratedCount: number }> {
  const { branch, migrateToBranch } = params;
  const path = `branches/${branch.id}`;
  try {
    const [expSnap, userSnap, staffSnap] = await Promise.all([
      getDocs(query(collection(db, 'expenses'), where('branchId', '==', branch.id))),
      getDocs(query(collection(db, 'users'), where('branchId', '==', branch.id))),
      getDocs(query(collection(db, 'staffDirectory'), where('branchId', '==', branch.id))),
    ]);

    const refCount = expSnap.size + userSnap.size + staffSnap.size;
    if (refCount > 0 && !migrateToBranch) {
      throw new Error(
        `ไม่สามารถลบ "${branch.name}" ได้โดยตรง เนื่องจากมีข้อมูลอ้างอิงอยู่ (${expSnap.size} ใบเบิก, ${userSnap.size} ผู้ใช้, ${staffSnap.size} พนักงาน) กรุณาใช้ "ลบสาขาที่ซ้ำ" หรือปิดใช้งานชั่วคราวแทน`
      );
    }

    if (refCount === 0) {
      await deleteDoc(doc(db, 'branches', branch.id));
      await recordActivityLog({
        actionType: 'branch_deleted',
        targetCollection: 'branches',
        targetId: branch.id,
        targetRef: branch.code,
        actor: params.actor || undefined,
        branchId: branch.id,
        branchName: branch.name,
        region: branch.region || '',
        amount: 0,
        status: 'deleted',
        details: `ลบสาขา ${branch.code} · ${branch.name}`,
      });
      return { migratedCount: 0 };
    }

    const target = migrateToBranch!;
    const targetCostCenter = target.costCenter || target.code;
    let batch = writeBatch(db);
    let opCount = 0;
    const batches = [batch];
    const pushOp = (fn: (b: ReturnType<typeof writeBatch>) => void) => {
      if (opCount >= 400) {
        batch = writeBatch(db);
        batches.push(batch);
        opCount = 0;
      }
      fn(batch);
      opCount += 1;
    };

    expSnap.docs.forEach((d) =>
      pushOp((b) =>
        b.update(d.ref, {
          branchId: target.id,
          branchName: target.name,
          costCenter: targetCostCenter,
          region: target.region || '',
          updatedAt: serverTimestamp(),
        })
      )
    );
    userSnap.docs.forEach((d) =>
      pushOp((b) =>
        b.update(d.ref, {
          branchId: target.id,
          costCenter: targetCostCenter,
          region: target.region || '',
          updatedAt: serverTimestamp(),
        })
      )
    );
    staffSnap.docs.forEach((d) =>
      pushOp((b) =>
        b.update(d.ref, {
          branchId: target.id,
          branchName: target.name,
          costCenter: targetCostCenter,
          region: target.region || 'HQ',
          updatedAt: serverTimestamp(),
        })
      )
    );

    pushOp((b) => b.delete(doc(db, 'branches', branch.id)));
    for (const b of batches) {
      await b.commit();
    }
    await recordActivityLog({
      actionType: 'branch_deleted',
      targetCollection: 'branches',
      targetId: branch.id,
      targetRef: branch.code,
      actor: params.actor || undefined,
      branchId: branch.id,
      branchName: branch.name,
      region: branch.region || '',
      amount: 0,
      status: 'deleted_migrated',
      details: `ลบสาขา ${branch.code} · ${branch.name} และโอนข้อมูลอ้างอิง ${refCount} รายการไปยัง ${target.code}`,
    });
    return { migratedCount: refCount };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('ไม่สามารถลบ')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMasterSeedsToFirestore(params: {
  actorUid: string;
  actor?: UserProfile | null;
  branchSeeds?: CsvBranchSeed[];
  staffSeeds?: CsvStaffSeed[];
  deactivateLegacySamples?: boolean;
}): Promise<{ branchesCount: number; staffCount: number }> {
  const branchSeeds = params.branchSeeds ?? CSV_BRANCH_SEEDS;
  const staffSeeds = params.staffSeeds ?? CSV_STAFF_SEEDS;

  try {
    const [existingBranchSnap, existingStaffSnap] = await Promise.all([
      getDocs(collection(db, 'branches')),
      getDocs(collection(db, 'staffDirectory')),
    ]);

    const existingBranchMap = new Map<string, Branch>();
    existingBranchSnap.docs.forEach((d) => {
      existingBranchMap.set(d.id, { id: d.id, ...(d.data() as Omit<Branch, 'id'>) });
    });

    const existingStaffIds = new Set(existingStaffSnap.docs.map((d) => d.id));

    type BatchOp = () => void;
    const ops: BatchOp[] = [];
    let batch = writeBatch(db);
    let opCount = 0;
    const batches = [batch];

    const pushOp = (fn: (b: ReturnType<typeof writeBatch>) => void) => {
      if (opCount >= 400) {
        batch = writeBatch(db);
        batches.push(batch);
        opCount = 0;
      }
      fn(batch);
      opCount += 1;
    };

    branchSeeds.forEach((seed) => {
      const ref = doc(db, 'branches', seed.id);
      const existing = existingBranchMap.get(seed.id);
      if (existing) {
        pushOp((b) =>
          b.update(ref, {
            code: seed.code,
            name: seed.name,
            region: seed.region,
            storeNo: seed.storeNo,
            cc: seed.cc,
            storeCode: seed.storeCode,
            costCenter: seed.costCenter,
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        pushOp((b) =>
          b.set(ref, {
            code: seed.code,
            name: seed.name,
            region: seed.region,
            storeNo: seed.storeNo,
            cc: seed.cc,
            storeCode: seed.storeCode,
            costCenter: seed.costCenter,
            monthlyBudget: seed.monthlyBudget,
            alertThresholdPercent: seed.alertThresholdPercent,
            isActive: true,
            createdByUid: params.actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    });

    staffSeeds.forEach((staff) => {
      const ref = doc(db, 'staffDirectory', staff.id);
      const payload = {
        employeeCode: staff.employeeCode,
        salesCode: staff.salesCode,
        nameTh: staff.nameTh,
        nameEn: staff.nameEn,
        position: staff.position,
        suggestedRole: staff.suggestedRole,
        region: staff.region,
        branchId: staff.branchId,
        branchName: staff.branchName,
        storeCode: staff.storeCode,
        costCenter: staff.costCenter,
        email: staff.email,
        status: staff.status,
        listCheckResult: staff.listCheckResult,
        isActive: staff.isActive,
        lastUpdate: staff.lastUpdate,
        updatedAt: serverTimestamp(),
      };

      if (existingStaffIds.has(staff.id)) {
        pushOp((b) => b.update(ref, payload));
      } else {
        pushOp((b) =>
          b.set(ref, {
            ...payload,
            createdByUid: params.actorUid,
            createdAt: serverTimestamp(),
          })
        );
      }
    });

    void ops;
    for (const b of batches) {
      await b.commit();
    }

    if (params.deactivateLegacySamples) {
      await cleanupDuplicateBranches({ actorUid: params.actorUid });
    }

    await recordActivityLog({
      actionType: 'master_synced',
      targetCollection: 'staffDirectory',
      targetId: 'csv-master-sync',
      targetRef: `${branchSeeds.length} สาขา / ${staffSeeds.length} คน`,
      actorUid: params.actorUid,
      actor: params.actor || undefined,
      branchId: 'ALL',
      branchName: 'ทุกสาขา',
      region: 'HQ',
      amount: 0,
      status: 'synced',
      details: `ซิงค์ข้อมูลสาขา ${branchSeeds.length} สาขา และทำเนียบพนักงาน ${staffSeeds.length} รายชื่อ`,
    });

    return { branchesCount: branchSeeds.length, staffCount: staffSeeds.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'branches/staffDirectory');
  }
}

export async function createStaffMember(params: {
  employeeCode: string;
  salesCode: string;
  nameTh: string;
  nameEn: string;
  position: string;
  branch: Branch;
  email: string;
  actorUid: string;
  actor?: UserProfile | null;
}): Promise<void> {
  const empCode = params.employeeCode.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const nameTh = params.nameTh.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
  const position = params.position.trim().slice(0, VALIDATION_LIMITS.POSITION_MAX);
  const costCenter = (params.branch.costCenter || params.branch.code).trim();
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  if (!empCode) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!nameTh) throw new Error('กรุณาระบุชื่อ-นามสกุล (ภาษาไทย)');
  if (!position) throw new Error('กรุณาระบุตำแหน่งงาน');
  if (cleanEmail && !cleanEmail.endsWith('@metrocat.com')) {
    throw new Error('อีเมลองค์กรของพนักงานต้องลงท้ายด้วย @metrocat.com เท่านั้น');
  }

  const staffId = `staff-${empCode.toLowerCase()}-${costCenter.toLowerCase()}-${Date.now().toString(36).slice(-3)}`;
  const path = `staffDirectory/${staffId}`;
  try {
    await setDoc(doc(db, 'staffDirectory', staffId), {
      employeeCode: empCode.slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
      salesCode: params.salesCode.trim().slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX),
      nameTh,
      nameEn: params.nameEn.trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX),
      position,
      suggestedRole: mapPositionToSuggestedRole(position),
      region: params.branch.region || 'HQ',
      branchId: params.branch.id,
      branchName: params.branch.name,
      storeCode: params.branch.storeCode || '',
      costCenter,
      email: cleanEmail,
      status: 'Active',
      listCheckResult: 'เพิ่มในระบบโดยผู้ดูแล',
      isActive: true,
      lastUpdate: new Date().toLocaleDateString('en-US'),
      createdByUid: params.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'staff_created',
      targetCollection: 'staffDirectory',
      targetId: staffId,
      targetRef: empCode,
      actorUid: params.actorUid,
      actor: params.actor || undefined,
      branchId: params.branch.id,
      branchName: params.branch.name,
      region: params.branch.region || 'HQ',
      amount: 0,
      status: 'Active',
      details: `เพิ่มพนักงาน ${empCode} · ${nameTh} (${position}) · ${cleanEmail || 'ยังไม่ระบุอีเมล'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStaffMemberStatus(
  staff: StaffMember,
  updates: { isActive: boolean; listCheckResult?: string; actor?: UserProfile | null }
): Promise<void> {
  const path = `staffDirectory/${staff.id}`;
  const nextResult = updates.listCheckResult ?? (updates.isActive ? 'อยู่ในรายชื่อทีมขาย' : 'ลาออกแล้ว');
  try {
    await updateDoc(doc(db, 'staffDirectory', staff.id), {
      isActive: updates.isActive,
      status: updates.isActive ? 'Active' : 'Inactive',
      listCheckResult: nextResult,
      updatedAt: serverTimestamp(),
    });
    await recordActivityLog({
      actionType: 'staff_updated',
      targetCollection: 'staffDirectory',
      targetId: staff.id,
      targetRef: staff.employeeCode,
      actor: updates.actor || undefined,
      branchId: staff.branchId,
      branchName: staff.branchName,
      region: staff.region,
      amount: 0,
      status: updates.isActive ? 'Active' : 'Inactive',
      details: `ปรับสถานะพนักงาน ${staff.employeeCode} · ${staff.nameTh} เป็น ${updates.isActive ? 'ปฏิบัติงาน' : 'ปิดใช้งาน/ลาออก'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStaffMember(
  staff: StaffMember,
  actor?: UserProfile | null
): Promise<void> {
  const path = `staffDirectory/${staff.id}`;
  try {
    await deleteDoc(doc(db, 'staffDirectory', staff.id));
    await recordActivityLog({
      actionType: 'staff_deleted',
      targetCollection: 'staffDirectory',
      targetId: staff.id,
      targetRef: staff.employeeCode,
      actor: actor || undefined,
      branchId: staff.branchId,
      branchName: staff.branchName,
      region: staff.region,
      amount: 0,
      status: 'deleted',
      details: `ลบรายชื่อพนักงาน ${staff.employeeCode} · ${staff.nameTh}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function parseMetroCatCsvText(csvText: string): {
  branchSeeds: CsvBranchSeed[];
  staffSeeds: CsvStaffSeed[];
} {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('ไฟล์ CSV ไม่มีข้อมูลรายชื่อ');
  }

  const normalizeCell = (v: string | undefined) =>
    (v || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();

  const normalizeRegion = (r: string) => {
    if (r === 'Lower Northeast') return 'Lower NE';
    if (r === 'Upper Northeast') return 'Upper NE';
    if (r === 'Bangkok Metro') return 'HQ';
    return r || 'HQ';
  };

  const normalizeBranch = (b: string) => {
    if (b === 'Nakhornpathom') return 'Nakornpathom';
    if (b === 'Surat') return 'Suratthani';
    return b;
  };

  const rows = lines
    .slice(1)
    .map((line) => line.split(',').map(normalizeCell))
    .filter((cols) => cols.length >= 11 && cols[5] && cols[7] && cols[10]);

  if (rows.length === 0) {
    throw new Error('ไม่พบข้อมูลพนักงานที่ถูกต้องตามโครงสร้างไฟล์ Sales & Store CSV');
  }

  const storeMap = new Map<string, CsvBranchSeed>();
  for (const r of rows) {
    const region = normalizeRegion(r[0]);
    const branchRaw = normalizeBranch(r[1]);
    const storeNo = r[2];
    const cc = r[3];
    const storeCode = r[4] || (r[10] === '42QC' ? 'RY' : '');
    const costCenter = r[10].toUpperCase();

    if (!storeMap.has(costCenter)) {
      let displayName = branchRaw;
      if (costCenter === '02FI') displayName = 'BANGKOK METRO (02FI)';
      else if (costCenter === '02PA') displayName = 'BANGKOK METRO (02PA)';
      else if (costCenter === '10QC') displayName = 'HQ สำนักงานใหญ่ (10QC)';
      else if (costCenter === '52QC') displayName = 'Nakornpathom (NP)';
      else if (costCenter === '62QC') displayName = 'Nakornpathom (NS)';
      else if (storeCode) displayName = `${branchRaw} (${storeCode})`;

      storeMap.set(costCenter, {
        id: `branch-${costCenter.toLowerCase()}`,
        code: costCenter,
        name: displayName,
        region,
        storeNo,
        cc,
        storeCode,
        costCenter,
        monthlyBudget: ['10QC', '02FI', '02PA'].includes(costCenter) ? 150000 : 80000,
        alertThresholdPercent: 80,
      });
    }
  }

  const seenStaffIds = new Set<string>();
  const staffSeeds: CsvStaffSeed[] = [];

  rows.forEach((r, idx) => {
    const region = normalizeRegion(r[0]);
    const costCenter = r[10].toUpperCase();
    const branchSeed = storeMap.get(costCenter)!;
    const employeeCode = r[5];
    const salesCode = r[6] || '';
    const nameTh = r[7];
    const nameEn = r[8] || '';
    const position = r[9] || 'PSS';
    const email = (r[11] || '').toLowerCase();
    const status = r[12] || 'Active';
    const lastUpdate = r[13] || '';
    const listCheckResult = r[14] || '';
    const isResigned = listCheckResult.includes('ลาออก');

    let id = `staff-${employeeCode.toLowerCase()}-${costCenter.toLowerCase()}`;
    if (seenStaffIds.has(id)) {
      id = `${id}-${idx}`;
    }
    seenStaffIds.add(id);

    staffSeeds.push({
      id,
      employeeCode,
      salesCode,
      nameTh,
      nameEn,
      position,
      suggestedRole: mapPositionToSuggestedRole(position),
      region,
      branchId: branchSeed.id,
      branchName: branchSeed.name,
      storeCode: branchSeed.storeCode,
      costCenter,
      email,
      status,
      listCheckResult,
      isActive: status.toLowerCase() === 'active' && !isResigned,
      lastUpdate,
    });
  });

  return {
    branchSeeds: Array.from(storeMap.values()),
    staffSeeds,
  };
}


