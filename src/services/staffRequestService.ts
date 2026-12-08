import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  CSV_BRANCH_SEEDS,
  CSV_STAFF_SEEDS,
  CsvStaffSeed,
  mapPositionToSuggestedRole,
} from '../data/metroCatMasterData';
import {
  HR_UPDATE_SHEET_SEEDS,
  HrUpdateSheetSeed,
  SHEET_STAFF_UPDATES,
} from '../data/partsSalesmanSheetSeed';
import { Branch, PendingAttachmentDraft, StaffMember, UserProfile, UserRole, VALIDATION_LIMITS } from '../types/expense';
import {
  AccountChecklistKey,
  ALL_ACCOUNT_CHECKLIST_KEYS,
  computeDefaultSlaDate,
  REQUEST_TYPE_META,
  STAFF_REQ_LIMITS,
  StaffRequest,
  StaffRequestAttachment,
  StaffRequestAuditAction,
  StaffRequestAuditLog,
  StaffRequestPriority,
  StaffRequestStatus,
  StaffRequestType,
} from '../types/staffRequest';
import { addActivityLogToBatch, recordActivityLog } from './expenseService';
import { formatExpenseDateKey, generateStaffRequestNumber, getTodayIsoDate } from '../utils/format';
import {
  buildUsedSalesCodeRegistry,
  checkDuplicateSalesCode,
  isValidThreeDigitSalesCode,
} from '../utils/salesCode';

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

function sanitizeAccountList(list: string[] | undefined): AccountChecklistKey[] {
  const validSet = new Set<string>(ALL_ACCOUNT_CHECKLIST_KEYS);
  return Array.from(new Set((list || []).filter((k) => validSet.has(k))))
    .slice(0, STAFF_REQ_LIMITS.MAX_CHECKLIST_ITEMS) as AccountChecklistKey[];
}

function resolveActorName(actor: Pick<UserProfile, 'displayName' | 'email'>, fallback = 'ผู้ใช้งานระบบ'): string {
  return (actor.displayName || actor.email || fallback).trim().slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX) || fallback;
}

export async function allocateNextStaffRequestNumber(): Promise<string> {
  const now = new Date();
  const dateKey = formatExpenseDateKey(now);
  const counterRef = doc(db, 'counters', `staff_req_${dateKey}`);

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
    return generateStaffRequestNumber(seq, now);
  } catch (err) {
    console.warn('Staff request counter transaction fallback:', err);
    const fallbackSeq = ((now.getHours() * 60 + now.getMinutes()) % 900) + 100;
    return generateStaffRequestNumber(fallbackSeq, now);
  }
}

export interface SubmitStaffRequestInput {
  requestType: StaffRequestType;
  priority: StaffRequestPriority;
  effectiveDate: string;
  slaDueDate?: string;
  staffId?: string;
  employeeCode: string;
  salesCode?: string;
  staffNameTh: string;
  staffNameEn?: string;
  phone?: string;
  position: string;
  previousPosition?: string;
  corporateEmail?: string;
  fromBranchId?: string;
  fromBranchName?: string;
  fromCostCenter?: string;
  fromRegion?: string;
  targetBranchId: string;
  targetBranchName: string;
  targetCostCenter?: string;
  targetRegion?: string;
  requestedAccounts: AccountChecklistKey[];
  hrNote?: string;
  hrSignatureDataUrl?: string;
  attachments?: PendingAttachmentDraft[];
  actor: UserProfile;
  staffDirectory?: StaffMember[];
  existingRequests?: StaffRequest[];
}

function assertNoDuplicateNewHireSalesCode(params: {
  requestType: StaffRequestType;
  salesCode: string;
  employeeCode: string;
  staffId?: string;
  requestId?: string;
  staffDirectory?: StaffMember[];
  existingRequests?: StaffRequest[];
}) {
  const cleanCode = (params.salesCode || '').trim().toUpperCase();
  if (!cleanCode) return;
  if (!isValidThreeDigitSalesCode(cleanCode)) {
    if (params.requestType === 'new_hire') {
      throw new Error('รหัสพนักงานขาย (Sales Code) ต้องเป็นตัวเลข 3 หลัก (100–999)');
    }
    return;
  }
  const registry = buildUsedSalesCodeRegistry(
    params.staffDirectory || [],
    params.existingRequests || []
  );
  const check = checkDuplicateSalesCode(cleanCode, registry, {
    excludeStaffId: params.staffId,
    excludeRequestId: params.requestId,
    excludeEmployeeCode: params.requestType === 'new_hire' ? undefined : params.employeeCode,
  });
  if (check.isDuplicate && check.primaryConflict) {
    const c = check.primaryConflict;
    throw new Error(
      `รหัสขาย ${cleanCode} ถูกใช้งานไปแล้วโดย ${c.nameTh}${c.employeeCode ? ` (EMP ${c.employeeCode})` : ''} ไม่สามารถใช้ซ้ำได้`
    );
  }
}

export async function submitStaffRequest(input: SubmitStaffRequestInput): Promise<{ id: string; requestNo: string }> {
  const employeeCode = input.employeeCode.trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.EMPLOYEE_CODE_MAX);
  const staffNameTh = input.staffNameTh.trim().slice(0, STAFF_REQ_LIMITS.NAME_MAX);
  const staffNameEn = (input.staffNameEn || '').trim().slice(0, STAFF_REQ_LIMITS.NAME_MAX);
  const position = input.position.trim().slice(0, STAFF_REQ_LIMITS.POSITION_MAX);
  const effectiveDate = input.effectiveDate.trim();
  const slaDueDate = (input.slaDueDate || computeDefaultSlaDate(effectiveDate, input.priority)).trim();
  const requestedAccounts = sanitizeAccountList(input.requestedAccounts);

  if (!employeeCode) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (staffNameTh.length < 2) throw new Error('กรุณาระบุชื่อ-นามสกุลพนักงานอย่างน้อย 2 ตัวอักษร');
  if (!position) throw new Error('กรุณาระบุตำแหน่งงาน');
  if (!input.targetBranchId) throw new Error('กรุณาเลือกสาขาเป้าหมาย / สาขาประจำ');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw new Error('กรุณาระบุวันที่มีผล (YYYY-MM-DD)');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slaDueDate)) throw new Error('กรุณาระบุกำหนดเวลา SLA (YYYY-MM-DD)');

  assertNoDuplicateNewHireSalesCode({
    requestType: input.requestType,
    salesCode: input.salesCode || '',
    employeeCode,
    staffId: input.staffId,
    staffDirectory: input.staffDirectory,
    existingRequests: input.existingRequests,
  });

  const attachments = (input.attachments || []).slice(0, STAFF_REQ_LIMITS.MAX_ATTACHMENTS);
  const requestNo = await allocateNextStaffRequestNumber();
  const requestRef = doc(collection(db, 'staffRequests'));
  const actorName = resolveActorName(input.actor);

  const batch = writeBatch(db);
  batch.set(requestRef, {
    requestNo,
    requestType: input.requestType,
    priority: input.priority,
    effectiveDate,
    slaDueDate,
    staffId: (input.staffId || '').trim().slice(0, 128),
    employeeCode,
    salesCode: (input.salesCode || '').trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.SALES_CODE_MAX),
    staffNameTh,
    staffNameEn,
    phone: (input.phone || '').trim().slice(0, STAFF_REQ_LIMITS.PHONE_MAX),
    position,
    previousPosition: (input.previousPosition || '').trim().slice(0, STAFF_REQ_LIMITS.POSITION_MAX),
    corporateEmail: (input.corporateEmail || '').trim().toLowerCase().slice(0, STAFF_REQ_LIMITS.EMAIL_MAX),
    fromBranchId: (input.fromBranchId || '').trim().slice(0, 128),
    fromBranchName: (input.fromBranchName || '').trim().slice(0, 120),
    fromCostCenter: (input.fromCostCenter || '').trim().slice(0, 24),
    fromRegion: (input.fromRegion || '').trim().slice(0, 40),
    targetBranchId: input.targetBranchId.trim().slice(0, 128),
    targetBranchName: input.targetBranchName.trim().slice(0, 120),
    targetCostCenter: (input.targetCostCenter || '').trim().slice(0, 24),
    targetRegion: (input.targetRegion || '').trim().slice(0, 40),
    requestedAccounts,
    completedAccounts: [],
    accountRefNote: '',
    status: 'pending_sa' satisfies StaffRequestStatus,
    hrNote: (input.hrNote || '').trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX),
    saNote: '',
    reworkReason: '',
    attachmentCount: attachments.length,
    submittedByUid: input.actor.uid,
    submittedByName: actorName,
    submittedByEmail: (input.actor.email || '').trim().toLowerCase().slice(0, 160),
    hrSignatureDataUrl: sanitizeSignatureDataUrl(input.hrSignatureDataUrl),
    saAssignedUid: '',
    saAssignedName: '',
    saActionByName: '',
    saSignatureDataUrl: '',
    acceptedAtMs: 0,
    completedAtMs: 0,
    staffSynced: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  attachments.forEach((att, idx) => {
    const attRef = doc(collection(db, 'staffRequests', requestRef.id, 'attachments'));
    batch.set(attRef, {
      requestId: requestRef.id,
      fileName: (att.fileName || `doc-${idx + 1}`).slice(0, 180),
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      fileSizeBytes: att.fileSizeBytes,
      uploadedByUid: input.actor.uid,
      createdAt: serverTimestamp(),
    });
  });

  const auditRef = doc(collection(db, 'staffRequests', requestRef.id, 'auditLogs'));
  batch.set(auditRef, {
    requestId: requestRef.id,
    action: 'submitted' satisfies StaffRequestAuditAction,
    actorUid: input.actor.uid,
    actorName,
    actorRole: input.actor.role,
    note: `${REQUEST_TYPE_META[input.requestType].shortLabel} · ${staffNameTh} (${employeeCode}) · สาขา ${input.targetCostCenter || input.targetBranchName}`,
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_submitted',
    targetCollection: 'staffRequests',
    targetId: requestRef.id,
    targetRef: requestNo,
    actorUid: input.actor.uid,
    actor: input.actor,
    branchId: input.targetBranchId,
    branchName: input.targetBranchName,
    region: input.targetRegion || '',
    amount: 0,
    status: 'pending_sa',
    details: `HR แจ้งเรื่อง "${REQUEST_TYPE_META[input.requestType].label}" สำหรับ ${staffNameTh} (${employeeCode}) · มีผล ${effectiveDate}`,
  });

  try {
    await batch.commit();
    return { id: requestRef.id, requestNo };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staffRequests/${requestRef.id}`);
    throw err;
  }
}

export async function resubmitOrEditStaffRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
  updates: Omit<SubmitStaffRequestInput, 'requestType' | 'actor' | 'attachments'>;
  newAttachments?: PendingAttachmentDraft[];
  removedAttachmentIds?: string[];
  adminOverrideStatus?: StaffRequestStatus;
  staffDirectory?: StaffMember[];
  existingRequests?: StaffRequest[];
}): Promise<void> {
  const { request, actor, updates } = params;
  const isAdmin = actor.role === 'admin';
  const actorName = resolveActorName(actor);

  const employeeCode = updates.employeeCode.trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.EMPLOYEE_CODE_MAX);
  const staffNameTh = updates.staffNameTh.trim().slice(0, STAFF_REQ_LIMITS.NAME_MAX);
  const position = updates.position.trim().slice(0, STAFF_REQ_LIMITS.POSITION_MAX);
  const effectiveDate = updates.effectiveDate.trim();
  const slaDueDate = (updates.slaDueDate || request.slaDueDate || computeDefaultSlaDate(effectiveDate, updates.priority)).trim();
  const requestedAccounts = sanitizeAccountList(updates.requestedAccounts);

  if (!employeeCode) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (staffNameTh.length < 2) throw new Error('กรุณาระบุชื่อ-นามสกุลอย่างน้อย 2 ตัวอักษร');
  if (!position) throw new Error('กรุณาระบุตำแหน่งงาน');
  if (!updates.targetBranchId) throw new Error('กรุณาเลือกสาขา');

  assertNoDuplicateNewHireSalesCode({
    requestType: request.requestType,
    salesCode: updates.salesCode || '',
    employeeCode,
    staffId: updates.staffId || request.staffId,
    requestId: request.id,
    staffDirectory: params.staffDirectory || updates.staffDirectory,
    existingRequests: params.existingRequests || updates.existingRequests,
  });

  const newAtts = (params.newAttachments || []).slice(0, STAFF_REQ_LIMITS.MAX_ATTACHMENTS);
  const removedIds = params.removedAttachmentIds || [];
  const nextAttachmentCount = Math.max(
    0,
    Math.min(10, request.attachmentCount - removedIds.length + newAtts.length)
  );

  const canOverrideStatus = isAdmin || actor.role === 'hr' || actor.role === 'parts_sa';
  const nextStatus: StaffRequestStatus =
    canOverrideStatus && params.adminOverrideStatus
      ? params.adminOverrideStatus
      : request.status === 'rework_hr'
      ? 'pending_sa'
      : request.status;

  const batch = writeBatch(db);
  const reqRef = doc(db, 'staffRequests', request.id);

  const updatePayload: Record<string, unknown> = {
    priority: updates.priority,
    effectiveDate,
    slaDueDate,
    staffId: (updates.staffId || '').trim().slice(0, 128),
    employeeCode,
    salesCode: (updates.salesCode || '').trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.SALES_CODE_MAX),
    staffNameTh,
    staffNameEn: (updates.staffNameEn || '').trim().slice(0, STAFF_REQ_LIMITS.NAME_MAX),
    phone: (updates.phone || '').trim().slice(0, STAFF_REQ_LIMITS.PHONE_MAX),
    position,
    previousPosition: (updates.previousPosition || '').trim().slice(0, STAFF_REQ_LIMITS.POSITION_MAX),
    corporateEmail: (updates.corporateEmail || '').trim().toLowerCase().slice(0, STAFF_REQ_LIMITS.EMAIL_MAX),
    fromBranchId: (updates.fromBranchId || '').trim().slice(0, 128),
    fromBranchName: (updates.fromBranchName || '').trim().slice(0, 120),
    fromCostCenter: (updates.fromCostCenter || '').trim().slice(0, 24),
    fromRegion: (updates.fromRegion || '').trim().slice(0, 40),
    targetBranchId: updates.targetBranchId.trim().slice(0, 128),
    targetBranchName: updates.targetBranchName.trim().slice(0, 120),
    targetCostCenter: (updates.targetCostCenter || '').trim().slice(0, 24),
    targetRegion: (updates.targetRegion || '').trim().slice(0, 40),
    requestedAccounts,
    hrNote: (updates.hrNote || '').trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX),
    hrSignatureDataUrl: sanitizeSignatureDataUrl(updates.hrSignatureDataUrl ?? request.hrSignatureDataUrl),
    attachmentCount: nextAttachmentCount,
    status: nextStatus,
    reworkReason: nextStatus === 'rework_hr' ? request.reworkReason : '',
    updatedAt: serverTimestamp(),
  };

  batch.update(reqRef, updatePayload);

  removedIds.forEach((attId) => {
    batch.delete(doc(db, 'staffRequests', request.id, 'attachments', attId));
  });
  newAtts.forEach((att, idx) => {
    const attRef = doc(collection(db, 'staffRequests', request.id, 'attachments'));
    batch.set(attRef, {
      requestId: request.id,
      fileName: (att.fileName || `doc-${idx + 1}`).slice(0, 180),
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      fileSizeBytes: att.fileSizeBytes,
      uploadedByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  });

  const auditAction: StaffRequestAuditAction =
    request.status === 'rework_hr' && nextStatus === 'pending_sa' ? 'resubmitted' : 'admin_updated';
  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: auditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note:
      auditAction === 'resubmitted'
        ? `HR แก้ไขข้อมูลและส่งเรื่องกลับให้ Parts MKT SA (${staffNameTh})`
        : `ผู้ดูแลระบบแก้ไขข้อมูลคำขอ (${staffNameTh})`,
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: auditAction === 'resubmitted' ? 'staff_request_resubmitted' : 'staff_request_edited',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: updates.targetBranchId,
    branchName: updates.targetBranchName,
    region: updates.targetRegion || '',
    amount: 0,
    status: nextStatus,
    details: `${auditAction === 'resubmitted' ? 'HR ส่งเรื่องแก้ไขซ้ำ' : 'แก้ไขคำขอ'} · ${request.requestNo} (${staffNameTh})`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function saAcceptRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
  saNote?: string;
}): Promise<void> {
  const { request, actor, saNote } = params;
  const actorName = resolveActorName(actor);
  const nowMs = request.acceptedAtMs > 0 ? request.acceptedAtMs : Date.now();
  const noteClean = (saNote !== undefined ? saNote : request.saNote || '').trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX);

  const batch = writeBatch(db);
  batch.update(doc(db, 'staffRequests', request.id), {
    status: 'in_progress' satisfies StaffRequestStatus,
    saAssignedUid: actor.uid,
    saAssignedName: actorName,
    acceptedAtMs: nowMs,
    saNote: noteClean,
    reworkReason: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: 'sa_accepted' satisfies StaffRequestAuditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note: noteClean || `Parts MKT SA (${actorName}) รับเรื่องเข้าคิวงานแล้ว`,
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_accepted',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: request.targetBranchId,
    branchName: request.targetBranchName,
    region: request.targetRegion || '',
    amount: 0,
    status: 'in_progress',
    details: `Parts MKT SA (${actorName}) รับเรื่องคำขอ ${request.requestNo} (${request.staffNameTh})`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function saUpdateProgress(params: {
  request: StaffRequest;
  actor: UserProfile;
  salesCode: string;
  corporateEmail: string;
  completedAccounts: AccountChecklistKey[];
  accountRefNote: string;
  saNote: string;
  staffDirectory?: StaffMember[];
  existingRequests?: StaffRequest[];
}): Promise<void> {
  const { request, actor } = params;
  const actorName = resolveActorName(actor);
  const cleanCompleted = sanitizeAccountList(params.completedAccounts);
  const cleanSalesCode = params.salesCode.trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.SALES_CODE_MAX);
  const cleanEmail = params.corporateEmail.trim().toLowerCase().slice(0, STAFF_REQ_LIMITS.EMAIL_MAX);
  const cleanRefNote = params.accountRefNote.trim().slice(0, STAFF_REQ_LIMITS.ACCOUNT_REF_MAX);
  const cleanSaNote = params.saNote.trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX);
  const nowMs = request.acceptedAtMs > 0 ? request.acceptedAtMs : Date.now();

  assertNoDuplicateNewHireSalesCode({
    requestType: request.requestType,
    salesCode: cleanSalesCode,
    employeeCode: request.employeeCode,
    staffId: request.staffId,
    requestId: request.id,
    staffDirectory: params.staffDirectory,
    existingRequests: params.existingRequests,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, 'staffRequests', request.id), {
    status: 'in_progress' satisfies StaffRequestStatus,
    saAssignedUid: actor.uid,
    saAssignedName: actorName,
    acceptedAtMs: nowMs,
    salesCode: cleanSalesCode,
    corporateEmail: cleanEmail,
    completedAccounts: cleanCompleted,
    accountRefNote: cleanRefNote,
    saNote: cleanSaNote,
    reworkReason: '',
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: 'sa_progress_saved' satisfies StaffRequestAuditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note: `อัปเดตความคืบหน้า (${cleanCompleted.length}/${request.requestedAccounts.length} รายการ)${cleanSalesCode ? ` · รหัสขาย: ${cleanSalesCode}` : ''}${cleanEmail ? ` · อีเมล: ${cleanEmail}` : ''}`.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_progress',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: request.targetBranchId,
    branchName: request.targetBranchName,
    region: request.targetRegion || '',
    amount: 0,
    status: 'in_progress',
    details: `Parts MKT SA บันทึกความคืบหน้า ${request.requestNo} (${cleanCompleted.length}/${request.requestedAccounts.length})${cleanSalesCode ? ` · Sales Code ${cleanSalesCode}` : ''}`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function saReworkRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
  reworkReason: string;
  saNote?: string;
}): Promise<void> {
  const { request, actor } = params;
  const reason = params.reworkReason.trim().slice(0, STAFF_REQ_LIMITS.REWORK_REASON_MAX);
  if (reason.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการตีกลับให้ HR แก้ไขอย่างน้อย 2 ตัวอักษร');
  }
  const actorName = resolveActorName(actor);
  const noteClean = (params.saNote !== undefined ? params.saNote : request.saNote || '').trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX);

  const batch = writeBatch(db);
  batch.update(doc(db, 'staffRequests', request.id), {
    status: 'rework_hr' satisfies StaffRequestStatus,
    saAssignedUid: request.saAssignedUid || actor.uid,
    saAssignedName: request.saAssignedName || actorName,
    saActionByName: actorName,
    saNote: noteClean,
    reworkReason: reason,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: 'sa_rework' satisfies StaffRequestAuditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note: `ตีกลับ HR: ${reason}`.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_rework',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: request.targetBranchId,
    branchName: request.targetBranchName,
    region: request.targetRegion || '',
    amount: 0,
    status: 'rework_hr',
    details: `Parts MKT SA ตีกลับคำขอ ${request.requestNo} (${request.staffNameTh}) · เหตุผล: ${reason}`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function saCompleteRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
  salesCode: string;
  corporateEmail: string;
  completedAccounts: AccountChecklistKey[];
  accountRefNote: string;
  saNote: string;
  saSignatureDataUrl?: string;
  branches: Branch[];
  staffDirectory: StaffMember[];
  existingRequests?: StaffRequest[];
}): Promise<void> {
  const { request, actor, branches, staffDirectory } = params;
  const actorName = resolveActorName(actor);
  const cleanSalesCode = params.salesCode.trim().toUpperCase().slice(0, STAFF_REQ_LIMITS.SALES_CODE_MAX);
  const cleanEmail = params.corporateEmail.trim().toLowerCase().slice(0, STAFF_REQ_LIMITS.EMAIL_MAX);
  const cleanCompleted = sanitizeAccountList(
    params.completedAccounts.length > 0 ? params.completedAccounts : request.requestedAccounts
  );
  const cleanRefNote = params.accountRefNote.trim().slice(0, STAFF_REQ_LIMITS.ACCOUNT_REF_MAX);
  const cleanSaNote = params.saNote.trim().slice(0, STAFF_REQ_LIMITS.NOTE_MAX);
  const cleanSig = sanitizeSignatureDataUrl(params.saSignatureDataUrl ?? actor.signatureDataUrl);

  if (request.requestType === 'new_hire' && !cleanSalesCode && request.requestedAccounts.includes('sales_code')) {
    throw new Error('กรุณาระบุรหัสพนักงานขาย (Sales Code) ที่สร้างให้ก่อนปิดงาน');
  }

  assertNoDuplicateNewHireSalesCode({
    requestType: request.requestType,
    salesCode: cleanSalesCode,
    employeeCode: request.employeeCode,
    staffId: request.staffId,
    requestId: request.id,
    staffDirectory,
    existingRequests: params.existingRequests,
  });

  const nowMs = Date.now();
  const acceptedMs = request.acceptedAtMs > 0 ? request.acceptedAtMs : nowMs;
  const todayIso = getTodayIsoDate();

  const batch = writeBatch(db);
  batch.update(doc(db, 'staffRequests', request.id), {
    status: 'completed' satisfies StaffRequestStatus,
    saAssignedUid: actor.uid,
    saAssignedName: actorName,
    saActionByName: actorName,
    saSignatureDataUrl: cleanSig,
    acceptedAtMs: acceptedMs,
    completedAtMs: nowMs,
    salesCode: cleanSalesCode,
    corporateEmail: cleanEmail,
    completedAccounts: cleanCompleted,
    accountRefNote: cleanRefNote,
    saNote: cleanSaNote,
    reworkReason: '',
    staffSynced: true,
    updatedAt: serverTimestamp(),
  });

  // Auto-sync to staffDirectory master roster
  const existingStaff =
    (request.staffId ? staffDirectory.find((s) => s.id === request.staffId) : undefined) ||
    staffDirectory.find(
      (s) => s.employeeCode.trim().toUpperCase() === request.employeeCode.trim().toUpperCase()
    );

  const targetBranch = branches.find((b) => b.id === request.targetBranchId);
  const resolvedRegion = (
    request.targetRegion ||
    targetBranch?.region ||
    existingStaff?.region ||
    'Central'
  ).slice(0, 40);
  const resolvedCostCenter = (
    request.targetCostCenter ||
    targetBranch?.costCenter ||
    targetBranch?.code ||
    existingStaff?.costCenter ||
    'HQ'
  ).slice(0, 24);
  const resolvedStoreCode = (
    targetBranch?.storeCode ||
    existingStaff?.storeCode ||
    ''
  ).slice(0, 16);
  const resolvedBranchName = (
    targetBranch?.name ||
    request.targetBranchName ||
    existingStaff?.branchName ||
    'สาขา'
  ).slice(0, 120);

  if (request.requestType === 'resign') {
    if (existingStaff) {
      batch.update(doc(db, 'staffDirectory', existingStaff.id), {
        salesCode: cleanSalesCode || existingStaff.salesCode || '',
        email: cleanEmail || existingStaff.email || '',
        status: 'ลาออกแล้ว',
        listCheckResult: 'ลาออกแล้ว',
        isActive: false,
        lastUpdate: todayIso,
        updatedAt: serverTimestamp(),
      });
    }
  } else if (existingStaff) {
    batch.update(doc(db, 'staffDirectory', existingStaff.id), {
      salesCode: cleanSalesCode || existingStaff.salesCode || '',
      nameTh: request.staffNameTh,
      nameEn: request.staffNameEn || existingStaff.nameEn || '',
      position: request.position,
      suggestedRole: mapPositionToSuggestedRole(request.position),
      region: resolvedRegion,
      branchId: request.targetBranchId,
      branchName: resolvedBranchName,
      storeCode: resolvedStoreCode,
      costCenter: resolvedCostCenter,
      email: cleanEmail || existingStaff.email || '',
      status: 'กำลังทำงาน',
      listCheckResult: 'อยู่ในรายชื่อทีมขาย',
      isActive: true,
      lastUpdate: todayIso,
      updatedAt: serverTimestamp(),
    });
  } else {
    const cleanEmpSlug = request.employeeCode.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || String(nowMs);
    const newStaffRef = doc(db, 'staffDirectory', `staff-${cleanEmpSlug}`);
    batch.set(newStaffRef, {
      employeeCode: request.employeeCode,
      salesCode: cleanSalesCode,
      nameTh: request.staffNameTh,
      nameEn: request.staffNameEn || '',
      position: request.position,
      suggestedRole: mapPositionToSuggestedRole(request.position),
      region: resolvedRegion,
      branchId: request.targetBranchId,
      branchName: resolvedBranchName,
      storeCode: resolvedStoreCode,
      costCenter: resolvedCostCenter,
      email: cleanEmail,
      status: 'กำลังทำงาน',
      listCheckResult: 'อยู่ในรายชื่อทีมขาย',
      isActive: true,
      lastUpdate: todayIso,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: 'sa_completed' satisfies StaffRequestAuditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note: `ปิดงานสมบูรณ์${cleanSalesCode ? ` · รหัสขาย: ${cleanSalesCode}` : ''}${cleanEmail ? ` · อีเมล: ${cleanEmail}` : ''} · ซิงค์ทำเนียบพนักงานแล้ว`.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_completed',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: request.targetBranchId,
    branchName: resolvedBranchName,
    region: resolvedRegion,
    amount: 0,
    status: 'completed',
    details: `Parts MKT SA ปิดงานคำขอ ${request.requestNo} (${request.staffNameTh})${cleanSalesCode ? ` · Sales Code ${cleanSalesCode}` : ''} และอัปเดตทำเนียบพนักงานแล้ว`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function cancelStaffRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
  reason: string;
}): Promise<void> {
  const { request, actor } = params;
  const reason = params.reason.trim().slice(0, STAFF_REQ_LIMITS.REWORK_REASON_MAX);
  if (reason.length < 2) {
    throw new Error('กรุณาระบุเหตุผลการยกเลิกคำขออย่างน้อย 2 ตัวอักษร');
  }
  const actorName = resolveActorName(actor);

  const batch = writeBatch(db);
  batch.update(doc(db, 'staffRequests', request.id), {
    status: 'cancelled' satisfies StaffRequestStatus,
    reworkReason: reason,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'staffRequests', request.id, 'auditLogs')), {
    requestId: request.id,
    action: 'cancelled' satisfies StaffRequestAuditAction,
    actorUid: actor.uid,
    actorName,
    actorRole: actor.role,
    note: `ยกเลิกคำขอ: ${reason}`.slice(0, 500),
    createdAt: serverTimestamp(),
  });

  addActivityLogToBatch(batch, {
    actionType: 'staff_request_cancelled',
    targetCollection: 'staffRequests',
    targetId: request.id,
    targetRef: request.requestNo,
    actorUid: actor.uid,
    actor,
    branchId: request.targetBranchId,
    branchName: request.targetBranchName,
    region: request.targetRegion || '',
    amount: 0,
    status: 'cancelled',
    details: `ยกเลิกคำขอ ${request.requestNo} (${request.staffNameTh}) · เหตุผล: ${reason}`,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staffRequests/${request.id}`);
    throw err;
  }
}

export async function deleteStaffRequest(params: {
  request: StaffRequest;
  actor: UserProfile;
}): Promise<void> {
  const { request, actor } = params;
  if (actor.role !== 'admin') {
    throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถลบคำขอได้');
  }
  try {
    const [attSnap, logSnap] = await Promise.all([
      getDocs(collection(db, 'staffRequests', request.id, 'attachments')),
      getDocs(collection(db, 'staffRequests', request.id, 'auditLogs')),
    ]);

    const batch = writeBatch(db);
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    logSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'staffRequests', request.id));
    addActivityLogToBatch(batch, {
      actionType: 'staff_request_deleted',
      targetCollection: 'staffRequests',
      targetId: request.id,
      targetRef: request.requestNo,
      actorUid: actor.uid,
      actor,
      branchId: request.targetBranchId,
      branchName: request.targetBranchName,
      region: request.targetRegion || '',
      amount: 0,
      status: 'deleted',
      details: `Admin ลบคำขอ ${request.requestNo} (${request.staffNameTh})`,
    });
    await batch.commit();
  } catch (err) {
    try {
      await deleteDoc(doc(db, 'staffRequests', request.id));
    } catch {
      handleFirestoreError(err, OperationType.DELETE, `staffRequests/${request.id}`);
      throw err;
    }
  }
}

export async function fetchStaffRequestAttachments(requestId: string): Promise<StaffRequestAttachment[]> {
  try {
    const q = query(
      collection(db, 'staffRequests', requestId, 'attachments'),
      orderBy('createdAt', 'asc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffRequestAttachment, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `staffRequests/${requestId}/attachments`);
    return [];
  }
}

export async function fetchStaffRequestAuditLogs(requestId: string): Promise<StaffRequestAuditLog[]> {
  try {
    const q = query(
      collection(db, 'staffRequests', requestId, 'auditLogs'),
      orderBy('createdAt', 'asc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<StaffRequestAuditLog, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `staffRequests/${requestId}/auditLogs`);
    return [];
  }
}

export interface ImportSheetResult {
  branchesCreated: number;
  staffSynced: number;
  requestsImported: number;
  pendingCount: number;
  completedCount: number;
  skippedExisting: number;
}

/**
 * Idempotently imports Google Sheet data into Firestore:
 * - Branches (ensures all 35 branch cost centers exist before creating requests)
 * - Parts Salesman Database + Post-Sep-2026 Sheet updates -> staffDirectory
 * - Parts Salesman Update-HR (265 historical + active New Request items) -> staffRequests
 */
export async function importPartsSalesmanSheetToFirestore(params: {
  actor: UserProfile;
  realUserRole: UserRole;
  existingBranches: Branch[];
  customSeeds?: HrUpdateSheetSeed[];
  syncDirectory?: boolean;
}): Promise<ImportSheetResult> {
  const { actor, realUserRole, existingBranches } = params;
  const seeds = params.customSeeds ?? HR_UPDATE_SHEET_SEEDS;
  const actorName = resolveActorName(actor);
  const actorEmail = (actor.email || '').trim().toLowerCase().slice(0, 160);

  let branchesCreated = 0;
  let staffSynced = 0;
  let requestsImported = 0;
  let pendingCount = 0;
  let completedCount = 0;
  let skippedExisting = 0;

  try {
    // 1. Verify existing branches in Firestore & seed any missing branches (admin only per rules)
    const branchSnap = await getDocs(collection(db, 'branches'));
    const existingBranchIds = new Set(branchSnap.docs.map((d) => d.id));
    const branchIdByCostCenter = new Map<string, string>();
    branchSnap.docs.forEach((d) => {
      const data = d.data() as Partial<Branch>;
      const cc = (data.costCenter || data.code || '').trim().toUpperCase();
      if (cc && !branchIdByCostCenter.has(cc)) branchIdByCostCenter.set(cc, d.id);
    });
    existingBranches.forEach((b) => {
      existingBranchIds.add(b.id);
      const cc = (b.costCenter || b.code || '').trim().toUpperCase();
      if (cc && !branchIdByCostCenter.has(cc)) branchIdByCostCenter.set(cc, b.id);
    });

    const missingBranches = CSV_BRANCH_SEEDS.filter(
      (b) => !existingBranchIds.has(b.id) && !branchIdByCostCenter.has(b.costCenter.toUpperCase())
    );
    if (missingBranches.length > 0 && realUserRole === 'admin') {
      for (let i = 0; i < missingBranches.length; i += 380) {
        const chunk = missingBranches.slice(i, i + 380);
        const branchBatch = writeBatch(db);
        chunk.forEach((seed) => {
          branchBatch.set(doc(db, 'branches', seed.id), {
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
            createdByUid: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingBranchIds.add(seed.id);
          branchIdByCostCenter.set(seed.costCenter.toUpperCase(), seed.id);
          branchesCreated += 1;
        });
        await branchBatch.commit();
      }
    }

    if (existingBranchIds.size === 0) {
      throw new Error(
        'ยังไม่มีข้อมูลสาขาในฐานข้อมูล กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลระบบ (Admin) อย่างน้อย 1 ครั้งเพื่อสร้างฐานข้อมูลสาขา 35 สาขาก่อนนำเข้าข้อมูล'
      );
    }

    const resolveTargetBranchId = (preferredId: string, costCenter?: string): string | null => {
      if (existingBranchIds.has(preferredId)) return preferredId;
      const cc = (costCenter || '').trim().toUpperCase();
      if (cc && branchIdByCostCenter.has(cc)) return branchIdByCostCenter.get(cc)!;
      return null;
    };

    // Helper for chunked batch writes (max 380 operations per batch — even number keeps request + auditLog paired)
    const runChunkedOps = async (builders: Array<(b: ReturnType<typeof writeBatch>) => void>) => {
      for (let i = 0; i < builders.length; i += 380) {
        const chunk = builders.slice(i, i + 380);
        const batch = writeBatch(db);
        chunk.forEach((fn) => fn(batch));
        await batch.commit();
      }
    };

    // 2. Sync merged staffDirectory (isolated so a directory edge case never blocks importing Parts Salesman Update-HR)
    const canWriteDirectory = realUserRole === 'admin' || realUserRole === 'parts_sa';
    if (params.syncDirectory !== false && canWriteDirectory) {
      try {
        const existingStaffSnap = await getDocs(collection(db, 'staffDirectory'));
        const existingStaffMap = new Map<string, Record<string, unknown>>();
        existingStaffSnap.docs.forEach((d) => {
          existingStaffMap.set(d.id, d.data() as Record<string, unknown>);
        });

        const mergedStaffMap = new Map<string, CsvStaffSeed>();
        CSV_STAFF_SEEDS.forEach((s) => mergedStaffMap.set(s.employeeCode, s));
        SHEET_STAFF_UPDATES.forEach((s) => mergedStaffMap.set(s.employeeCode, s));

        const staffOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
        mergedStaffMap.forEach((staff) => {
          const resolvedBranchId = resolveTargetBranchId(staff.branchId, staff.costCenter);
          if (!resolvedBranchId) return;
          const ref = doc(db, 'staffDirectory', staff.id);
          const payload = {
            employeeCode: staff.employeeCode,
            salesCode: staff.salesCode,
            nameTh: staff.nameTh,
            nameEn: staff.nameEn,
            position: staff.position,
            suggestedRole: staff.suggestedRole || mapPositionToSuggestedRole(staff.position),
            region: staff.region,
            branchId: resolvedBranchId,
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
          const existingData = existingStaffMap.get(staff.id);
          if (existingData) {
            if (
              typeof existingData.createdByUid === 'string' &&
              /^[a-zA-Z0-9_-]{1,128}$/.test(existingData.createdByUid) &&
              existingData.createdAt != null
            ) {
              staffOps.push((b) => b.update(ref, payload));
              staffSynced += 1;
            }
          } else {
            staffOps.push((b) =>
              b.set(ref, {
                ...payload,
                createdByUid: actor.uid,
                createdAt: serverTimestamp(),
              })
            );
            staffSynced += 1;
          }
        });
        await runChunkedOps(staffOps);
      } catch (staffErr) {
        console.warn('Staff directory sync warning during Google Sheet import:', staffErr);
        staffSynced = 0;
      }
    }

    // 3. Import Parts Salesman Update-HR rows idempotently into staffRequests
    const existingReqSnap = await getDocs(collection(db, 'staffRequests'));
    const existingReqIds = new Set(existingReqSnap.docs.map((d) => d.id));

    const reqOps: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
    seeds.forEach((seed) => {
      if (existingReqIds.has(seed.docId)) {
        skippedExisting += 1;
        return;
      }
      const resolvedBranchId = resolveTargetBranchId(seed.targetBranchId, seed.targetCostCenter);
      if (!resolvedBranchId) {
        return;
      }
      const reqRef = doc(db, 'staffRequests', seed.docId);
      const isCompleted = seed.status === 'completed';
      const safeSaName = (seed.saActionByName || 'Parts MKT SA (Google Sheet)').slice(0, 120);

      reqOps.push((b) =>
        b.set(reqRef, {
          requestNo: seed.requestNo,
          requestType: seed.requestType,
          priority: seed.priority,
          effectiveDate: seed.effectiveDate,
          slaDueDate: seed.slaDueDate,
          staffId: '',
          employeeCode: seed.employeeCode,
          salesCode: seed.salesCode,
          staffNameTh: seed.staffNameTh,
          staffNameEn: seed.staffNameEn,
          phone: seed.phone,
          position: seed.position,
          previousPosition: '',
          corporateEmail: seed.corporateEmail,
          fromBranchId: '',
          fromBranchName: '',
          fromCostCenter: '',
          fromRegion: '',
          targetBranchId: resolvedBranchId,
          targetBranchName: seed.targetBranchName,
          targetCostCenter: seed.targetCostCenter,
          targetRegion: seed.targetRegion,
          requestedAccounts: seed.requestedAccounts,
          completedAccounts: seed.completedAccounts,
          accountRefNote: isCompleted ? 'Synced from Parts Salesman Update-HR Sheet' : '',
          status: seed.status,
          hrNote: seed.hrNote,
          saNote: seed.saNote,
          reworkReason: '',
          attachmentCount: 0,
          submittedByUid: actor.uid,
          submittedByName: actorName,
          submittedByEmail: actorEmail,
          hrSignatureDataUrl: '',
          saAssignedUid: isCompleted ? actor.uid : '',
          saAssignedName: isCompleted ? safeSaName : '',
          saActionByName: isCompleted ? safeSaName : '',
          saSignatureDataUrl: '',
          acceptedAtMs: seed.acceptedAtMs,
          completedAtMs: seed.completedAtMs,
          staffSynced: isCompleted,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      const auditRef = doc(collection(db, 'staffRequests', seed.docId, 'auditLogs'));
      reqOps.push((b) =>
        b.set(auditRef, {
          requestId: seed.docId,
          action: (isCompleted ? 'sa_completed' : 'submitted') satisfies StaffRequestAuditAction,
          actorUid: actor.uid,
          actorName,
          actorRole: realUserRole,
          note: (isCompleted
            ? `นำเข้าประวัติจาก Google Sheet (${seed.rawSheetStatus} · No.${seed.sheetRowNo})${seed.salesCode ? ` · รหัสขาย ${seed.salesCode}` : ''}`
            : `นำเข้าคำขอใหม่จาก Google Sheet (New Request · No.${seed.sheetRowNo}) รอ Parts MKT SA สร้างรหัสขาย 3 หลัก`
          ).slice(0, 500),
          createdAt: serverTimestamp(),
        })
      );

      requestsImported += 1;
      if (isCompleted) completedCount += 1;
      else pendingCount += 1;
    });

    await runChunkedOps(reqOps);

    await recordActivityLog({
      actionType: 'master_synced',
      targetCollection: 'staffRequests',
      targetId: 'google-sheet-hr-import',
      targetRef: `นำเข้า ${requestsImported} คำขอ / ${staffSynced} พนักงาน`,
      actorUid: actor.uid,
      actor,
      branchId: 'ALL',
      branchName: 'ทุกสาขา',
      region: 'HQ',
      amount: 0,
      status: 'imported',
      details: `นำเข้าข้อมูล Google Sheet (Parts Salesman Update-HR & Database): เพิ่มคำขอใหม่ ${requestsImported} รายการ (รอ SA ${pendingCount}, เสร็จแล้ว ${completedCount}), อัปเดตทำเนียบ ${staffSynced} รายชื่อ`,
    });

    return {
      branchesCreated,
      staffSynced,
      requestsImported,
      pendingCount,
      completedCount,
      skippedExisting,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'staffRequests/google-sheet-import');
    throw error;
  }
}
