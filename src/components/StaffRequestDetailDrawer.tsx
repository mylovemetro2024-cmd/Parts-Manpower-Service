import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  Mail,
  Pencil,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import {
  cancelStaffRequest,
  deleteStaffRequest,
  fetchStaffRequestAttachments,
  fetchStaffRequestAuditLogs,
  saAcceptRequest,
  saCompleteRequest,
  saReworkRequest,
  saUpdateProgress,
} from '../services/staffRequestService';
import { ROLE_META } from '../types/expense';
import {
  ACCOUNT_CHECKLIST_META,
  AccountChecklistKey,
  getChecklistProgress,
  getRequestSlaInfo,
  REQUEST_AUDIT_LABELS,
  REQUEST_STATUS_META,
  REQUEST_TYPE_META,
  StaffRequest,
  StaffRequestAttachment,
  StaffRequestAuditLog,
} from '../types/staffRequest';
import { formatCleanBranchName } from '../utils/filters';
import { formatBytes, formatThaiDate, formatThaiDateTime } from '../utils/format';
import {
  buildUsedSalesCodeRegistry,
  checkDuplicateSalesCode,
  getSalesCodePoolStats,
} from '../utils/salesCode';
import { AttachmentLightbox } from './AttachmentLightbox';
import { SignaturePad } from './SignaturePad';

interface StaffRequestDetailDrawerProps {
  request: StaffRequest | null;
  onClose: () => void;
  onRequestEdit: (request: StaffRequest, attachments: StaffRequestAttachment[]) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function StaffRequestDetailDrawer({
  request,
  onClose,
  onRequestEdit,
  onSuccess,
  onError,
}: StaffRequestDetailDrawerProps) {
  const {
    userProfile,
    effectiveActor,
    branches,
    staffDirectory,
    staffRequests,
    previewMode,
    getPreviewAuditLogs,
    previewMutateData,
  } = useFirebase();
  const actor = effectiveActor || userProfile;

  const [attachments, setAttachments] = useState<StaffRequestAttachment[]>([]);
  const [auditLogs, setAuditLogs] = useState<StaffRequestAuditLog[]>([]);
  const [loadingSub, setLoadingSub] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<StaffRequestAttachment | null>(null);

  // Parts MKT SA Workbench state
  const [saSalesCode, setSaSalesCode] = useState('');
  const [saEmail, setSaEmail] = useState('');
  const [saCompletedAccounts, setSaCompletedAccounts] = useState<AccountChecklistKey[]>([]);
  const [saAccountRefNote, setSaAccountRefNote] = useState('');
  const [saNote, setSaNote] = useState('');
  const [saSignatureDataUrl, setSaSignatureDataUrl] = useState('');

  const [reworkModalOpen, setReworkModalOpen] = useState(false);
  const [reworkReasonInput, setReworkReasonInput] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [processing, setProcessing] = useState(false);

  const loadDetails = async (reqId: string) => {
    if (previewMode) {
      const target = staffRequests.find((r) => r.id === reqId) || request;
      setAttachments([]);
      setAuditLogs(target ? getPreviewAuditLogs(target) : []);
      setLoadingSub(false);
      return;
    }
    setLoadingSub(true);
    try {
      const [atts, logs] = await Promise.all([
        fetchStaffRequestAttachments(reqId),
        fetchStaffRequestAuditLogs(reqId),
      ]);
      setAttachments(atts);
      setAuditLogs(logs);
    } finally {
      setLoadingSub(false);
    }
  };

  useEffect(() => {
    if (!request) {
      setAttachments([]);
      setAuditLogs([]);
      return;
    }
    setSaSalesCode(request.salesCode || '');
    setSaEmail(request.corporateEmail || '');
    setSaCompletedAccounts(
      request.status === 'completed' && (!request.completedAccounts || request.completedAccounts.length === 0)
        ? request.requestedAccounts
        : request.completedAccounts || []
    );
    setSaAccountRefNote(request.accountRefNote || '');
    setSaNote(request.saNote || '');
    setSaSignatureDataUrl(request.saSignatureDataUrl || actor?.signatureDataUrl || '');
    setReworkModalOpen(false);
    setReworkReasonInput('');
    setCancelModalOpen(false);
    setCancelReasonInput('');
    void loadDetails(request.id);
  }, [request?.id, request?.updatedAt, previewMode]);

  const salesCodeRegistry = useMemo(
    () => buildUsedSalesCodeRegistry(staffDirectory, staffRequests),
    [staffDirectory, staffRequests]
  );

  const salesCodePoolStats = useMemo(
    () => getSalesCodePoolStats(salesCodeRegistry),
    [salesCodeRegistry]
  );

  const saSalesCodeCheck = useMemo(() => {
    if (!request || !saSalesCode.trim()) return null;
    return checkDuplicateSalesCode(saSalesCode, salesCodeRegistry, {
      excludeStaffId: request.staffId || undefined,
      excludeRequestId: request.id,
      excludeEmployeeCode: request.requestType === 'new_hire' ? undefined : request.employeeCode,
    });
  }, [request, saSalesCode, salesCodeRegistry]);

  if (!request || !actor) return null;

  const role = actor.role;
  const isAdmin = role === 'admin';
  const isPartsSa = role === 'parts_sa' || isAdmin;
  const isHrOrOwner = role === 'hr' || isAdmin || request.submittedByUid === actor.uid;

  const statusMeta = REQUEST_STATUS_META[request.status];
  const typeMeta = REQUEST_TYPE_META[request.requestType];
  const sla = getRequestSlaInfo(request);

  // Enable workflow Actions across every state initially
  const canSaAct = isPartsSa;
  const canHrEdit = isHrOrOwner || isPartsSa;
  const canCancel = isHrOrOwner || isPartsSa;

  const progress = getChecklistProgress({
    requestedAccounts: request.requestedAccounts,
    completedAccounts: canSaAct ? saCompletedAccounts : request.completedAccounts,
  });

  const toggleSaChecklist = (key: AccountChecklistKey) => {
    if (!canSaAct) return;
    setSaCompletedAccounts((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSaAccept = async () => {
    setProcessing(true);
    try {
      if (previewMode) {
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        previewMutateData({
          requestsUpdater: (prev) =>
            prev.map((r) =>
              r.id === request.id
                ? {
                    ...r,
                    status: 'in_progress',
                    saAssignedUid: actor.uid,
                    saAssignedName: actor.displayName,
                    saActionByName: actor.displayName,
                    saNote: saNote.trim() || r.saNote,
                    reworkReason: '',
                    acceptedAtMs: r.acceptedAtMs || nowMs,
                    updatedAt: now,
                  }
                : r
            ),
          auditEntry: {
            requestId: request.id,
            log: {
              id: `preview-log-${nowMs}`,
              requestId: request.id,
              action: 'sa_accepted',
              actorUid: actor.uid,
              actorName: actor.displayName,
              actorRole: actor.role,
              note: saNote.trim() || 'Parts MKT SA รับเรื่องเข้าคิวงานแล้ว (Preview)',
              createdAt: now,
            },
          },
        });
        onSuccess(`รับเรื่องคำขอ ${request.requestNo} เข้าคิวงาน Parts MKT SA แล้ว (Preview)`);
        return;
      }
      await saAcceptRequest({ request, actor, saNote });
      onSuccess(`รับเรื่องคำขอ ${request.requestNo} เข้าคิวงาน Parts MKT SA แล้ว`);
      void loadDetails(request.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถรับเรื่องได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleSaSaveProgress = async () => {
    setProcessing(true);
    try {
      if (previewMode) {
        if (saSalesCodeCheck?.isDuplicate && saSalesCodeCheck.primaryConflict) {
          const c = saSalesCodeCheck.primaryConflict;
          throw new Error(
            `รหัสขาย ${saSalesCodeCheck.normalizedCode} ถูกใช้งานไปแล้วโดย ${c.nameTh}`
          );
        }
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        const normalizedCode = saSalesCode.trim().toUpperCase();
        previewMutateData({
          requestsUpdater: (prev) =>
            prev.map((r) =>
              r.id === request.id
                ? {
                    ...r,
                    status: 'in_progress',
                    salesCode: normalizedCode,
                    corporateEmail: saEmail.trim(),
                    completedAccounts: saCompletedAccounts,
                    accountRefNote: saAccountRefNote.trim(),
                    saNote: saNote.trim(),
                    reworkReason: '',
                    saAssignedUid: r.saAssignedUid || actor.uid,
                    saAssignedName: r.saAssignedName || actor.displayName,
                    saActionByName: actor.displayName,
                    acceptedAtMs: r.acceptedAtMs || nowMs,
                    updatedAt: now,
                  }
                : r
            ),
          auditEntry: {
            requestId: request.id,
            log: {
              id: `preview-log-${nowMs}`,
              requestId: request.id,
              action: 'sa_progress_saved',
              actorUid: actor.uid,
              actorName: actor.displayName,
              actorRole: actor.role,
              note: `อัปเดตความคืบหน้า (${saCompletedAccounts.length}/${request.requestedAccounts.length} รายการ)${
                normalizedCode ? ` · รหัสขาย ${normalizedCode}` : ''
              }`,
              createdAt: now,
            },
          },
        });
        onSuccess(`บันทึกความคืบหน้า ${request.requestNo} เรียบร้อยแล้ว (Preview)`);
        return;
      }
      await saUpdateProgress({
        request,
        actor,
        salesCode: saSalesCode,
        corporateEmail: saEmail,
        completedAccounts: saCompletedAccounts,
        accountRefNote: saAccountRefNote,
        saNote,
        staffDirectory,
        existingRequests: staffRequests,
      });
      onSuccess(`บันทึกความคืบหน้า ${request.requestNo} เรียบร้อยแล้ว`);
      void loadDetails(request.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกความคืบหน้าได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleSaComplete = async () => {
    if (saSalesCodeCheck?.isDuplicate && saSalesCodeCheck.primaryConflict) {
      const c = saSalesCodeCheck.primaryConflict;
      onError(
        `รหัสขาย ${saSalesCodeCheck.normalizedCode} ถูกใช้งานไปแล้วโดย ${c.nameTh}${
          c.employeeCode ? ` (${c.employeeCode})` : ''
        }`
      );
      return;
    }
    setProcessing(true);
    try {
      if (previewMode) {
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        const normalizedCode = saSalesCode.trim().toUpperCase();
        const normalizedEmail = saEmail.trim();
        const finalAccounts =
          saCompletedAccounts.length > 0 ? saCompletedAccounts : request.requestedAccounts;
        if (request.requestType === 'new_hire' && !normalizedCode) {
          throw new Error('กรุณาระบุรหัสพนักงานขาย (Sales Code) ก่อนปิดงานพนักงานใหม่');
        }
        const targetBranch = branches.find((b) => b.id === request.targetBranchId);
        previewMutateData({
          requestsUpdater: (prev) =>
            prev.map((r) =>
              r.id === request.id
                ? {
                    ...r,
                    status: 'completed',
                    salesCode: normalizedCode,
                    corporateEmail: normalizedEmail,
                    completedAccounts: finalAccounts,
                    accountRefNote: saAccountRefNote.trim(),
                    saNote: saNote.trim(),
                    reworkReason: '',
                    saSignatureDataUrl: saSignatureDataUrl || r.saSignatureDataUrl,
                    saAssignedUid: r.saAssignedUid || actor.uid,
                    saAssignedName: r.saAssignedName || actor.displayName,
                    saActionByName: actor.displayName,
                    acceptedAtMs: r.acceptedAtMs || nowMs,
                    completedAtMs: nowMs,
                    staffSynced: true,
                    updatedAt: now,
                  }
                : r
            ),
          staffUpdater: (prev) => {
            const empUpper = (request.employeeCode || '').trim().toUpperCase();
            const existingIdx = prev.findIndex(
              (s) =>
                (request.staffId && s.id === request.staffId) ||
                (empUpper && s.employeeCode.trim().toUpperCase() === empUpper)
            );
            const nextIsActive = request.requestType !== 'resign';
            if (existingIdx >= 0) {
              return prev.map((s, idx) =>
                idx === existingIdx
                  ? {
                      ...s,
                      salesCode: normalizedCode || s.salesCode,
                      email: normalizedEmail || s.email,
                      position: request.position || s.position,
                      branchId: request.targetBranchId || s.branchId,
                      branchName: targetBranch?.name || request.targetBranchName || s.branchName,
                      costCenter:
                        targetBranch?.costCenter || request.targetCostCenter || s.costCenter,
                      region: targetBranch?.region || request.targetRegion || s.region,
                      storeCode: targetBranch?.storeCode || s.storeCode,
                      status: nextIsActive ? 'Normal' : 'Resign',
                      lastUpdate: request.effectiveDate || s.lastUpdate,
                      isActive: nextIsActive,
                      updatedAt: now,
                    }
                  : s
              );
            }
            if (request.requestType === 'resign') return prev;
            return [
              ...prev,
              {
                id: `preview-staff-${nowMs}`,
                employeeCode: empUpper || `SL-${normalizedCode || nowMs}`,
                salesCode: normalizedCode,
                nameTh: request.staffNameTh,
                nameEn: request.staffNameEn || '',
                position: request.position || 'PSSR',
                suggestedRole: 'salesperson',
                branchId: request.targetBranchId,
                branchName: targetBranch?.name || request.targetBranchName,
                storeCode: targetBranch?.storeCode || '',
                costCenter: targetBranch?.costCenter || request.targetCostCenter || '',
                region: targetBranch?.region || request.targetRegion || '',
                email: normalizedEmail,
                status: 'Normal',
                listCheckResult: 'OK',
                lastUpdate: request.effectiveDate || '',
                isActive: true,
                createdByUid: actor.uid,
                createdAt: now,
                updatedAt: now,
              },
            ];
          },
          auditEntry: {
            requestId: request.id,
            log: {
              id: `preview-log-${nowMs}`,
              requestId: request.id,
              action: 'sa_completed',
              actorUid: actor.uid,
              actorName: actor.displayName,
              actorRole: actor.role,
              note: `ปิดงานเรียบร้อย${normalizedCode ? ` · รหัสขาย ${normalizedCode}` : ''} (Preview)`,
              createdAt: now,
            },
          },
        });
        onSuccess(`ปิดงาน ${request.requestNo} และอัปเดตทำเนียบพนักงานกลางเรียบร้อยแล้ว (Preview)`);
        return;
      }
      await saCompleteRequest({
        request,
        actor,
        salesCode: saSalesCode,
        corporateEmail: saEmail,
        completedAccounts:
          saCompletedAccounts.length > 0 ? saCompletedAccounts : request.requestedAccounts,
        accountRefNote: saAccountRefNote,
        saNote,
        saSignatureDataUrl,
        branches,
        staffDirectory,
        existingRequests: staffRequests,
      });
      onSuccess(`ปิดงาน ${request.requestNo} และอัปเดตทำเนียบพนักงานกลางเรียบร้อยแล้ว`);
      void loadDetails(request.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถปิดงานได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleSaRework = async () => {
    setProcessing(true);
    try {
      if (previewMode) {
        if (!reworkReasonInput.trim()) {
          throw new Error('กรุณาระบุเหตุผลที่ส่งกลับให้ HR แก้ไข');
        }
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        previewMutateData({
          requestsUpdater: (prev) =>
            prev.map((r) =>
              r.id === request.id
                ? {
                    ...r,
                    status: 'rework_hr',
                    reworkReason: reworkReasonInput.trim(),
                    saNote: saNote.trim() || r.saNote,
                    saActionByName: actor.displayName,
                    updatedAt: now,
                  }
                : r
            ),
          auditEntry: {
            requestId: request.id,
            log: {
              id: `preview-log-${nowMs}`,
              requestId: request.id,
              action: 'sa_rework',
              actorUid: actor.uid,
              actorName: actor.displayName,
              actorRole: actor.role,
              note: reworkReasonInput.trim(),
              createdAt: now,
            },
          },
        });
        setReworkModalOpen(false);
        onSuccess(`ตีกลับคำขอ ${request.requestNo} ให้ HR ตรวจสอบแก้ไขแล้ว (Preview)`);
        return;
      }
      await saReworkRequest({
        request,
        actor,
        reworkReason: reworkReasonInput,
        saNote,
      });
      setReworkModalOpen(false);
      onSuccess(`ตีกลับคำขอ ${request.requestNo} ให้ HR ตรวจสอบแก้ไขแล้ว`);
      void loadDetails(request.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถส่งกลับแก้ไขได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleCancelRequest = async () => {
    setProcessing(true);
    try {
      if (previewMode) {
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        previewMutateData({
          requestsUpdater: (prev) =>
            prev.map((r) =>
              r.id === request.id
                ? {
                    ...r,
                    status: 'cancelled',
                    reworkReason: cancelReasonInput.trim() || r.reworkReason,
                    updatedAt: now,
                  }
                : r
            ),
          auditEntry: {
            requestId: request.id,
            log: {
              id: `preview-log-${nowMs}`,
              requestId: request.id,
              action: 'cancelled',
              actorUid: actor.uid,
              actorName: actor.displayName,
              actorRole: actor.role,
              note: cancelReasonInput.trim() || 'ยกเลิกคำขอ (Preview)',
              createdAt: now,
            },
          },
        });
        setCancelModalOpen(false);
        onSuccess(`ยกเลิกคำขอ ${request.requestNo} แล้ว (Preview)`);
        return;
      }
      await cancelStaffRequest({
        request,
        actor,
        reason: cancelReasonInput,
      });
      setCancelModalOpen(false);
      onSuccess(`ยกเลิกคำขอ ${request.requestNo} แล้ว`);
      void loadDetails(request.id);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถยกเลิกคำขอได้');
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteRequest = async () => {
    if (!isAdmin) return;
    setProcessing(true);
    try {
      if (previewMode) {
        previewMutateData({
          requestsUpdater: (prev) => prev.filter((r) => r.id !== request.id),
        });
        onSuccess(`ลบคำขอ ${request.requestNo} ออกจากตัวอย่างแล้ว (Preview)`);
        onClose();
        return;
      }
      await deleteStaffRequest({ request, actor });
      onSuccess(`ลบคำขอ ${request.requestNo} ออกจากระบบแล้ว`);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบคำขอได้');
    } finally {
      setProcessing(false);
    }
  };

  const stepIndex =
    request.status === 'pending_sa'
      ? 1
      : request.status === 'in_progress'
      ? 2
      : request.status === 'completed'
      ? 4
      : request.status === 'rework_hr'
      ? 1
      : 0;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/50 flex justify-end no-print"
        onClick={onClose}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={`รายละเอียดคำขอ ${request.requestNo}`}
          className="w-full max-w-2xl bg-white dark:bg-neutral-900 h-full flex flex-col border-l border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-black dark:text-white">
                  {request.requestNo}
                </span>
                <span className="text-[#696969] dark:text-neutral-500">·</span>
                <span className={`text-xs font-semibold ${typeMeta.accentText}`}>
                  {typeMeta.label}
                </span>
                {request.priority === 'urgent' && (
                  <>
                    <span className="text-[#696969] dark:text-neutral-500">·</span>
                    <span className="text-xs font-bold text-red-600 dark:text-red-400">
                      เร่งด่วน (Urgent)
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-semibold ${statusMeta.textColor}`}>
                  <span className={`w-2 h-2 rounded-full ${statusMeta.dotColor}`} />
                  {statusMeta.label}
                </span>
                <span className="text-[#696969] dark:text-neutral-500">·</span>
                <span
                  className={`font-medium tabular-nums ${
                    sla.state === 'overdue'
                      ? 'text-red-600 dark:text-red-400 font-semibold'
                      : sla.state === 'due_soon'
                      ? 'text-amber-700 dark:text-amber-300 font-semibold'
                      : 'text-[#696969] dark:text-neutral-400'
                  }`}
                >
                  SLA: {formatThaiDate(request.slaDueDate)} ({sla.label})
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดรายละเอียด"
              className="p-2 rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* 4-Step Tracking Stepper */}
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { step: 1, label: 'HR ส่งเรื่อง' },
                { step: 2, label: 'SA รับเรื่อง' },
                { step: 3, label: 'เปิดรหัส/บัญชี' },
                { step: 4, label: 'เสร็จสิ้น & ซิงค์' },
              ].map((s) => {
                const done = stepIndex >= s.step;
                const isCurrent = stepIndex === s.step && request.status !== 'completed';
                return (
                  <div key={s.step} className="space-y-1.5">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        done
                          ? 'bg-[#FFCC00]'
                          : isCurrent
                          ? 'bg-sky-500'
                          : 'bg-neutral-200 dark:bg-neutral-800'
                      }`}
                    />
                    <p
                      className={`text-[11px] font-medium ${
                        done || isCurrent
                          ? 'text-black dark:text-white font-semibold'
                          : 'text-[#696969] dark:text-neutral-500'
                      }`}
                    >
                      {s.step}. {s.label}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Rework / Cancellation Alert Banner */}
            {request.reworkReason && (
              <div className="p-4 rounded-xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/35 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-orange-700 dark:text-orange-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-orange-900 dark:text-orange-300">
                    {request.status === 'cancelled'
                      ? 'เหตุผลการยกเลิกคำขอ'
                      : 'Parts MKT SA ตีกลับให้ HR ตรวจสอบแก้ไข (Rework)'}
                  </p>
                  <p className="text-orange-900/90 dark:text-orange-200">{request.reworkReason}</p>
                </div>
              </div>
            )}

            {/* Employee & Branch Diff Summary */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-black dark:text-white">
                    {request.staffNameTh}
                    {request.staffNameEn ? ` (${request.staffNameEn})` : ''}
                  </h3>
                  <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5 tabular-nums">
                    รหัสพนักงาน <strong className="font-mono text-black dark:text-white">{request.employeeCode}</strong>
                    {' · '}
                    ตำแหน่ง <strong className="text-black dark:text-white">{request.position}</strong>
                    {request.phone ? ` · โทร ${request.phone}` : ''}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p className="text-[#696969] dark:text-neutral-400">วันที่มีผล</p>
                  <p className="font-semibold text-black dark:text-white tabular-nums">
                    {formatThaiDate(request.effectiveDate)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                <div>
                  <p className="text-[#696969] dark:text-neutral-400">รหัสพนักงานขาย (Sales Code)</p>
                  <p className="font-mono font-bold text-sm text-black dark:text-[#FFCC00] mt-0.5">
                    {request.salesCode || 'รอ SA สร้างรหัส'}
                  </p>
                </div>
                <div>
                  <p className="text-[#696969] dark:text-neutral-400">อีเมลบริษัท (@metrocat.com)</p>
                  <p className="font-mono font-medium text-black dark:text-white mt-0.5 break-all">
                    {request.corporateEmail || 'รอ SA เปิดบัญชี'}
                  </p>
                </div>
              </div>

              {request.requestType === 'transfer' && request.fromBranchName ? (
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[#696969] dark:text-neutral-400">ย้ายสาขา:</span>
                  <span className="font-medium text-black dark:text-neutral-300">
                    {request.fromCostCenter ? `${request.fromCostCenter} - ` : ''}
                    {formatCleanBranchName(request.fromBranchName)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#FFCC00] shrink-0" />
                  <span className="font-bold text-black dark:text-white">
                    {request.targetCostCenter ? `${request.targetCostCenter} - ` : ''}
                    {formatCleanBranchName(request.targetBranchName)}
                  </span>
                </div>
              ) : (
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                  <span className="text-[#696969] dark:text-neutral-400">สาขา / Cost Center: </span>
                  <span className="font-semibold text-black dark:text-white">
                    {request.targetCostCenter ? `${request.targetCostCenter} - ` : ''}
                    {formatCleanBranchName(request.targetBranchName)} ({request.targetRegion || '-'})
                  </span>
                </div>
              )}

              {request.hrNote && (
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                  <p className="text-[#696969] dark:text-neutral-400 mb-0.5">หมายเหตุจาก HR ({request.submittedByName}):</p>
                  <p className="text-black dark:text-neutral-200 whitespace-pre-wrap">{request.hrNote}</p>
                </div>
              )}
            </div>

            {/* Parts MKT SA Workbench & Checklist */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-black dark:text-white">
                    รายการสร้างรหัสขาย &amp; Account ระบบงาน (Parts MKT SA)
                  </h4>
                  <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                    ความคืบหน้า {progress.done}/{progress.total} รายการ ({progress.percent}%)
                    {request.saAssignedName ? ` · ผู้รับผิดชอบ: ${request.saAssignedName}` : ''}
                  </p>
                </div>
                {request.staffSynced && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    ซิงค์ทำเนียบพนักงานแล้ว
                  </span>
                )}
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              {/* Account Checklist Items */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {request.requestedAccounts.map((key) => {
                  const meta = ACCOUNT_CHECKLIST_META[key];
                  const isChecked = canSaAct
                    ? saCompletedAccounts.includes(key)
                    : request.completedAccounts.includes(key) || request.status === 'completed';
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!canSaAct}
                      onClick={() => toggleSaChecklist(key)}
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                        canSaAct ? 'cursor-pointer hover:border-black dark:hover:border-[#FFCC00]' : 'cursor-default'
                      } ${
                        isChecked
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/50'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          isChecked
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'border-neutral-400 dark:border-neutral-600'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-black dark:text-white">
                          {meta?.label || key}
                        </p>
                        <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                          {meta?.actionHintByType[request.requestType] || ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* SA Form Inputs (when Parts MKT SA or Admin can act) */}
              {canSaAct ? (
                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-medium text-black dark:text-neutral-200">
                          กำหนดรหัสขาย (Sales Code){' '}
                          {request.requestType === 'new_hire' ? '*' : ''}
                        </label>
                        {salesCodePoolStats.nextSequentialCode && (
                          <button
                            type="button"
                            onClick={() => setSaSalesCode(salesCodePoolStats.nextSequentialCode)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFCC00] hover:bg-[#F0C000] text-black text-[11px] font-bold cursor-pointer tabular-nums"
                          >
                            รันรหัสอัตโนมัติ ({salesCodePoolStats.nextSequentialCode})
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={saSalesCode}
                        onChange={(e) => setSaSalesCode(e.target.value.toUpperCase())}
                        placeholder={`เช่น ${salesCodePoolStats.nextSequentialCode || '593'}`}
                        className={`w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border rounded-lg text-black dark:text-white focus:outline-none ${
                          saSalesCodeCheck?.isDuplicate
                            ? 'border-red-500 focus:border-red-600'
                            : 'border-neutral-300 dark:border-neutral-700 focus:border-black dark:focus:border-[#FFCC00]'
                        }`}
                      />
                      {saSalesCodeCheck ? (
                        saSalesCodeCheck.isDuplicate && saSalesCodeCheck.primaryConflict ? (
                          <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                            รหัส {saSalesCodeCheck.normalizedCode} ถูกใช้งานแล้วโดย{' '}
                            {saSalesCodeCheck.primaryConflict.nameTh} (
                            {saSalesCodeCheck.primaryConflict.employeeCode ||
                              saSalesCodeCheck.primaryConflict.status}
                            )
                          </p>
                        ) : saSalesCodeCheck.isValidFormat ? (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                            ใช้ได้ · รหัส {saSalesCodeCheck.normalizedCode} ยังไม่ถูกใช้งานใน
                            Checking SLMN
                          </p>
                        ) : (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                            รหัสขายสำหรับพนักงานใหม่ควรเป็นตัวเลข 3 หลัก (100–999)
                          </p>
                        )
                      ) : (
                        <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-1 tabular-nums">
                          รหัสถัดไป {salesCodePoolStats.nextSequentialCode} · ช่องว่างต่ำสุด{' '}
                          {salesCodePoolStats.lowestGapCode} · ว่าง {salesCodePoolStats.availableCount}
                          /900 รหัส
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                        อีเมลบริษัทที่เปิด/ปรับปรุง (@metrocat.com)
                      </label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-[#696969] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="email"
                          value={saEmail}
                          onChange={(e) => setSaEmail(e.target.value)}
                          placeholder="name@metrocat.com"
                          className="w-full pl-8 pr-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                      เลขอ้างอิง IT Ticket / หมายเหตุ Account
                    </label>
                    <input
                      type="text"
                      value={saAccountRefNote}
                      onChange={(e) => setSaAccountRefNote(e.target.value)}
                      placeholder="เช่น ERP User: MC92105 · IT Ticket #4821"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                      บันทึกการดำเนินการ (Parts MKT SA Note)
                    </label>
                    <textarea
                      rows={2}
                      value={saNote}
                      onChange={(e) => setSaNote(e.target.value)}
                      placeholder="บันทึกผลการดำเนินการสำหรับให้ HR ตรวจสอบ..."
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                    />
                  </div>

                  <SignaturePad
                    compact
                    value={saSignatureDataUrl}
                    onChange={setSaSignatureDataUrl}
                    label="ลายเซ็นผู้ดำเนินการ (Parts MKT SA · ไม่บังคับ)"
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {request.status !== 'in_progress' && (
                      <button
                        type="button"
                        disabled={processing}
                        onClick={() => void handleSaAccept()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-black dark:bg-white text-white dark:text-black text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer disabled:opacity-60"
                      >
                        {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
                        <span>
                          {request.status === 'pending_sa' ? 'รับเรื่องเข้าคิวงาน' : 'เปลี่ยนเป็นกำลังดำเนินการ'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleSaSaveProgress()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-black dark:text-white text-xs font-semibold rounded-lg hover:border-black dark:hover:border-[#FFCC00] cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>บันทึกความคืบหน้า</span>
                    </button>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => setReworkModalOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-orange-300 dark:border-orange-700 text-orange-800 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/30 text-xs font-semibold rounded-lg hover:bg-orange-100 cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>ตีกลับ HR (Rework)</span>
                    </button>

                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleSaComplete()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60 ml-auto"
                    >
                      {processing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>ปิดงานเสร็จสิ้น &amp; ซิงค์ทำเนียบ</span>
                    </button>
                  </div>

                  {reworkModalOpen && (
                    <div className="p-3.5 rounded-lg border border-orange-300 dark:border-orange-800 bg-orange-50/70 dark:bg-orange-950/20 space-y-2.5">
                      <label className="block text-xs font-semibold text-orange-900 dark:text-orange-300">
                        ระบุข้อมูลที่ต้องการให้ HR แก้ไข / ส่งเพิ่มเติม *
                      </label>
                      <textarea
                        rows={2}
                        value={reworkReasonInput}
                        onChange={(e) => setReworkReasonInput(e.target.value)}
                        placeholder="เช่น ขาดเอกสารอนุมัติโอนย้าย หรือชื่อภาษาอังกฤษไม่ตรงกับ HR..."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-neutral-900 border border-orange-300 dark:border-orange-700 rounded-lg text-black dark:text-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReworkModalOpen(false)}
                          className="px-3 py-1.5 text-xs text-[#696969] dark:text-neutral-300 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          disabled={processing}
                          onClick={() => void handleSaRework()}
                          className="px-3.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          ยืนยันตีกลับ HR
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                (request.saNote || request.accountRefNote) && (
                  <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 text-xs space-y-1.5">
                    {request.accountRefNote && (
                      <p className="text-[#696969] dark:text-neutral-400">
                        เลขอ้างอิง IT/Account:{' '}
                        <strong className="text-black dark:text-white font-mono">
                          {request.accountRefNote}
                        </strong>
                      </p>
                    )}
                    {request.saNote && (
                      <p className="text-black dark:text-neutral-200 whitespace-pre-wrap">
                        บันทึก SA: {request.saNote}
                      </p>
                    )}
                  </div>
                )
              )}
            </div>

            {/* HR / Admin Action Bar */}
            {(canHrEdit || canCancel || isAdmin) && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
                <div className="flex flex-wrap items-center gap-2">
                  {canHrEdit && (
                    <button
                      type="button"
                      onClick={() => onRequestEdit(request, attachments)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>
                        {request.status === 'rework_hr' ? 'แก้ไข & ส่งกลับให้ SA' : 'แก้ไขรายละเอียดคำขอ'}
                      </span>
                    </button>
                  )}
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => setCancelModalOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-neutral-700 dark:text-neutral-300 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                    >
                      <span>ยกเลิกคำขอ</span>
                    </button>
                  )}
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void handleDeleteRequest()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบคำขอ (Admin)</span>
                  </button>
                )}
              </div>
            )}

            {cancelModalOpen && (
              <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/20 space-y-2.5">
                <label className="block text-xs font-semibold text-red-900 dark:text-red-300">
                  ระบุเหตุผลการยกเลิกคำขอ *
                </label>
                <input
                  type="text"
                  value={cancelReasonInput}
                  onChange={(e) => setCancelReasonInput(e.target.value)}
                  placeholder="เช่น พนักงานสละสิทธิ์ไม่เริ่มงาน"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-neutral-900 border border-red-300 dark:border-red-800 rounded-lg text-black dark:text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(false)}
                    className="px-3 py-1.5 text-xs text-[#696969] cursor-pointer"
                  >
                    ปิด
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void handleCancelRequest()}
                    className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    ยืนยันยกเลิกคำขอ
                  </button>
                </div>
              </div>
            )}

            {/* Attachments Section */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold text-black dark:text-white uppercase tracking-wider">
                เอกสารแนบ ({attachments.length})
              </h4>
              {loadingSub ? (
                <div className="flex items-center gap-2 text-xs text-[#696969]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>กำลังโหลดเอกสารแนบและประวัติ...</span>
                </div>
              ) : attachments.length === 0 ? (
                <p className="text-xs text-[#696969] dark:text-neutral-500">ไม่มีเอกสารแนบในคำขอนี้</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => setPreviewAttachment(att)}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:border-black dark:hover:border-[#FFCC00] text-left cursor-pointer transition-colors"
                    >
                      {att.mimeType.startsWith('image/') ? (
                        <img
                          src={att.dataUrl}
                          alt={att.fileName}
                          className="w-11 h-11 rounded object-cover border border-neutral-200 dark:border-neutral-800 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-[#696969]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-black dark:text-white truncate">
                          {att.fileName}
                        </p>
                        <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                          {formatBytes(att.fileSizeBytes)} · คลิกเพื่อดู
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Chronological Audit Trail */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-black dark:text-white flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>ประวัติการส่งต่อและดำเนินการ (HR ↔ Parts MKT SA Audit Trail)</span>
              </h4>
              <div className="space-y-2.5 border-l-2 border-neutral-200 dark:border-neutral-800 pl-4 ml-1.5">
                {auditLogs.map((log) => (
                  <div key={log.id} className="relative text-xs space-y-0.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FFCC00] border-2 border-white dark:border-neutral-900 absolute -left-[22px] top-1" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-black dark:text-white">
                        {REQUEST_AUDIT_LABELS[log.action] || log.action}
                      </span>
                      <span className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatThaiDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                      โดย {log.actorName} ({ROLE_META[log.actorRole]?.label || log.actorRole})
                    </p>
                    {log.note && (
                      <p className="text-xs text-black dark:text-neutral-300 bg-[#FAFAFA] dark:bg-neutral-950 px-2.5 py-1.5 rounded border border-neutral-200 dark:border-neutral-800 mt-1">
                        {log.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <AttachmentLightbox
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </>
  );
}
