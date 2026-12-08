import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  FileText,
  History,
  Loader2,
  Paperclip,
  PenTool,
  RotateCcw,
  ShieldAlert,
  Stamp,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import {
  deleteExpenseClaim,
  fetchExpenseAttachments,
  fetchExpenseAuditLogs,
  hqDecision,
  supervisorDecision,
  updateOwnSignature,
} from '../services/expenseService';
import {
  APPROVAL_AUTHORITY_TIERS,
  AUDIT_ACTION_LABELS,
  canTierApproveAmount,
  ExpenseAttachment,
  ExpenseAuditLog,
  ExpenseClaim,
  FIELD_ACTIVITY_LABELS,
  getRequiredApprovalTier,
  MAIN_CATEGORY_LABELS,
  ROLE_META,
  STATUS_META,
  VALIDATION_LIMITS,
  VEHICLE_TYPE_LABELS,
} from '../types/expense';
import {
  formatBytes,
  formatRegionLabel,
  formatThaiDate,
  formatThaiDateTime,
  formatTHB,
  getTodayIsoDate,
  resolveExpenseRegion,
} from '../utils/format';
import { AttachmentLightbox } from './AttachmentLightbox';
import { SignatureCaptureModal } from './SignaturePad';

interface ExpenseDetailDrawerProps {
  expense: ExpenseClaim | null;
  onClose: () => void;
  onRequestEdit: (expense: ExpenseClaim, attachments: ExpenseAttachment[]) => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function ExpenseDetailDrawer({
  expense,
  onClose,
  onRequestEdit,
  onSuccess,
  onError,
}: ExpenseDetailDrawerProps) {
  const { effectiveActor, userProfile, branches } = useFirebase();
  const [attachments, setAttachments] = useState<ExpenseAttachment[]>([]);
  const [auditLogs, setAuditLogs] = useState<ExpenseAuditLog[]>([]);
  const [loadingSubdata, setLoadingSubdata] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<ExpenseAttachment | null>(null);

  const [actionMode, setActionMode] = useState<
    'none' | 'approve' | 'rework' | 'reject' | 'disburse' | 'delete_confirm'
  >('none');
  const [noteInput, setNoteInput] = useState('');
  const [paymentRefInput, setPaymentRefInput] = useState('');
  const [draftSignatureDataUrl, setDraftSignatureDataUrl] = useState('');
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!expense) return;
    let active = true;
    setLoadingSubdata(true);
    setActionMode('none');
    setNoteInput('');
    setPaymentRefInput('');
    setDraftSignatureDataUrl(userProfile?.signatureDataUrl || '');
    setShowSignatureModal(false);

    Promise.all([
      fetchExpenseAttachments(expense.id),
      fetchExpenseAuditLogs(expense.id),
    ])
      .then(([atts, logs]) => {
        if (!active) return;
        setAttachments(atts);
        setAuditLogs(logs);
      })
      .catch((err) => {
        if (!active) return;
        onError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลเอกสารแนบได้');
      })
      .finally(() => {
        if (active) setLoadingSubdata(false);
      });

    return () => {
      active = false;
    };
  }, [expense?.id, expense?.updatedAt?.toMillis?.() ?? 0]);

  if (!expense || !effectiveActor || !userProfile) return null;

  const statusMeta = STATUS_META[expense.status];
  const resolvedRegion = resolveExpenseRegion(expense, branches);
  const isOwner = expense.submittedByUid === userProfile.uid;
  const requiredTier = getRequiredApprovalTier(expense.amount);
  const userTierObj = APPROVAL_AUTHORITY_TIERS.find((t) => t.key === userProfile.approvalTier);
  const tierEligible =
    userProfile.role === 'admin' || canTierApproveAmount(userProfile.approvalTier, expense.amount);

  const isAdminActive = userProfile.role === 'admin' && effectiveActor.role === 'admin';

  const canEditOrResubmit =
    isAdminActive ||
    (isOwner && (expense.status === 'rejected' || expense.status === 'pending_supervisor'));

  const canDeleteExpense = isAdminActive;

  const canSupervisorReview =
    expense.status === 'pending_supervisor' &&
    (effectiveActor.role === 'supervisor' || effectiveActor.role === 'admin') &&
    (userProfile.role === 'supervisor' || userProfile.role === 'admin');

  const canHqProcess =
    expense.status === 'pending_hq' &&
    (effectiveActor.role === 'hq_finance' || effectiveActor.role === 'admin') &&
    (userProfile.role === 'hq_finance' || userProfile.role === 'admin');

  const handleConfirmSupervisor = async (decision: 'approve' | 'rework' | 'reject') => {
    if ((decision === 'rework' || decision === 'reject') && noteInput.trim().length < 2) {
      onError(
        decision === 'rework'
          ? 'กรุณาระบุเหตุผลการส่งกลับ Rework ให้พนักงานขายทราบ'
          : 'กรุณาระบุเหตุผลการปฏิเสธ (Reject)'
      );
      return;
    }
    setProcessing(true);
    try {
      await supervisorDecision({
        expense,
        decision,
        note: noteInput,
        signatureDataUrl: decision === 'approve' ? draftSignatureDataUrl : '',
        isAdminUser: userProfile.role === 'admin',
        actor: effectiveActor,
      });
      onSuccess(
        decision === 'approve'
          ? `RM อนุมัติรายการ ${expense.expenseNo} ส่งต่อ SA Admin เรียบร้อยแล้ว`
          : decision === 'rework'
          ? `ส่งกลับ Rework รายการ ${expense.expenseNo} ให้พนักงานแก้ไขแล้ว`
          : `ปฏิเสธรายการ (Reject) ${expense.expenseNo} เรียบร้อยแล้ว`
      );
      setActionMode('none');
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmHq = async (decision: 'disburse' | 'rework' | 'reject') => {
    if (decision === 'disburse') {
      if (!tierEligible) {
        onError(
          `วงเงินเกินอำนาจอนุมัติของคุณ (${userTierObj?.title || ''}) รายการนี้ต้องให้ ${requiredTier.title} อนุมัติ`
        );
        return;
      }
    }
    if ((decision === 'rework' || decision === 'reject') && noteInput.trim().length < 2) {
      onError(
        decision === 'rework'
          ? 'กรุณาระบุเหตุผลการส่งกลับ Rework'
          : 'กรุณาระบุเหตุผลการปฏิเสธ (Reject)'
      );
      return;
    }
    setProcessing(true);
    try {
      await hqDecision({
        expense,
        decision,
        paymentRef: paymentRefInput,
        note: noteInput,
        signatureDataUrl: decision === 'disburse' ? draftSignatureDataUrl : '',
        isAdminUser: userProfile.role === 'admin',
        actor: effectiveActor,
      });
      onSuccess(
        decision === 'disburse'
          ? `SA Admin อนุมัติเบิกจ่ายรายการ ${expense.expenseNo} สำเร็จ`
          : decision === 'rework'
          ? `SA Admin ส่งกลับ Rework รายการ ${expense.expenseNo} เรียบร้อยแล้ว`
          : `SA Admin ปฏิเสธรายการ (Reject) ${expense.expenseNo} เรียบร้อยแล้ว`
      );
      setActionMode('none');
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmDelete = async () => {
    setProcessing(true);
    try {
      await deleteExpenseClaim({
        expense,
        actor: effectiveActor,
      });
      onSuccess(`ลบรายการ ${expense.expenseNo} และไฟล์แนบที่เกี่ยวข้องเรียบร้อยแล้ว`);
      setActionMode('none');
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้');
    } finally {
      setProcessing(false);
    }
  };

  const pipelineSteps = [
    { key: 'submit', label: '1. พนักงานขายยื่นเบิก', done: true },
    {
      key: 'supervisor',
      label: '2. RM ตรวจสอบ 1',
      done: expense.status === 'pending_hq' || expense.status === 'disbursed',
      current: expense.status === 'pending_supervisor',
    },
    {
      key: 'hq',
      label: '3. SA Admin ตรวจสอบ 2',
      done: expense.status === 'disbursed',
      current: expense.status === 'pending_hq',
    },
    {
      key: 'done',
      label: '4. อนุมัติตามมูลค่า / Complete',
      done: expense.status === 'disbursed',
    },
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 flex justify-end no-print"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={`รายละเอียดรายการ ${expense.expenseNo}`}
      >
        <div
          className="bg-white dark:bg-neutral-900 w-full max-w-2xl h-dvh sm:h-full flex flex-col border-l border-neutral-200 dark:border-neutral-800 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-sm font-semibold text-black dark:text-white tabular-nums">
                  {expense.expenseNo}
                </span>
                <span className="text-xs text-[#696969] dark:text-neutral-500">·</span>
                <span className={`text-xs font-semibold ${statusMeta.textColor}`}>
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1">
                ภาค: <span className="text-black dark:text-[#FFCC00] font-medium">{formatRegionLabel(resolvedRegion)}</span>
                {' · '}
                {expense.branchName}
                {expense.costCenter ? (
                  <span className="font-mono text-black dark:text-neutral-200"> (CC: {expense.costCenter})</span>
                ) : null}{' '}
                · วันที่ค่าใช้จ่าย {formatThaiDate(expense.expenseDate)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างรายละเอียด"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Drawer Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
            {/* Stepper Progress */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 bg-[#FAFAFA] dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-800 rounded-lg">
              {pipelineSteps.map((step) => (
                <div key={step.key} className="space-y-1.5">
                  <div
                    className={`h-1.5 rounded-full ${
                      expense.status === 'rejected' && !step.done
                        ? 'bg-orange-400 dark:bg-orange-700'
                        : expense.status === 'final_rejected' && !step.done
                        ? 'bg-red-500 dark:bg-red-800'
                        : step.done
                        ? 'bg-black dark:bg-white'
                        : step.current
                        ? 'bg-[#FFCC00]'
                        : 'bg-neutral-200 dark:bg-neutral-700'
                    }`}
                  />
                  <p
                    className={`text-[11px] leading-tight ${
                      step.done || step.current
                        ? 'text-black dark:text-white font-medium'
                        : 'text-[#696969] dark:text-neutral-400'
                    }`}
                  >
                    {step.label}
                  </p>
                </div>
              ))}
            </div>

            {expense.status === 'rejected' && expense.rejectionReason && (
              <div className="p-4 rounded-lg bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800">
                <p className="text-xs font-semibold text-orange-900 dark:text-orange-300 mb-1">
                  Rework — รายการถูกส่งกลับเพื่อแก้ไขและส่งตรวจใหม่
                </p>
                <p className="text-sm text-orange-900 dark:text-orange-200">{expense.rejectionReason}</p>
              </div>
            )}

            {expense.status === 'final_rejected' && (
              <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
                <p className="text-xs font-semibold text-red-900 dark:text-red-300 mb-1">
                  Reject — รายการถูกปฏิเสธคำขอเบิก (ไม่สามารถส่งตรวจซ้ำได้)
                </p>
                {expense.rejectionReason && (
                  <p className="text-sm text-red-800 dark:text-red-200">{expense.rejectionReason}</p>
                )}
              </div>
            )}

            {/* Approval Authority Tier Notice */}
            <div className="px-4 py-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="text-[#696969] dark:text-neutral-400">ผู้มีอำนาจอนุมัติตามมูลค่า: </span>
                <span className="font-semibold text-black dark:text-[#FFCC00]">
                  {requiredTier.title}
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#696969] dark:text-neutral-400">
                วงเงิน {requiredTier.budgetLabel}
              </span>
            </div>

            {/* Amount & Core Metadata */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <p className="text-xs text-[#696969] dark:text-neutral-400">
                    {MAIN_CATEGORY_LABELS[expense.mainCategory]} · {expense.subCategory}
                    {expense.fieldActivityType
                      ? ` · ${FIELD_ACTIVITY_LABELS[expense.fieldActivityType]}`
                      : ''}
                  </p>
                  <p className="text-sm font-medium text-black dark:text-white mt-1">
                    ชื่อผู้ขอเบิก:{' '}
                    {expense.requesterEmployeeCode ? (
                      <span className="font-mono text-xs font-semibold mr-1">
                        [{expense.requesterEmployeeCode}]
                      </span>
                    ) : null}
                    {expense.requesterName || expense.submittedByName}
                    {expense.requesterPosition ? (
                      <span className="text-xs font-normal text-[#696969] dark:text-neutral-400">
                        {' '}
                        · {expense.requesterPosition}
                      </span>
                    ) : null}
                  </p>
                  {(expense.requesterEmployeeCode || expense.requesterSalesCode) && (
                    <p className="text-xs text-[#696969] dark:text-neutral-400 font-mono mt-0.5 tabular-nums">
                      {expense.requesterEmployeeCode ? `รหัสพนักงาน: ${expense.requesterEmployeeCode}` : ''}
                      {expense.requesterEmployeeCode && expense.requesterSalesCode ? ' · ' : ''}
                      {expense.requesterSalesCode ? `รหัสขาย: ${expense.requesterSalesCode}` : ''}
                    </p>
                  )}
                  {expense.requesterName && expense.requesterName !== expense.submittedByName && (
                    <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                      ผู้บันทึกเอกสารเข้าระบบ: {expense.submittedByName}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#696969] dark:text-neutral-400">จำนวนเงินขอเบิก</p>
                  <p className="text-2xl font-bold text-black dark:text-[#FFCC00] tabular-nums">
                    {formatTHB(expense.amount)}
                  </p>
                </div>
              </div>

              {expense.fieldActivityType && (
                <div className="py-3 border-b border-neutral-200 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#FAFAFA] dark:bg-neutral-800/50 -mx-5 px-5">
                  <div>
                    <span className="text-[#696969] dark:text-neutral-400 block">ลักษณะการปฏิบัติงาน</span>
                    <span className="text-black dark:text-white font-medium mt-0.5 block">
                      {FIELD_ACTIVITY_LABELS[expense.fieldActivityType]}
                    </span>
                  </div>
                  {expense.fieldActivityType === 'customer_visit' && (
                    <>
                      <div>
                        <span className="text-[#696969] dark:text-neutral-400 block">รหัสลูกค้า</span>
                        <span className="text-black dark:text-white font-semibold font-mono mt-0.5 block">
                          {expense.customerCode || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#696969] dark:text-neutral-400 block">ชื่อลูกค้า</span>
                        <span className="text-black dark:text-white font-medium mt-0.5 block">
                          {expense.customerName || '-'}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}

              {(expense.vehicleType || expense.licensePlate || (expense.roundTripKm && expense.roundTripKm > 0)) && (
                <div className="py-3.5 border-b border-neutral-200 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#FAFAFA] dark:bg-neutral-800/50 -mx-5 px-5">
                  <div>
                    <span className="text-[#696969] dark:text-neutral-400 block">ข้อมูลรถ</span>
                    <span className="text-black dark:text-white font-medium mt-0.5 block">
                      {expense.vehicleType ? VEHICLE_TYPE_LABELS[expense.vehicleType] : '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#696969] dark:text-neutral-400 block">ทะเบียนรถ</span>
                    <span className="text-black dark:text-white font-medium font-mono mt-0.5 block">
                      {expense.licensePlate || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#696969] dark:text-neutral-400 block">ระยะทางไป - กลับ</span>
                    <span className="text-black dark:text-white font-semibold tabular-nums mt-0.5 block">
                      {expense.roundTripKm && expense.roundTripKm > 0
                        ? `${expense.roundTripKm.toLocaleString('th-TH', { maximumFractionDigits: 1 })} กม.`
                        : '-'}
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-4 space-y-3">
                <div>
                  <p className="text-xs font-medium text-[#696969] dark:text-neutral-400 mb-1">
                    รายละเอียดค่าใช้จ่าย
                  </p>
                  <p className="text-sm text-black dark:text-neutral-100 leading-relaxed whitespace-pre-wrap">
                    {expense.description}
                  </p>
                </div>

                {(expense.supervisorActionByName ||
                  expense.supervisorNote ||
                  expense.supervisorSignatureDataUrl ||
                  expense.hqActionByName ||
                  expense.hqNote ||
                  expense.hqSignatureDataUrl ||
                  expense.paymentRef) && (
                  <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {(expense.supervisorActionByName ||
                      expense.supervisorNote ||
                      expense.supervisorSignatureDataUrl) && (
                      <div className="p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <div>
                          <span className="text-[#696969] dark:text-neutral-400">ผู้ตรวจสอบ 1 (RM): </span>
                          <span className="text-black dark:text-white font-medium">
                            {expense.supervisorActionByName || '-'}
                          </span>
                        </div>
                        {expense.supervisorNote && (
                          <p className="text-[11px] text-black dark:text-neutral-200">
                            <span className="text-[#696969] dark:text-neutral-400">ข้อเสนอแนะ: </span>
                            {expense.supervisorNote}
                          </p>
                        )}
                        {expense.supervisorSignatureDataUrl && (
                          <div className="pt-1">
                            <img
                              src={expense.supervisorSignatureDataUrl}
                              alt="ลายเซ็น RM"
                              className="h-10 w-auto object-contain bg-white rounded px-2 py-0.5 border border-neutral-200"
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {(expense.hqActionByName || expense.hqNote || expense.hqSignatureDataUrl) && (
                      <div className="p-2.5 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 space-y-1.5">
                        <div>
                          <span className="text-[#696969] dark:text-neutral-400">ผู้ตรวจสอบ 2 / ผู้อนุมัติ (SA Admin): </span>
                          <span className="text-black dark:text-white font-medium">
                            {expense.hqActionByName || '-'}
                          </span>
                        </div>
                        {expense.hqNote && (
                          <p className="text-[11px] text-black dark:text-neutral-200">
                            <span className="text-[#696969] dark:text-neutral-400">ข้อเสนอแนะ: </span>
                            {expense.hqNote}
                          </p>
                        )}
                        {expense.hqSignatureDataUrl && (
                          <div className="pt-1">
                            <img
                              src={expense.hqSignatureDataUrl}
                              alt="ลายเซ็นส่วนกลาง"
                              className="h-10 w-auto object-contain bg-white rounded px-2 py-0.5 border border-neutral-200"
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {expense.paymentRef && (
                      <div className="sm:col-span-2">
                        <span className="text-[#696969] dark:text-neutral-400">เลขที่อ้างอิงการโอน / ใบสำคัญจ่าย: </span>
                        <span className="font-mono text-black dark:text-[#FFCC00] font-semibold">
                          {expense.paymentRef}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Supporting Documents Gallery */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-black dark:text-white flex items-center gap-2">
                  <Paperclip className="w-4 h-4" />
                  <span>เอกสารหลักฐานประกอบ ({attachments.length || expense.attachmentCount})</span>
                </h3>
                <span className="text-xs text-[#696969] dark:text-neutral-400">คลิกที่เอกสารเพื่อซูมตรวจสอบ</span>
              </div>

              {loadingSubdata ? (
                <div className="grid grid-cols-2 gap-3">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-32 rounded-lg bg-neutral-100 dark:bg-neutral-800 animate-pulse border border-neutral-200 dark:border-neutral-700"
                    />
                  ))}
                </div>
              ) : attachments.length === 0 ? (
                <p className="text-xs text-[#696969] dark:text-neutral-400 p-4 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                  ไม่พบไฟล์แนบในรายการนี้
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {attachments.map((att) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => setLightboxItem(att)}
                      className="group text-left border border-neutral-200 dark:border-neutral-800 hover:border-black dark:hover:border-[#FFCC00] rounded-lg overflow-hidden bg-white dark:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      <div className="h-36 bg-neutral-100 dark:bg-neutral-950 relative flex items-center justify-center overflow-hidden">
                        {att.mimeType === 'application/pdf' ? (
                          <div className="flex flex-col items-center gap-1.5 text-black dark:text-white">
                            <FileText className="w-8 h-8" />
                            <span className="text-xs font-medium">เอกสาร PDF</span>
                          </div>
                        ) : (
                          <img
                            src={att.dataUrl}
                            alt={att.fileName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1.5 px-3 py-1.5 bg-black text-white text-xs font-medium rounded-md">
                            <ZoomIn className="w-3.5 h-3.5 text-[#FFCC00]" />
                            ขยายตรวจสอบ
                          </span>
                        </div>
                      </div>
                      <div className="p-2.5 border-t border-neutral-100 dark:border-neutral-700">
                        <p className="text-xs font-medium text-black dark:text-white truncate">{att.fileName}</p>
                        <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                          {formatBytes(att.fileSizeBytes)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Chronological Audit Trail */}
            <div>
              <h3 className="text-sm font-semibold text-black dark:text-white flex items-center gap-2 mb-3">
                <History className="w-4 h-4" />
                <span>ประวัติการตรวจสอบและอนุมัติ (Audit Trail)</span>
              </h3>

              {loadingSubdata ? (
                <div className="space-y-2">
                  <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-lg animate-pulse" />
                  <div className="h-12 bg-neutral-100 dark:bg-neutral-800 rounded-lg animate-pulse" />
                </div>
              ) : (
                <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-100 dark:divide-neutral-800">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-black dark:text-white">
                          {AUDIT_ACTION_LABELS[log.action]}
                        </p>
                        <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                          โดย {log.actorName} ({ROLE_META[log.actorRole].label})
                        </p>
                        {log.note && (
                          <p className="text-xs text-black dark:text-neutral-200 mt-1.5 bg-[#FAFAFA] dark:bg-neutral-800 px-2.5 py-1.5 rounded border border-neutral-200 dark:border-neutral-700">
                            {log.note}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums whitespace-nowrap shrink-0">
                        {formatThaiDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Action Footer */}
          {(canEditOrResubmit || canDeleteExpense || canSupervisorReview || canHqProcess) && (
            <div className="px-4 sm:px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:py-4 border-t border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-900 space-y-3">
              {actionMode === 'none' && (
                <div className="space-y-2.5">
                  {canHqProcess && !tierEligible && (
                    <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-300">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>
                        สิทธิ์ของคุณ ({userTierObj?.title}) อนุมัติได้{userTierObj?.budgetLabel} · รายการนี้ต้องให้{' '}
                        <strong>{requiredTier.title}</strong> ({requiredTier.budgetLabel}) อนุมัติเบิกจ่าย
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {canDeleteExpense && (
                      <button
                        type="button"
                        onClick={() => setActionMode('delete_confirm')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-red-300 dark:border-red-800 bg-white dark:bg-neutral-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-red-700 dark:text-red-400 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>ลบรายการ</span>
                      </button>
                    )}

                    {canEditOrResubmit && (
                      <button
                        type="button"
                        onClick={() => onRequestEdit(expense, attachments)}
                        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] border border-black dark:border-neutral-600 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-black dark:text-white text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>
                          {expense.status === 'rejected' && !isAdminActive
                            ? 'แก้ไข Rework และส่งตรวจใหม่'
                            : isAdminActive
                            ? 'แก้ไข / ปรับสถานะรายการ'
                            : 'แก้ไขรายละเอียด'}
                        </span>
                      </button>
                    )}

                    {canSupervisorReview && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode('rework');
                            setNoteInput('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-orange-300 dark:border-orange-700 bg-white dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-orange-700 dark:text-orange-400 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Rework</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode('reject');
                            setNoteInput('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-red-300 dark:border-red-800 bg-white dark:bg-neutral-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-red-700 dark:text-red-400 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode('approve');
                            setNoteInput('');
                            setDraftSignatureDataUrl(userProfile.signatureDataUrl || '');
                          }}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>อนุมัติส่ง SA Admin</span>
                        </button>
                      </>
                    )}

                    {canHqProcess && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode('rework');
                            setNoteInput('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-orange-300 dark:border-orange-700 bg-white dark:bg-neutral-800 hover:bg-orange-50 dark:hover:bg-orange-950/40 text-orange-700 dark:text-orange-400 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Rework</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionMode('reject');
                            setNoteInput('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[44px] border border-red-300 dark:border-red-800 bg-white dark:bg-neutral-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-red-700 dark:text-red-400 text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <XCircle className="w-4 h-4" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={!tierEligible}
                          onClick={() => {
                            setActionMode('disburse');
                            setNoteInput('');
                            setPaymentRefInput('');
                            setDraftSignatureDataUrl(userProfile.signatureDataUrl || '');
                          }}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>อนุมัติเบิกจ่ายสำเร็จ</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {actionMode === 'approve' && (
                <div className="space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-semibold text-black dark:text-white flex items-center gap-1.5">
                        <Stamp className="w-3.5 h-3.5 text-black dark:text-[#FFCC00]" />
                        <span>ข้อเสนอแนะจาก RM (สแตมป์ติดใบสรุป PDF ตั้งแต่อนุมัติ)</span>
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {[
                        'เอกสารครบถ้วน อนุมัติส่ง SA Admin',
                        'ตรวจสอบยอดตามบิลจริงแล้ว',
                        'อนุมัติตามสิทธิ์',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            setNoteInput((prev) =>
                              prev.trim() ? `${prev.trim()} · ${preset}` : preset
                            )
                          }
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={noteInput}
                      maxLength={VALIDATION_LIMITS.SUGGESTION_MAX}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="ระบุข้อเสนอแนะเพื่อสแตมป์ลงกล่องผู้ตรวจสอบ 1 (RM) ในใบสรุปเบิกจ่าย (ถ้ามี)..."
                      className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/70">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {draftSignatureDataUrl ? (
                        <img
                          src={draftSignatureDataUrl}
                          alt="ลายเซ็นสแตมป์"
                          className="h-9 w-auto object-contain bg-white rounded px-2 py-0.5 border border-neutral-200 shrink-0"
                        />
                      ) : (
                        <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                          ยังไม่มีลายเซ็นสแตมป์
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-black dark:text-white truncate">
                          {effectiveActor.displayName} · {formatThaiDate(getTodayIsoDate())}
                        </p>
                        <p className="text-[10px] text-[#696969] dark:text-neutral-400 truncate">
                          {draftSignatureDataUrl
                            ? 'พร้อมสแตมป์ลายเซ็นและข้อเสนอแนะลงเอกสาร'
                            : 'แนะนำให้เซ็นลายเซ็นเพื่อสแตมป์ติดใบสรุปอัตโนมัติ'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSignatureModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-600 rounded-md text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>{draftSignatureDataUrl ? 'เปลี่ยน / เซ็นใหม่' : 'เซ็นลายเซ็นสแตมป์'}</span>
                    </button>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('none')}
                      className="px-4 py-2 text-xs font-medium text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleConfirmSupervisor('approve')}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>ยืนยันอนุมัติ &amp; ส่งต่อ SA Admin</span>
                    </button>
                  </div>
                </div>
              )}

              {actionMode === 'rework' && (
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-orange-800 dark:text-orange-300">
                    Rework — ส่งกลับให้พนักงานขายแก้ไขและยื่นใหม่ *
                  </label>
                  <textarea
                    rows={2}
                    value={noteInput}
                    maxLength={VALIDATION_LIMITS.REJECTION_REASON_MAX}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="ระบุสิ่งที่ต้องแก้ไข เช่น แนบภาพใบเสร็จให้ชัดเจน / ระบุทะเบียนรถให้ถูกต้อง"
                    className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-orange-300 dark:border-orange-700 rounded-lg focus:outline-none focus:border-orange-600"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('none')}
                      className="px-4 py-2 text-xs font-medium text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        void (canSupervisorReview
                          ? handleConfirmSupervisor('rework')
                          : handleConfirmHq('rework'))
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>ยืนยันส่งกลับ Rework</span>
                    </button>
                  </div>
                </div>
              )}

              {actionMode === 'reject' && (
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-red-800 dark:text-red-400">
                    Reject — ปฏิเสธรายการ (ปิดเอกสารไม่อนุมัติ พนักงานจะไม่สามารถแก้ไขส่งซ้ำได้) *
                  </label>
                  <textarea
                    rows={2}
                    value={noteInput}
                    maxLength={VALIDATION_LIMITS.REJECTION_REASON_MAX}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="ระบุเหตุผลการไม่อนุมัติ เช่น รายการเบิกซ้ำซ้อน / ไม่เข้าเกณฑ์งบประมาณบริษัท"
                    className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-red-300 dark:border-red-700 rounded-lg focus:outline-none focus:border-red-600"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('none')}
                      className="px-4 py-2 text-xs font-medium text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() =>
                        void (canSupervisorReview
                          ? handleConfirmSupervisor('reject')
                          : handleConfirmHq('reject'))
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>ยืนยัน Reject รายการ</span>
                    </button>
                  </div>
                </div>
              )}

              {actionMode === 'disburse' && (
                <div className="space-y-3">
                  <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-black dark:text-white">
                      ระดับอำนาจอนุมัติ: <strong>{requiredTier.title}</strong>
                    </span>
                    <span className="font-mono text-[11px] text-[#696969] dark:text-neutral-400">
                      {requiredTier.budgetLabel}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-xs font-medium text-black dark:text-white mb-1">
                        เลขที่อ้างอิงการโอน / ใบสำคัญจ่าย (ไม่บังคับ)
                      </label>
                      <input
                        type="text"
                        value={paymentRefInput}
                        maxLength={VALIDATION_LIMITS.PAYMENT_REF_MAX}
                        onChange={(e) => setPaymentRefInput(e.target.value)}
                        placeholder="เช่น PV-256911-084 หรือ Ref โอนธนาคาร"
                        className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-black dark:text-white flex items-center gap-1.5 mb-1.5">
                        <Stamp className="w-3.5 h-3.5 text-black dark:text-[#FFCC00]" />
                        <span>ข้อเสนอแนะจากส่วนกลาง (สแตมป์ติดใบสรุป PDF ตั้งแต่อนุมัติจ่าย)</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {[
                          'ตรวจสอบเอกสารถูกต้อง โอนจ่ายแล้ว',
                          'อนุมัติเบิกจ่ายตามรอบบัญชี',
                          'ยอดเงินตรงตามใบเสร็จ',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setNoteInput((prev) =>
                                prev.trim() ? `${prev.trim()} · ${preset}` : preset
                              )
                            }
                            className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={noteInput}
                        maxLength={VALIDATION_LIMITS.SUGGESTION_MAX}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="ระบุข้อเสนอแนะเพื่อสแตมป์ลงกล่องผู้อนุมัติเบิกจ่ายในใบสรุป (ถ้ามี)..."
                        className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/70">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {draftSignatureDataUrl ? (
                        <img
                          src={draftSignatureDataUrl}
                          alt="ลายเซ็นสแตมป์ส่วนกลาง"
                          className="h-9 w-auto object-contain bg-white rounded px-2 py-0.5 border border-neutral-200 shrink-0"
                        />
                      ) : (
                        <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                          ยังไม่มีลายเซ็นสแตมป์
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-black dark:text-white truncate">
                          {effectiveActor.displayName} · {formatThaiDate(getTodayIsoDate())}
                        </p>
                        <p className="text-[10px] text-[#696969] dark:text-neutral-400 truncate">
                          {draftSignatureDataUrl
                            ? 'พร้อมสแตมป์ลายเซ็นและข้อเสนอแนะลงเอกสาร'
                            : 'แนะนำให้เซ็นลายเซ็นเพื่อสแตมป์ติดใบสรุปอัตโนมัติ'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSignatureModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-600 rounded-md text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>{draftSignatureDataUrl ? 'เปลี่ยน / เซ็นใหม่' : 'เซ็นลายเซ็นสแตมป์'}</span>
                    </button>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('none')}
                      className="px-4 py-2 text-xs font-medium text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleConfirmHq('disburse')}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFCC00] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>ยืนยันเบิกจ่าย &amp; สแตมป์สำเร็จ</span>
                    </button>
                  </div>
                </div>
              )}

              {actionMode === 'delete_confirm' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800">
                    <p className="text-xs font-semibold text-red-900 dark:text-red-300">
                      ยืนยันการลบรายการค่าใช้จ่าย {expense.expenseNo} ถาวร?
                    </p>
                    <p className="text-xs text-red-800 dark:text-red-200 mt-1">
                      การลบจะลบข้อมูลรายการเบิก ไฟล์แนบ และประวัติการตรวจสอบทั้งหมดออกจากระบบ (ไม่สามารถกู้คืนได้)
                    </p>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActionMode('none')}
                      className="px-4 py-2 text-xs font-medium text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={processing}
                      onClick={() => void handleConfirmDelete()}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>ยืนยันลบรายการถาวร</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AttachmentLightbox attachment={lightboxItem} onClose={() => setLightboxItem(null)} />

      <SignatureCaptureModal
        isOpen={showSignatureModal}
        title="เซ็น / เลือกลายเซ็นสแตมป์อนุมัติ"
        initialValue={draftSignatureDataUrl}
        onClose={() => setShowSignatureModal(false)}
        onConfirm={async (dataUrl, saveToProfile) => {
          setDraftSignatureDataUrl(dataUrl);
          if (saveToProfile && userProfile?.uid) {
            await updateOwnSignature(userProfile.uid, dataUrl);
          }
        }}
      />
    </>
  );
}
