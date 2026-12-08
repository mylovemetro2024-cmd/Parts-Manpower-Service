import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FileText,
  Loader2,
  Paperclip,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useFirebase } from '../context/FirebaseContext';
import { resubmitOrEditStaffRequest, submitStaffRequest } from '../services/staffRequestService';
import { PendingAttachmentDraft, StaffMember } from '../types/expense';
import {
  ACCOUNT_CHECKLIST_META,
  AccountChecklistKey,
  ALL_ACCOUNT_CHECKLIST_KEYS,
  computeDefaultSlaDate,
  DEFAULT_ACCOUNTS_BY_TYPE,
  REQUEST_TYPE_META,
  STAFF_REQ_LIMITS,
  StaffRequest,
  StaffRequestAttachment,
  StaffRequestPriority,
  StaffRequestStatus,
  StaffRequestType,
} from '../types/staffRequest';
import { formatCleanBranchName } from '../utils/filters';
import { formatBytes, getTodayIsoDate } from '../utils/format';
import { compressAttachmentFile } from '../utils/imageCompress';
import {
  buildUsedSalesCodeRegistry,
  checkDuplicateSalesCode,
  getSalesCodePoolStats,
} from '../utils/salesCode';
import { SignaturePad } from './SignaturePad';

interface StaffRequestFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingRequest?: StaffRequest | null;
  existingAttachments?: StaffRequestAttachment[];
  prefillType?: StaffRequestType;
  prefillStaff?: StaffMember | null;
  prefillSalesCode?: string;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

const COMMON_POSITIONS = [
  'PSSR',
  'PSS',
  'Sales Representative',
  'Inside Sales',
  'Parts Sales Coordinator',
  'BRANCH MANAGER',
  'ABM',
  'REGION MANAGER',
];

export function StaffRequestFormModal({
  isOpen,
  onClose,
  editingRequest,
  existingAttachments = [],
  prefillType,
  prefillStaff,
  prefillSalesCode,
  onSuccess,
  onError,
}: StaffRequestFormModalProps) {
  const {
    userProfile,
    effectiveActor,
    branches,
    staffDirectory,
    staffRequests,
    previewMode,
    previewMutateData,
  } = useFirebase();
  const actor = effectiveActor || userProfile;

  const isEditing = Boolean(editingRequest);
  const [requestType, setRequestType] = useState<StaffRequestType>('new_hire');
  const [priority, setPriority] = useState<StaffRequestPriority>('normal');
  const [effectiveDate, setEffectiveDate] = useState(getTodayIsoDate());
  const [slaDueDate, setSlaDueDate] = useState(() => computeDefaultSlaDate(getTodayIsoDate(), 'normal'));
  const [slaManual, setSlaManual] = useState(false);

  const [staffSearchQuery, setStaffSearchQuery] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [salesCode, setSalesCode] = useState('');
  const [staffNameTh, setStaffNameTh] = useState('');
  const [staffNameEn, setStaffNameEn] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('PSSR');
  const [previousPosition, setPreviousPosition] = useState('');
  const [corporateEmail, setCorporateEmail] = useState('');

  const [fromBranchId, setFromBranchId] = useState('');
  const [targetBranchId, setTargetBranchId] = useState('');
  const [requestedAccounts, setRequestedAccounts] = useState<AccountChecklistKey[]>(
    DEFAULT_ACCOUNTS_BY_TYPE.new_hire
  );
  const [hrNote, setHrNote] = useState('');
  const [hrSignatureDataUrl, setHrSignatureDataUrl] = useState('');
  const [adminOverrideStatus, setAdminOverrideStatus] = useState<StaffRequestStatus>('pending_sa');

  const [keptAttachments, setKeptAttachments] = useState<StaffRequestAttachment[]>([]);
  const [removedAttachmentIds, setRemovedAttachmentIds] = useState<string[]>([]);
  const [newAttachments, setNewAttachments] = useState<PendingAttachmentDraft[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const activeBranches = useMemo(
    () =>
      branches
        .filter((b) => b.isActive || b.id === targetBranchId || b.id === fromBranchId)
        .sort((a, b) => (a.costCenter || a.code).localeCompare(b.costCenter || b.code)),
    [branches, targetBranchId, fromBranchId]
  );

  const applyStaffSeed = (staff: StaffMember, nextType: StaffRequestType) => {
    setSelectedStaffId(staff.id);
    setEmployeeCode(staff.employeeCode);
    setSalesCode(staff.salesCode || '');
    setStaffNameTh(staff.nameTh);
    setStaffNameEn(staff.nameEn || '');
    setPosition(staff.position || 'PSSR');
    setPreviousPosition(staff.position || '');
    setCorporateEmail(staff.email || '');
    setFromBranchId(staff.branchId || '');
    if (nextType === 'resign' || nextType === 'info_update') {
      setTargetBranchId(staff.branchId || '');
    } else if (nextType === 'transfer') {
      setTargetBranchId('');
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    if (editingRequest) {
      setRequestType(editingRequest.requestType);
      setPriority(editingRequest.priority);
      setEffectiveDate(editingRequest.effectiveDate);
      setSlaDueDate(editingRequest.slaDueDate);
      setSlaManual(true);
      setSelectedStaffId(editingRequest.staffId || '');
      setEmployeeCode(editingRequest.employeeCode);
      setSalesCode(editingRequest.salesCode || '');
      setStaffNameTh(editingRequest.staffNameTh);
      setStaffNameEn(editingRequest.staffNameEn || '');
      setPhone(editingRequest.phone || '');
      setPosition(editingRequest.position);
      setPreviousPosition(editingRequest.previousPosition || '');
      setCorporateEmail(editingRequest.corporateEmail || '');
      setFromBranchId(editingRequest.fromBranchId || '');
      setTargetBranchId(editingRequest.targetBranchId);
      setRequestedAccounts(
        editingRequest.requestedAccounts?.length > 0
          ? editingRequest.requestedAccounts
          : DEFAULT_ACCOUNTS_BY_TYPE[editingRequest.requestType]
      );
      setHrNote(editingRequest.hrNote || '');
      setHrSignatureDataUrl(editingRequest.hrSignatureDataUrl || actor?.signatureDataUrl || '');
      setAdminOverrideStatus(
        editingRequest.status === 'rework_hr' ? 'pending_sa' : editingRequest.status
      );
      setKeptAttachments(existingAttachments);
      setRemovedAttachmentIds([]);
      setNewAttachments([]);
      setStaffSearchQuery('');
      return;
    }

    const initialType: StaffRequestType = prefillType || 'new_hire';
    const today = getTodayIsoDate();
    setRequestType(initialType);
    setPriority('normal');
    setEffectiveDate(today);
    setSlaDueDate(computeDefaultSlaDate(today, 'normal'));
    setSlaManual(false);
    setRequestedAccounts(DEFAULT_ACCOUNTS_BY_TYPE[initialType]);
    setHrNote('');
    setPhone('');
    setHrSignatureDataUrl(actor?.signatureDataUrl || '');
    setKeptAttachments([]);
    setRemovedAttachmentIds([]);
    setNewAttachments([]);
    setStaffSearchQuery('');

    if (prefillStaff) {
      applyStaffSeed(prefillStaff, initialType);
    } else {
      setSelectedStaffId('');
      setEmployeeCode('');
      setSalesCode((prefillSalesCode || '').trim().toUpperCase());
      setStaffNameTh('');
      setStaffNameEn('');
      setPosition('PSSR');
      setPreviousPosition('');
      setCorporateEmail('');
      setFromBranchId('');
      setTargetBranchId(activeBranches[0]?.id || '');
    }
  }, [isOpen, editingRequest, prefillType, prefillStaff, prefillSalesCode]);

  useEffect(() => {
    if (!slaManual && !isEditing) {
      setSlaDueDate(computeDefaultSlaDate(effectiveDate, priority));
    }
  }, [effectiveDate, priority, slaManual, isEditing]);

  const handleChangeType = (nextType: StaffRequestType) => {
    if (isEditing) return;
    setRequestType(nextType);
    setRequestedAccounts(DEFAULT_ACCOUNTS_BY_TYPE[nextType]);
    if (nextType === 'new_hire') {
      setSelectedStaffId('');
      setFromBranchId('');
      setPreviousPosition('');
      if (!targetBranchId && activeBranches[0]) {
        setTargetBranchId(activeBranches[0].id);
      }
    } else if (selectedStaffId) {
      const staff = staffDirectory.find((s) => s.id === selectedStaffId);
      if (staff) applyStaffSeed(staff, nextType);
    }
  };

  const staffSuggestions = useMemo(() => {
    if (requestType === 'new_hire') return [];
    const q = staffSearchQuery.trim().toLowerCase();
    const pool = staffDirectory.filter((s) => (requestType === 'info_update' ? true : s.isActive));
    if (!q) return pool.slice(0, 8);
    return pool
      .filter((s) =>
        [s.employeeCode, s.salesCode, s.nameTh, s.nameEn, s.branchName, s.costCenter, s.position]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 10);
  }, [requestType, staffDirectory, staffSearchQuery]);

  const salesCodeRegistry = useMemo(
    () => buildUsedSalesCodeRegistry(staffDirectory, staffRequests),
    [staffDirectory, staffRequests]
  );

  const salesCodePoolStats = useMemo(
    () => getSalesCodePoolStats(salesCodeRegistry),
    [salesCodeRegistry]
  );

  const salesCodeCheck = useMemo(() => {
    if (!salesCode.trim()) return null;
    return checkDuplicateSalesCode(salesCode, salesCodeRegistry, {
      excludeStaffId: selectedStaffId || editingRequest?.staffId || undefined,
      excludeRequestId: editingRequest?.id || undefined,
      excludeEmployeeCode: requestType === 'new_hire' ? undefined : employeeCode || undefined,
    });
  }, [
    salesCode,
    salesCodeRegistry,
    selectedStaffId,
    editingRequest?.staffId,
    editingRequest?.id,
    requestType,
    employeeCode,
  ]);

  const toggleChecklistItem = (key: AccountChecklistKey) => {
    setRequestedAccounts((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSelectFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const totalCurrent = keptAttachments.length + newAttachments.length;
    if (totalCurrent + files.length > STAFF_REQ_LIMITS.MAX_ATTACHMENTS) {
      onError(`แนบเอกสารได้สูงสุด ${STAFF_REQ_LIMITS.MAX_ATTACHMENTS} ไฟล์ต่อคำขอ`);
      return;
    }

    setCompressing(true);
    try {
      const processed: PendingAttachmentDraft[] = [];
      for (const f of files) {
        const compressed = await compressAttachmentFile(f);
        processed.push(compressed);
      }
      setNewAttachments((prev) => [...prev, ...processed]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถบีบอัดไฟล์แนบได้');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;

    const fromBranch = branches.find((b) => b.id === fromBranchId);
    const targetBranch = branches.find((b) => b.id === targetBranchId);
    if (!targetBranch) {
      onError('กรุณาเลือกสาขาเป้าหมาย / สาขาประจำ');
      return;
    }
    if (requestType === 'transfer' && fromBranchId && targetBranchId === fromBranchId && position === previousPosition) {
      onError('สำหรับคำขอโอนย้ายสาขา กรุณาเลือกสาขาปลายทางใหม่หรือระบุตำแหน่งที่เปลี่ยนแปลง');
      return;
    }
    if (requestedAccounts.length === 0) {
      onError('กรุณาเลือกอย่างน้อย 1 รายการที่ต้องการให้ Parts MKT SA ดำเนินการ');
      return;
    }
    if (salesCodeCheck?.isDuplicate && salesCodeCheck.primaryConflict) {
      const c = salesCodeCheck.primaryConflict;
      onError(
        `รหัสพนักงานขาย ${salesCodeCheck.normalizedCode} ถูกใช้งานไปแล้วโดย ${c.nameTh}${
          c.employeeCode ? ` (${c.employeeCode})` : ''
        }`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        priority,
        effectiveDate,
        slaDueDate,
        staffId: selectedStaffId,
        employeeCode,
        salesCode,
        staffNameTh,
        staffNameEn,
        phone,
        position,
        previousPosition,
        corporateEmail,
        fromBranchId: fromBranch?.id || fromBranchId || '',
        fromBranchName: fromBranch ? formatCleanBranchName(fromBranch.name) : editingRequest?.fromBranchName || '',
        fromCostCenter: fromBranch?.costCenter || fromBranch?.code || editingRequest?.fromCostCenter || '',
        fromRegion: fromBranch?.region || editingRequest?.fromRegion || '',
        targetBranchId: targetBranch.id,
        targetBranchName: formatCleanBranchName(targetBranch.name),
        targetCostCenter: targetBranch.costCenter || targetBranch.code,
        targetRegion: targetBranch.region || '',
        requestedAccounts,
        hrNote,
        hrSignatureDataUrl,
      };

      if (previewMode) {
        const now = Timestamp.now();
        const nowMs = now.toMillis();
        if (!staffNameTh.trim()) {
          throw new Error('กรุณาระบุชื่อ-นามสกุลพนักงาน (ภาษาไทย)');
        }
        if (!position.trim()) {
          throw new Error('กรุณาระบุตำแหน่งพนักงาน');
        }
        if (!effectiveDate) {
          throw new Error('กรุณาระบุวันที่มีผล');
        }
        if (editingRequest) {
          const canPickStatus =
            actor.role === 'admin' || actor.role === 'hr' || actor.role === 'parts_sa';
          const nextStatus: StaffRequestStatus = canPickStatus
            ? adminOverrideStatus
            : editingRequest.status === 'rework_hr'
            ? 'pending_sa'
            : editingRequest.status;
          previewMutateData({
            requestsUpdater: (prev) =>
              prev.map((r) =>
                r.id === editingRequest.id
                  ? {
                      ...r,
                      ...payload,
                      salesCode: payload.salesCode.trim().toUpperCase(),
                      status: nextStatus,
                      reworkReason:
                        editingRequest.status === 'rework_hr' ? '' : r.reworkReason,
                      updatedAt: now,
                    }
                  : r
              ),
            auditEntry: {
              requestId: editingRequest.id,
              log: {
                id: `preview-log-${nowMs}`,
                requestId: editingRequest.id,
                action: editingRequest.status === 'rework_hr' ? 'resubmitted' : 'admin_updated',
                actorUid: actor.uid,
                actorName: actor.displayName,
                actorRole: actor.role,
                note: 'แก้ไขข้อมูลคำขอในโหมดตัวอย่าง (Preview)',
                createdAt: now,
              },
            },
          });
          onSuccess(
            editingRequest.status === 'rework_hr'
              ? `ส่งคำขอ ${editingRequest.requestNo} กลับให้ Parts MKT SA แล้ว (Preview)`
              : `อัปเดตข้อมูลคำขอ ${editingRequest.requestNo} เรียบร้อยแล้ว (Preview)`
          );
        } else {
          const newId = `preview-req-${nowMs}`;
          const seq = String(staffRequests.length + 1).padStart(3, '0');
          const reqNo = `MC-PRV-${seq}`;
          const newReq: StaffRequest = {
            id: newId,
            requestNo: reqNo,
            requestType,
            ...payload,
            salesCode: payload.salesCode.trim().toUpperCase(),
            completedAccounts: [],
            accountRefNote: '',
            status: 'pending_sa',
            saNote: '',
            reworkReason: '',
            attachmentCount: keptAttachments.length + newAttachments.length,
            submittedByUid: actor.uid,
            submittedByName: actor.displayName,
            submittedByEmail: actor.email,
            saAssignedUid: '',
            saAssignedName: '',
            saActionByName: '',
            saSignatureDataUrl: '',
            acceptedAtMs: 0,
            completedAtMs: 0,
            staffSynced: false,
            createdAt: now,
            updatedAt: now,
          };
          previewMutateData({
            requestsUpdater: (prev) => [newReq, ...prev],
            auditEntry: {
              requestId: newId,
              log: {
                id: `preview-log-${nowMs}`,
                requestId: newId,
                action: 'submitted',
                actorUid: actor.uid,
                actorName: actor.displayName,
                actorRole: actor.role,
                note: `HR สร้างคำขอใหม่ ${reqNo} ในโหมดตัวอย่าง (Preview)`,
                createdAt: now,
              },
            },
          });
          onSuccess(`ส่งคำขอ ${reqNo} ไปยังคิวงาน Parts MKT SA แล้ว (Preview)`);
        }
        onClose();
        return;
      }

      if (editingRequest) {
        await resubmitOrEditStaffRequest({
          request: editingRequest,
          actor,
          updates: payload,
          newAttachments,
          removedAttachmentIds,
          adminOverrideStatus:
            actor.role === 'admin' || actor.role === 'hr' || actor.role === 'parts_sa'
              ? adminOverrideStatus
              : undefined,
          staffDirectory,
          existingRequests: staffRequests,
        });
        onSuccess(
          editingRequest.status === 'rework_hr'
            ? `ส่งคำขอ ${editingRequest.requestNo} กลับให้ Parts MKT SA แล้ว`
            : `อัปเดตข้อมูลคำขอ ${editingRequest.requestNo} เรียบร้อยแล้ว`
        );
      } else {
        const res = await submitStaffRequest({
          requestType,
          ...payload,
          attachments: newAttachments,
          actor,
          staffDirectory,
          existingRequests: staffRequests,
        });
        onSuccess(`ส่งคำขอ ${res.requestNo} ไปยังคิวงาน Parts MKT SA แล้ว`);
      }
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกคำขอได้');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="แบบฟอร์มแจ้งเรื่องพนักงานขาย (HR)"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl bg-white dark:bg-neutral-900 rounded-t-2xl sm:rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#FFCC00] text-black flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-black dark:text-white truncate">
                {editingRequest
                  ? `แก้ไขคำขอ ${editingRequest.requestNo}`
                  : 'แจ้งเรื่องพนักงานขายเข้าระบบกลาง (HR → Parts MKT SA)'}
              </h2>
              <p className="text-xs text-[#696969] dark:text-neutral-400 truncate">
                พนักงานใหม่ (ขอรหัสขาย/Account) · โอนย้ายสาขา · ลาออก · ปรับปรุงข้อมูล
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Step 1: Request Type Selector */}
          <div>
            <label className="block text-xs font-semibold text-black dark:text-white mb-2">
              1. เลือกประเภทเรื่องที่ต้องการแจ้ง *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(REQUEST_TYPE_META) as StaffRequestType[]).map((typeKey) => {
                const meta = REQUEST_TYPE_META[typeKey];
                const active = requestType === typeKey;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    disabled={isEditing}
                    onClick={() => handleChangeType(typeKey)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                      active
                        ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00]/20 dark:bg-[#FFCC00]/15'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-neutral-400 dark:hover:border-neutral-600'
                    }`}
                  >
                    <p className="text-xs font-bold text-black dark:text-white">{meta.shortLabel}</p>
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-0.5 line-clamp-2">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Existing Staff Picker for transfer / resign / info_update */}
          {requestType !== 'new_hire' && !isEditing && (
            <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-black dark:text-white">
                  ค้นหาพนักงานขายจากทำเนียบกลาง (ดึงข้อมูลอัตโนมัติ)
                </label>
                {selectedStaffId && (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    เลือกพนักงานแล้ว ✓
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={staffSearchQuery}
                  onChange={(e) => setStaffSearchQuery(e.target.value)}
                  placeholder="พิมพ์รหัสพนักงาน, รหัสขาย, ชื่อ หรือสาขา..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              {staffSuggestions.length > 0 && (
                <div className="max-h-40 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
                  {staffSuggestions.map((s) => {
                    const selected = selectedStaffId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => applyStaffSeed(s, requestType)}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#FFCC00]/20 dark:bg-[#FFCC00]/15'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-black dark:text-white truncate">
                            {s.nameTh} ({s.employeeCode})
                            {s.salesCode ? ` · Sales ${s.salesCode}` : ''}
                          </p>
                          <p className="text-[11px] text-[#696969] dark:text-neutral-400 truncate">
                            {s.position} · {s.costCenter} - {formatCleanBranchName(s.branchName)}
                          </p>
                        </div>
                        {selected && <Check className="w-4 h-4 text-black dark:text-[#FFCC00] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Step 2: Employee Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                รหัสพนักงาน (Emp Code) *
              </label>
              <input
                type="text"
                required
                maxLength={STAFF_REQ_LIMITS.EMPLOYEE_CODE_MAX}
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                placeholder="เช่น 92105"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div className="sm:col-span-4">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-black dark:text-neutral-200">
                  รหัสพนักงานขาย (Sales Code)
                </label>
                {requestType === 'new_hire' && salesCodePoolStats.nextSequentialCode && (
                  <button
                    type="button"
                    onClick={() => setSalesCode(salesCodePoolStats.nextSequentialCode)}
                    className="text-[11px] font-semibold text-black dark:text-[#FFCC00] hover:underline cursor-pointer tabular-nums"
                  >
                    รันรหัส {salesCodePoolStats.nextSequentialCode}
                  </button>
                )}
              </div>
              <input
                type="text"
                maxLength={STAFF_REQ_LIMITS.SALES_CODE_MAX}
                value={salesCode}
                onChange={(e) => setSalesCode(e.target.value.toUpperCase())}
                placeholder={
                  requestType === 'new_hire'
                    ? `ว่าง หรือกดรัน ${salesCodePoolStats.nextSequentialCode}`
                    : 'เช่น 507'
                }
                className={`w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border rounded-lg text-black dark:text-white focus:outline-none ${
                  salesCodeCheck?.isDuplicate
                    ? 'border-red-500 focus:border-red-600'
                    : 'border-neutral-300 dark:border-neutral-700 focus:border-black dark:focus:border-[#FFCC00]'
                }`}
              />
              {salesCodeCheck ? (
                salesCodeCheck.isDuplicate && salesCodeCheck.primaryConflict ? (
                  <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                    ซ้ำกับ {salesCodeCheck.primaryConflict.nameTh} (
                    {salesCodeCheck.primaryConflict.employeeCode || 'Checking SLMN'})
                  </p>
                ) : salesCodeCheck.isValidFormat ? (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                    รหัส {salesCodeCheck.normalizedCode} ว่าง ไม่ซ้ำใน Checking SLMN
                  </p>
                ) : requestType === 'new_hire' ? (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                    แนะนำใช้ตัวเลข 3 หลัก (100–999)
                  </p>
                ) : null
              ) : requestType === 'new_hire' && salesCodePoolStats.nextSequentialCode ? (
                <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-1 tabular-nums">
                  รหัสถัดไป {salesCodePoolStats.nextSequentialCode} · ว่าง{' '}
                  {salesCodePoolStats.availableCount}/900 รหัส
                </p>
              ) : null}
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ตำแหน่งงาน *
              </label>
              <input
                type="text"
                required
                list="staff-position-options"
                maxLength={STAFF_REQ_LIMITS.POSITION_MAX}
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="เช่น PSSR, PSS, BM"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
              <datalist id="staff-position-options">
                {COMMON_POSITIONS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ชื่อ-นามสกุล (ภาษาไทย) *
              </label>
              <input
                type="text"
                required
                maxLength={STAFF_REQ_LIMITS.NAME_MAX}
                value={staffNameTh}
                onChange={(e) => setStaffNameTh(e.target.value)}
                placeholder="เช่น สมชาย ใจดี"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ชื่อ-นามสกุล (English สำหรับตั้งอีเมล)
              </label>
              <input
                type="text"
                maxLength={STAFF_REQ_LIMITS.NAME_MAX}
                value={staffNameEn}
                onChange={(e) => setStaffNameEn(e.target.value)}
                placeholder="เช่น Somchai Jaidee"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                อีเมลบริษัท (@metrocat.com)
              </label>
              <input
                type="email"
                maxLength={STAFF_REQ_LIMITS.EMAIL_MAX}
                value={corporateEmail}
                onChange={(e) => setCorporateEmail(e.target.value)}
                placeholder={requestType === 'new_hire' ? 'SA จะระบุหลังเปิดบัญชี' : 'name@metrocat.com'}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                เบอร์โทรศัพท์ติดต่อ
              </label>
              <input
                type="text"
                maxLength={STAFF_REQ_LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="เช่น 08x-xxx-xxxx"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>
          </div>

          {/* Step 3: Branch Assignment & Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {requestType === 'transfer' && (
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  สาขาต้นทาง (เดิม)
                </label>
                <select
                  value={fromBranchId}
                  onChange={(e) => setFromBranchId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                >
                  <option value="">-- เลือกสาขาต้นทาง --</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {(b.costCenter || b.code)} - {formatCleanBranchName(b.name)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={requestType === 'transfer' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                {requestType === 'transfer'
                  ? 'สาขาปลายทาง (ใหม่) *'
                  : requestType === 'resign'
                  ? 'สาขาที่สังกัด *'
                  : 'สาขาประจำ / Cost Center *'}
              </label>
              <select
                required
                value={targetBranchId}
                onChange={(e) => setTargetBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              >
                <option value="">-- เลือกสาขา --</option>
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {(b.costCenter || b.code)} - {formatCleanBranchName(b.name)} ({b.region || '-'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                วันที่มีผล (Effective Date) *
              </label>
              <input
                type="date"
                required
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  ความเร่งด่วน
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as StaffRequestPriority)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                >
                  <option value="normal">ปกติ</option>
                  <option value="urgent">เร่งด่วน (Urgent)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  กำหนด SLA *
                </label>
                <input
                  type="date"
                  required
                  value={slaDueDate}
                  onChange={(e) => {
                    setSlaManual(true);
                    setSlaDueDate(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
            </div>
          </div>

          {/* Step 4: Account & Sales Code Checklist */}
          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-black dark:text-white">
                2. รายการรหัสขายและ Account ที่ต้องการให้ Parts MKT SA ดำเนินการ *
              </label>
              <span className="text-[11px] font-mono text-[#696969] dark:text-neutral-400">
                เลือกแล้ว {requestedAccounts.length} รายการ
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ALL_ACCOUNT_CHECKLIST_KEYS.map((key) => {
                const meta = ACCOUNT_CHECKLIST_META[key];
                const checked = requestedAccounts.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleChecklistItem(key)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      checked
                        ? 'border-black dark:border-[#FFCC00] bg-white dark:bg-neutral-900'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white/60 dark:bg-neutral-900/50 opacity-75'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-[#FFCC00] border-black text-black'
                          : 'border-neutral-400 dark:border-neutral-600'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-black dark:text-white">{meta.label}</p>
                      <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                        {meta.actionHintByType[requestType]}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes & Attachments */}
          <div>
            <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
              หมายเหตุ / รายละเอียดเพิ่มเติมจาก HR
            </label>
            <textarea
              rows={3}
              maxLength={STAFF_REQ_LIMITS.NOTE_MAX}
              value={hrNote}
              onChange={(e) => setHrNote(e.target.value)}
              placeholder="ระบุรายละเอียดเพิ่มเติม เช่น แทนพนักงานท่านใด เขตพื้นที่ลูกค้าที่ดูแล หรือคำสั่งอนุมัติ..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
            />
          </div>

          {/* Attachments */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-black dark:text-neutral-200">
                เอกสารแนบประกอบ (ใบขออัตรากำลัง / คำสั่งโอนย้าย / ใบลาออก · ไม่เกิน 5 ไฟล์)
              </label>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  multiple
                  onChange={handleSelectFiles}
                  className="sr-only"
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleSelectFiles}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={compressing}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>ถ่ายรูป</span>
                </button>
                <button
                  type="button"
                  disabled={compressing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-black dark:text-white hover:border-black dark:hover:border-[#FFCC00] cursor-pointer"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{compressing ? 'กำลังบีบอัด...' : 'แนบไฟล์'}</span>
                </button>
              </div>
            </div>

            {(keptAttachments.length > 0 || newAttachments.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {keptAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#696969] shrink-0" />
                      <span className="truncate text-black dark:text-white">{att.fileName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setKeptAttachments((prev) => prev.filter((a) => a.id !== att.id));
                        setRemovedAttachmentIds((prev) => [...prev, att.id]);
                      }}
                      className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {newAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate text-black dark:text-white">
                        {att.fileName} ({formatBytes(att.fileSizeBytes)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewAttachments((prev) => prev.filter((a) => a.id !== att.id))
                      }
                      className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(actor?.role === 'admin' || actor?.role === 'hr' || actor?.role === 'parts_sa') && editingRequest && (
            <div className="p-3 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800/50">
              <label className="block text-xs font-semibold text-black dark:text-white mb-1">
                ปรับสถานะคำขอ
              </label>
              <select
                value={adminOverrideStatus}
                onChange={(e) => setAdminOverrideStatus(e.target.value as StaffRequestStatus)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white"
              >
                <option value="pending_sa">รอ Parts MKT SA รับเรื่อง</option>
                <option value="in_progress">กำลังดำเนินการ</option>
                <option value="rework_hr">ตีกลับ HR</option>
                <option value="completed">เสร็จสิ้น</option>
                <option value="cancelled">ยกเลิก</option>
              </select>
            </div>
          )}

          <SignaturePad
            compact
            value={hrSignatureDataUrl}
            onChange={setHrSignatureDataUrl}
            label="ลายเซ็นผู้แจ้งเรื่อง (HR · ไม่บังคับ)"
            helperText="ลงนามกำกับเอกสารคำขอสำหรับเก็บหลักฐาน Audit Trail"
          />

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium border border-neutral-300 dark:border-neutral-700 rounded-lg text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {editingRequest
                  ? editingRequest.status === 'rework_hr'
                    ? 'บันทึกและส่งกลับให้ SA'
                    : 'บันทึกการแก้ไขคำขอ'
                  : 'ส่งคำขอเข้าระบบกลาง'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
