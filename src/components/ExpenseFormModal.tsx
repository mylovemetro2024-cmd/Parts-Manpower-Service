import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ChevronDown, FileText, Loader2, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { CSV_STAFF_SEEDS, METRO_REGIONS } from '../data/metroCatMasterData';
import {
  resubmitOrEditExpense,
  submitNewExpense,
} from '../services/expenseService';
import {
  Branch,
  ExpenseAttachment,
  ExpenseClaim,
  ExpenseStatus,
  FIELD_ACTIVITY_LABELS,
  FieldActivityType,
  getRequiredApprovalTier,
  isFuelCategory,
  MAIN_CATEGORY_LABELS,
  MainCategory,
  PendingAttachmentDraft,
  STATUS_META,
  SUBCATEGORIES_BY_MAIN,
  VALIDATION_LIMITS,
  VehicleType,
} from '../types/expense';
import { formatBytes, formatRegionLabel, getTodayIsoDate } from '../utils/format';
import { compressAttachmentFile } from '../utils/imageCompress';

const EXPENSE_DRAFT_PREFIX = 'metro_cat_expense_draft_';

interface NewExpenseDraft {
  expenseDate: string;
  selectedRegion: string;
  branchId: string;
  requesterName: string;
  requesterEmpCodeInput: string;
  requesterPositionInput: string;
  mainCategory: MainCategory;
  subCategory: string;
  fieldActivityType: FieldActivityType;
  customerCode: string;
  vehicleType: VehicleType;
  licensePlate: string;
  roundTripKm: string;
  amount: string;
  description: string;
  newAttachments?: PendingAttachmentDraft[];
}

function loadExpenseDraft(uid?: string): NewExpenseDraft | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(`${EXPENSE_DRAFT_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NewExpenseDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as NewExpenseDraft;
  } catch {
    return null;
  }
}

function saveExpenseDraft(uid: string | undefined, draft: NewExpenseDraft) {
  if (!uid) return;
  try {
    localStorage.setItem(`${EXPENSE_DRAFT_PREFIX}${uid}`, JSON.stringify(draft));
  } catch {
    // Fallback without binary attachment payloads if localStorage quota is tight
    try {
      const { newAttachments: _omit, ...textOnly } = draft;
      localStorage.setItem(`${EXPENSE_DRAFT_PREFIX}${uid}`, JSON.stringify(textOnly));
    } catch {
      // ignore storage restriction
    }
  }
}

function clearExpenseDraft(uid?: string) {
  if (!uid) return;
  try {
    localStorage.removeItem(`${EXPENSE_DRAFT_PREFIX}${uid}`);
  } catch {
    // ignore storage restriction
  }
}

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingExpense?: ExpenseClaim | null;
  existingAttachments?: ExpenseAttachment[];
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function ExpenseFormModal({
  isOpen,
  onClose,
  editingExpense,
  existingAttachments = [],
  onSuccess,
  onError,
}: ExpenseFormModalProps) {
  const { branches, staffDirectory, allUsers, customers, effectiveActor, userProfile } = useFirebase();
  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);
  const activeCustomers = customers.filter((c) => c.isActive);

  // Merge Firestore staffDirectory, registered users, and CSV master for requester lookup
  const staffOptions = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeCode: string;
        salesCode: string;
        nameTh: string;
        position: string;
        branchId: string;
        costCenter: string;
      }
    >();
    CSV_STAFF_SEEDS.filter((s) => s.isActive).forEach((s) => {
      map.set(`${s.employeeCode}-${s.costCenter}`, {
        employeeCode: s.employeeCode,
        salesCode: s.salesCode,
        nameTh: s.nameTh,
        position: s.position,
        branchId: s.branchId,
        costCenter: s.costCenter,
      });
    });
    staffDirectory
      .filter((s) => s.isActive)
      .forEach((s) => {
        map.set(`${s.employeeCode}-${s.costCenter}`, {
          employeeCode: s.employeeCode,
          salesCode: s.salesCode,
          nameTh: s.nameTh,
          position: s.position,
          branchId: s.branchId,
          costCenter: s.costCenter,
        });
      });
    allUsers.forEach((u) => {
      const code = (u.employeeCode || '').trim();
      if (!code && !u.displayName) return;
      const key = `${code || u.uid}-${u.costCenter || u.branchId}`;
      if (!map.has(key)) {
        map.set(key, {
          employeeCode: code,
          salesCode: u.salesCode || '',
          nameTh: u.displayName,
          position: u.position || '',
          branchId: u.branchId,
          costCenter: u.costCenter || '',
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      (a.employeeCode || 'ZZZZZ').localeCompare(b.employeeCode || 'ZZZZZ') ||
      a.nameTh.localeCompare(b.nameTh, 'th')
    );
  }, [staffDirectory, allUsers]);

  const regionOptions = useMemo(() => {
    const present = new Set<string>();
    activeBranches.forEach((b) => {
      if (b.region) present.add(b.region);
    });
    return [
      ...METRO_REGIONS.filter((r) => present.has(r) || METRO_REGIONS.includes(r)),
      ...Array.from(present).filter((r) => !METRO_REGIONS.includes(r)),
    ];
  }, [activeBranches]);

  const [expenseDate, setExpenseDate] = useState(getTodayIsoDate());
  const [selectedRegion, setSelectedRegion] = useState('ALL');
  const [branchId, setBranchId] = useState('');
  const [branchSearchQuery, setBranchSearchQuery] = useState('');
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const branchPickerRef = useRef<HTMLDivElement>(null);

  const [requesterName, setRequesterName] = useState('');
  const [requesterEmpCodeInput, setRequesterEmpCodeInput] = useState('');
  const [requesterPositionInput, setRequesterPositionInput] = useState('');
  const [requesterDropdownOpen, setRequesterDropdownOpen] = useState(false);
  const [requesterSearchQuery, setRequesterSearchQuery] = useState('');
  const requesterPickerRef = useRef<HTMLDivElement>(null);

  const [mainCategory, setMainCategory] = useState<MainCategory>('field_ops');
  const [subCategory, setSubCategory] = useState(SUBCATEGORIES_BY_MAIN.field_ops[0]);
  const [fieldActivityType, setFieldActivityType] = useState<FieldActivityType>('customer_visit');
  const [customerCode, setCustomerCode] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('company');
  const [licensePlate, setLicensePlate] = useState('');
  const [roundTripKm, setRoundTripKm] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const isAdminActive = userProfile?.role === 'admin' && effectiveActor?.role === 'admin';
  const [adminNextStatus, setAdminNextStatus] = useState<ExpenseStatus>('pending_supervisor');
  const [adminStatusNote, setAdminStatusNote] = useState('');

  const [keptExistingIds, setKeptExistingIds] = useState<string[]>([]);
  const [newAttachments, setNewAttachments] = useState<PendingAttachmentDraft[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const groupedBranches = useMemo(() => {
    const q = branchSearchQuery.trim().toLowerCase();
    const filtered = activeBranches.filter((b) => {
      if (selectedRegion !== 'ALL' && (b.region || 'อื่นๆ') !== selectedRegion) {
        return false;
      }
      if (q) {
        const hay = `${b.code} ${b.costCenter || ''} ${b.storeCode || ''} ${b.name} ${b.region || ''} ${formatRegionLabel(b.region)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const groups = new Map<string, Branch[]>();
    filtered.forEach((b) => {
      const reg = b.region || 'อื่นๆ';
      const arr = groups.get(reg) || [];
      arr.push(b);
      groups.set(reg, arr);
    });
    const orderedKeys = [
      ...METRO_REGIONS.filter((r) => groups.has(r)),
      ...Array.from(groups.keys()).filter((r) => !METRO_REGIONS.includes(r)),
    ];
    return orderedKeys.map((region) => ({
      region,
      items: groups.get(region) || [],
    }));
  }, [activeBranches, selectedRegion, branchSearchQuery]);

  const filteredStaffOptions = useMemo(() => {
    const q = requesterSearchQuery.trim().toLowerCase();
    if (!q) return staffOptions;
    return staffOptions.filter((s) => {
      const hay = `${s.employeeCode} ${s.nameTh} ${s.position} ${s.costCenter} ${s.salesCode}`.toLowerCase();
      return hay.includes(q);
    });
  }, [staffOptions, requesterSearchQuery]);

  useEffect(() => {
    if (!branchDropdownOpen && !requesterDropdownOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (branchPickerRef.current && !branchPickerRef.current.contains(e.target as Node)) {
        setBranchDropdownOpen(false);
      }
      if (requesterPickerRef.current && !requesterPickerRef.current.contains(e.target as Node)) {
        setRequesterDropdownOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [branchDropdownOpen, requesterDropdownOpen]);

  const initializedForOpenRef = useRef(false);

  const applyCleanDefaults = () => {
    setExpenseDate(getTodayIsoDate());
    const assignedNonAll = effectiveActor?.assignedBranchIds?.find((id) => id && id !== 'ALL');
    const defaultBranch =
      (effectiveActor?.branchId && effectiveActor.branchId !== 'ALL'
        ? effectiveActor.branchId
        : assignedNonAll) ||
      activeBranches[0]?.id ||
      '';
    const defaultBranchObj = branches.find((b) => b.id === defaultBranch);
    setBranchId(defaultBranch);
    setSelectedRegion(defaultBranchObj?.region || effectiveActor?.region || 'ALL');
    setRequesterName(effectiveActor?.displayName || '');
    setRequesterEmpCodeInput(effectiveActor?.employeeCode || '');
    setRequesterPositionInput(effectiveActor?.position || '');
    setMainCategory('field_ops');
    setSubCategory(SUBCATEGORIES_BY_MAIN.field_ops[0]);
    setFieldActivityType('customer_visit');
    setCustomerCode('');
    setVehicleType('company');
    setLicensePlate('');
    setRoundTripKm('');
    setAmount('');
    setDescription('');
    setKeptExistingIds([]);
    setNewAttachments([]);
  };

  useEffect(() => {
    if (!isOpen) {
      initializedForOpenRef.current = false;
      return;
    }
    if (initializedForOpenRef.current && !editingExpense) {
      return;
    }
    initializedForOpenRef.current = true;
    setFormError(null);
    setBranchSearchQuery('');
    setBranchDropdownOpen(false);
    setRequesterSearchQuery('');
    setRequesterDropdownOpen(false);
    if (editingExpense) {
      setExpenseDate(editingExpense.expenseDate);
      setBranchId(editingExpense.branchId);
      const editBranch = branches.find((b) => b.id === editingExpense.branchId);
      setSelectedRegion(editingExpense.region || editBranch?.region || 'ALL');
      setRequesterName(editingExpense.requesterName || editingExpense.submittedByName);
      setRequesterEmpCodeInput(editingExpense.requesterEmployeeCode || '');
      setRequesterPositionInput(editingExpense.requesterPosition || '');
      setMainCategory(editingExpense.mainCategory);
      setSubCategory(editingExpense.subCategory);
      setFieldActivityType(
        editingExpense.mainCategory === 'field_ops'
          ? editingExpense.fieldActivityType || 'customer_visit'
          : ''
      );
      setCustomerCode(editingExpense.customerCode || '');
      setVehicleType(editingExpense.vehicleType || 'company');
      setLicensePlate(editingExpense.licensePlate || '');
      setRoundTripKm(
        editingExpense.roundTripKm && editingExpense.roundTripKm > 0
          ? String(editingExpense.roundTripKm)
          : ''
      );
      setAmount(String(editingExpense.amount));
      setDescription(editingExpense.description);
      setAdminNextStatus(
        editingExpense.status === 'rejected' ? 'pending_supervisor' : editingExpense.status
      );
      setAdminStatusNote(editingExpense.rejectionReason || '');
      setKeptExistingIds(existingAttachments.map((a) => a.id));
      setNewAttachments([]);
    } else {
      const savedDraft = loadExpenseDraft(userProfile?.uid);
      if (savedDraft) {
        const fallbackBranch =
          (effectiveActor?.branchId && effectiveActor.branchId !== 'ALL'
            ? effectiveActor.branchId
            : effectiveActor?.assignedBranchIds?.find((id) => id && id !== 'ALL')) ||
          activeBranches[0]?.id ||
          '';
        setExpenseDate(savedDraft.expenseDate || getTodayIsoDate());
        setSelectedRegion(savedDraft.selectedRegion || 'ALL');
        setBranchId(savedDraft.branchId || fallbackBranch);
        setRequesterName(savedDraft.requesterName ?? (effectiveActor?.displayName || ''));
        setRequesterEmpCodeInput(
          savedDraft.requesterEmpCodeInput ?? (effectiveActor?.employeeCode || '')
        );
        setRequesterPositionInput(
          savedDraft.requesterPositionInput ?? (effectiveActor?.position || '')
        );
        setMainCategory(savedDraft.mainCategory || 'field_ops');
        setSubCategory(savedDraft.subCategory || SUBCATEGORIES_BY_MAIN.field_ops[0]);
        setFieldActivityType(savedDraft.fieldActivityType ?? 'customer_visit');
        setCustomerCode(savedDraft.customerCode || '');
        setVehicleType(savedDraft.vehicleType ?? 'company');
        setLicensePlate(savedDraft.licensePlate || '');
        setRoundTripKm(savedDraft.roundTripKm || '');
        setAmount(savedDraft.amount || '');
        setDescription(savedDraft.description || '');
        setKeptExistingIds([]);
        setNewAttachments(
          Array.isArray(savedDraft.newAttachments) ? savedDraft.newAttachments : []
        );
      } else {
        applyCleanDefaults();
      }
    }
  }, [isOpen, editingExpense, existingAttachments]);

  // Persist unsaved new-expense draft automatically so closing modal or logging out preserves input
  useEffect(() => {
    if (!isOpen || editingExpense || !userProfile?.uid) return;
    if (!initializedForOpenRef.current) return;
    saveExpenseDraft(userProfile.uid, {
      expenseDate,
      selectedRegion,
      branchId,
      requesterName,
      requesterEmpCodeInput,
      requesterPositionInput,
      mainCategory,
      subCategory,
      fieldActivityType,
      customerCode,
      vehicleType,
      licensePlate,
      roundTripKm,
      amount,
      description,
      newAttachments,
    });
  }, [
    isOpen,
    editingExpense,
    userProfile?.uid,
    expenseDate,
    selectedRegion,
    branchId,
    requesterName,
    requesterEmpCodeInput,
    requesterPositionInput,
    mainCategory,
    subCategory,
    fieldActivityType,
    customerCode,
    vehicleType,
    licensePlate,
    roundTripKm,
    amount,
    description,
    newAttachments,
  ]);

  if (!isOpen || !effectiveActor) return null;

  const selectedBranchObj = branches.find((b) => b.id === branchId);
  const resolvedRegion =
    selectedBranchObj?.region || (selectedRegion !== 'ALL' ? selectedRegion : '');

  const isFieldOps = mainCategory === 'field_ops';
  const isFuelSelected = isFuelCategory(subCategory);
  const normalizedCustomerCode = customerCode.trim().toUpperCase();
  const matchedCustomer = activeCustomers.find(
    (c) => c.code.toUpperCase() === normalizedCustomerCode
  );
  const resolvedCustomerName =
    matchedCustomer?.name ||
    (editingExpense?.customerCode?.toUpperCase() === normalizedCustomerCode
      ? editingExpense.customerName || ''
      : '');

  const normalizedRequester = requesterName.trim();
  const matchedRequesterStaff =
    staffOptions.find(
      (s) =>
        (requesterEmpCodeInput.trim() &&
          s.employeeCode.toUpperCase() === requesterEmpCodeInput.trim().toUpperCase()) ||
        (s.nameTh === normalizedRequester && s.branchId === branchId)
    ) || staffOptions.find((s) => s.nameTh === normalizedRequester);

  const handleRegionChange = (nextRegion: string) => {
    setSelectedRegion(nextRegion);
    if (nextRegion === 'ALL') return;
    const currentBranch = activeBranches.find((b) => b.id === branchId);
    if (!currentBranch || (currentBranch.region || 'อื่นๆ') !== nextRegion) {
      const firstInRegion = activeBranches.find((b) => (b.region || 'อื่นๆ') === nextRegion);
      setBranchId(firstInRegion?.id || '');
    }
  };

  const handleBranchChange = (nextBranchId: string) => {
    setBranchId(nextBranchId);
    const branchObj = branches.find((b) => b.id === nextBranchId);
    if (branchObj?.region) {
      setSelectedRegion(branchObj.region);
    }
    setBranchDropdownOpen(false);
    setBranchSearchQuery('');
  };

  const handleSelectStaffOption = (staff: (typeof staffOptions)[number]) => {
    setRequesterName(staff.nameTh);
    setRequesterEmpCodeInput(staff.employeeCode || '');
    setRequesterPositionInput(staff.position || '');
    setRequesterDropdownOpen(false);
    setRequesterSearchQuery('');
    if (staff.branchId && activeBranches.some((b) => b.id === staff.branchId)) {
      setBranchId(staff.branchId);
      const bObj = activeBranches.find((b) => b.id === staff.branchId);
      if (bObj?.region) setSelectedRegion(bObj.region);
    }
  };

  const handleMainCategoryChange = (cat: MainCategory) => {
    setMainCategory(cat);
    setSubCategory(SUBCATEGORIES_BY_MAIN[cat][0]);
    if (cat === 'field_ops') {
      setFieldActivityType((prev) => prev || 'customer_visit');
    } else {
      setFieldActivityType('');
      setCustomerCode('');
    }
  };

  const totalCount = keptExistingIds.length + newAttachments.length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM - totalCount;
    if (files.length > remainingSlots) {
      setFormError(
        `แนบไฟล์ได้สูงสุด ${VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM} ไฟล์ต่อรายการ (เหลือพื้นที่อีก ${remainingSlots} ไฟล์)`
      );
      return;
    }

    setCompressing(true);
    setFormError(null);
    try {
      const processed: PendingAttachmentDraft[] = [];
      for (const file of files) {
        const compressed = await compressAttachmentFile(file);
        processed.push(compressed);
      }
      setNewAttachments((prev) => [...prev, ...processed]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลไฟล์แนบได้');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(amount);
    const parsedKm = Number(roundTripKm);
    const branchObj = branches.find((b) => b.id === branchId);

    if (!branchObj) {
      setFormError('กรุณาเลือกสาขาที่ต้องการเบิกจ่าย');
      return;
    }
    if (requesterName.trim().length < 1) {
      setFormError('กรุณาระบุชื่อผู้ขอเบิก');
      return;
    }
    if (isFieldOps) {
      if (fieldActivityType !== 'customer_visit' && fieldActivityType !== 'internal_meeting') {
        setFormError('กรุณาเลือกลักษณะการปฏิบัติงานนอกสถานที่ (เยี่ยมลูกค้า หรือ ประชุมกิจกรรมภายใน)');
        return;
      }
      if (fieldActivityType === 'customer_visit') {
        if (normalizedCustomerCode.length < 2) {
          setFormError('กรุณาระบุรหัสลูกค้า เช่น C12345');
          return;
        }
        if (!resolvedCustomerName) {
          setFormError(
            `ไม่พบรหัสลูกค้า "${normalizedCustomerCode}" ในฐานข้อมูลลูกค้า กรุณาตรวจสอบรหัส หรือแจ้งผู้ดูแลระบบเพิ่มในเมนูตั้งค่า`
          );
          return;
        }
      }
    }
    if (isFuelSelected) {
      if (vehicleType !== 'company' && vehicleType !== 'personal') {
        setFormError('กรุณาเลือกข้อมูลรถ (รถบริษัท หรือ รถส่วนตัว)');
        return;
      }
      if (licensePlate.trim().length < 2) {
        setFormError('กรุณากรอกทะเบียนรถสำหรับค่าใช้จ่ายค่าน้ำมัน');
        return;
      }
      if (!Number.isFinite(parsedKm) || parsedKm <= 0) {
        setFormError('กรุณาระบุระยะทางไป - กลับ (กม.) ให้มากกว่า 0');
        return;
      }
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินที่ถูกต้อง (มากกว่า 0 บาท)');
      return;
    }
    if (description.trim().length < 2) {
      setFormError('กรุณาระบุรายละเอียดค่าใช้จ่าย');
      return;
    }
    if (totalCount < 1) {
      setFormError('กรุณาแนบบิล ใบเสร็จ รูปถ่าย หรือสลิปอย่างน้อย 1 ไฟล์');
      return;
    }

    const effectiveActivity: FieldActivityType = isFieldOps ? fieldActivityType : '';
    const isVisit = isFieldOps && effectiveActivity === 'customer_visit';

    const resolvedCostCenter = branchObj.costCenter || branchObj.code;
    const branchRegion = branchObj.region || (selectedRegion !== 'ALL' ? selectedRegion : '');
    const reqEmpCode =
      requesterEmpCodeInput.trim().toUpperCase() ||
      matchedRequesterStaff?.employeeCode ||
      (requesterName.trim() === userProfile?.displayName ? userProfile?.employeeCode || '' : '');
    const reqSalesCode =
      matchedRequesterStaff?.salesCode ||
      (requesterName.trim() === userProfile?.displayName ? userProfile?.salesCode || '' : '');
    const reqPosition =
      requesterPositionInput.trim() ||
      matchedRequesterStaff?.position ||
      (requesterName.trim() === userProfile?.displayName ? userProfile?.position || '' : '');

    setSubmitting(true);
    try {
      if (editingExpense) {
        await resubmitOrEditExpense({
          expense: editingExpense,
          expenseDate,
          branchId: branchObj.id,
          branchName: branchObj.name,
          costCenter: resolvedCostCenter,
          region: branchRegion,
          mainCategory,
          subCategory,
          fieldActivityType: effectiveActivity,
          customerCode: isVisit ? normalizedCustomerCode : '',
          customerName: isVisit ? resolvedCustomerName : '',
          amount: parsedAmount,
          description,
          requesterName,
          requesterEmployeeCode: reqEmpCode,
          requesterSalesCode: reqSalesCode,
          requesterPosition: reqPosition,
          vehicleType: isFuelSelected ? vehicleType : '',
          licensePlate: isFuelSelected ? licensePlate : '',
          roundTripKm: isFuelSelected ? parsedKm : 0,
          keptExistingAttachmentIds: keptExistingIds,
          existingAttachments,
          newAttachments,
          nextStatus: isAdminActive ? adminNextStatus : undefined,
          statusNote: isAdminActive ? adminStatusNote : undefined,
          auditMode: isAdminActive ? 'admin_edit' : 'resubmit',
          isAdminUser: userProfile?.role === 'admin',
          actor: effectiveActor,
        });
        onSuccess(
          isAdminActive
            ? `บันทึกการแก้ไขรายการ ${editingExpense.expenseNo} เรียบร้อยแล้ว`
            : `อัปเดตและส่งรายการ ${editingExpense.expenseNo} ตรวจสอบใหม่แล้ว`
        );
      } else {
        await submitNewExpense({
          expenseDate,
          branchId: branchObj.id,
          branchName: branchObj.name,
          costCenter: resolvedCostCenter,
          region: branchRegion,
          mainCategory,
          subCategory,
          fieldActivityType: effectiveActivity,
          customerCode: isVisit ? normalizedCustomerCode : '',
          customerName: isVisit ? resolvedCustomerName : '',
          amount: parsedAmount,
          description,
          requesterName,
          requesterEmployeeCode: reqEmpCode,
          requesterSalesCode: reqSalesCode,
          requesterPosition: reqPosition,
          vehicleType: isFuelSelected ? vehicleType : '',
          licensePlate: isFuelSelected ? licensePlate : '',
          roundTripKm: isFuelSelected ? parsedKm : 0,
          attachments: newAttachments,
          actor: effectiveActor,
        });
        onSuccess('บันทึกรายการค่าใช้จ่ายและส่งให้ RM (ตรวจสอบ 1) เรียบร้อยแล้ว');
        clearExpenseDraft(userProfile?.uid);
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ';
      setFormError(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const keptExistingItems = existingAttachments.filter((a) => keptExistingIds.includes(a.id));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-label={editingExpense ? 'แก้ไขรายการค่าใช้จ่าย' : 'บันทึกค่าใช้จ่ายใหม่'}
    >
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-t-2xl sm:rounded-xl w-full max-w-2xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-black dark:text-white">
              {editingExpense
                ? isAdminActive
                  ? `แก้ไข / จัดการรายการ · ${editingExpense.expenseNo}`
                  : `แก้ไขและส่งตรวจใหม่ · ${editingExpense.expenseNo}`
                : 'บันทึกค่าใช้จ่ายสาขาใหม่'}
            </h2>
            <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
              ระบุภาค สาขา และรายละเอียดพร้อมแนบหลักฐานเพื่อส่งให้ RM ตรวจสอบ 1 &gt; SA Admin ตรวจสอบ 2
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300">
              {formError}
            </div>
          )}

          {editingExpense?.rejectionReason && (
            <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-300">
              <span className="font-semibold">เหตุผลที่ถูกตีกลับ: </span>
              {editingExpense.rejectionReason}
            </div>
          )}

          {Boolean(editingExpense) && isAdminActive && (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="exp-admin-status"
                  className="text-xs font-semibold text-black dark:text-[#FFCC00]"
                >
                  สถานะรายการหลังบันทึก (สิทธิ์ผู้ดูแลระบบ)
                </label>
                <span className="text-[11px] text-[#696969] dark:text-neutral-400">
                  สถานะปัจจุบัน: {STATUS_META[editingExpense!.status].label}
                </span>
              </div>
              <select
                id="exp-admin-status"
                value={adminNextStatus}
                onChange={(e) => setAdminNextStatus(e.target.value as ExpenseStatus)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
              >
                {(
                  [
                    'pending_supervisor',
                    'pending_hq',
                    'disbursed',
                    'rejected',
                    'final_rejected',
                  ] as ExpenseStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
              {(adminNextStatus === 'rejected' || adminNextStatus === 'final_rejected') && (
                <div>
                  <label
                    htmlFor="exp-admin-status-note"
                    className="block text-[11px] font-medium text-black dark:text-neutral-200 mb-1"
                  >
                    เหตุผล Rework / ปฏิเสธ (ถ้ามี)
                  </label>
                  <input
                    id="exp-admin-status-note"
                    type="text"
                    maxLength={VALIDATION_LIMITS.REJECTION_REASON_MAX}
                    value={adminStatusNote}
                    onChange={(e) => setAdminStatusNote(e.target.value)}
                    placeholder="ระบุเหตุผลหรือหมายเหตุสำหรับพนักงานขาย..."
                    className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                  />
                </div>
              )}
            </div>
          )}

          {userProfile && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#696969] dark:text-neutral-400">
                ผู้บันทึกที่ล็อคอินเข้าระบบ:{' '}
                <span className="font-medium text-black dark:text-white">{userProfile.displayName}</span>
                {userProfile.employeeCode && (
                  <span className="font-mono text-[#696969] dark:text-neutral-400">
                    {' '}
                    (รหัส {userProfile.employeeCode}
                    {userProfile.position ? ` · ${userProfile.position}` : ''})
                  </span>
                )}
              </span>
              <span className="font-mono text-[11px] text-[#696969] dark:text-neutral-400">
                {userProfile.email}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="exp-date" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
                วันที่เกิดค่าใช้จ่าย{' '}
                <span className="text-[#696969] dark:text-neutral-400 font-normal">
                  (วันที่ตามบิล/ใบเสร็จ)
                </span>{' '}
                <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <input
                id="exp-date"
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="exp-region" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
                ภาค (Region) <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <select
                id="exp-region"
                value={selectedRegion}
                onChange={(e) => handleRegionChange(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
              >
                <option value="ALL">ทุกภาค</option>
                {regionOptions.map((reg) => (
                  <option key={reg} value={reg}>
                    {formatRegionLabel(reg)}
                  </option>
                ))}
              </select>
            </div>

            <div ref={branchPickerRef} className="relative">
              <div className="flex items-center justify-between gap-1 mb-1.5">
                <label htmlFor="exp-branch-btn" className="block text-xs font-medium text-black dark:text-neutral-200">
                  สาขา / Cost Center <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <span className="text-[10px] text-[#696969] dark:text-neutral-400 tabular-nums">
                  จาก DB {activeBranches.length} สาขา
                </span>
              </div>
              <button
                id="exp-branch-btn"
                type="button"
                onClick={() => setBranchDropdownOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[38px] text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white text-left focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
              >
                <span className="truncate">
                  {selectedBranchObj
                    ? `${selectedBranchObj.costCenter || selectedBranchObj.code} · ${selectedBranchObj.name}`
                    : '-- ค้นหา / เลือกสาขาจากฐานข้อมูล --'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#696969] dark:text-neutral-400 shrink-0 transition-transform ${
                    branchDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {branchDropdownOpen && (
                <div className="absolute left-0 right-0 z-30 mt-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-xl overflow-hidden">
                  <div className="p-2 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        autoFocus
                        value={branchSearchQuery}
                        onChange={(e) => setBranchSearchQuery(e.target.value)}
                        placeholder="ค้นหารหัส Cost Center, ชื่อสาขา, ภาค..."
                        className="w-full pl-8 pr-3 py-1.5 text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                      />
                    </div>
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                    {groupedBranches.length === 0 ? (
                      <p className="p-3 text-xs text-center text-[#696969] dark:text-neutral-400">
                        ไม่พบสาขาในฐานข้อมูลตามคำค้นหา
                      </p>
                    ) : (
                      groupedBranches.map((grp) => (
                        <div key={grp.region}>
                          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide bg-neutral-50 dark:bg-neutral-950 text-[#696969] dark:text-neutral-400 sticky top-0">
                            ภาค: {formatRegionLabel(grp.region)} ({grp.items.length})
                          </div>
                          {grp.items.map((b) => {
                            const selected = b.id === branchId;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => handleBranchChange(b.id)}
                                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[#FFCC00]/20 dark:bg-[#FFCC00]/15 font-semibold text-black dark:text-white'
                                    : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-black dark:text-neutral-200'
                                }`}
                              >
                                <span className="min-w-0 truncate">
                                  <span className="font-mono font-semibold mr-1.5">
                                    {b.costCenter || b.code}
                                  </span>
                                  <span>{b.name}</span>
                                </span>
                                {selected && <Check className="w-3.5 h-3.5 shrink-0 text-black dark:text-[#FFCC00]" />}
                              </button>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {selectedBranchObj && (
            <div className="px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 text-xs text-[#696969] dark:text-neutral-400 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                ภาคที่บันทึก:{' '}
                <strong className="text-black dark:text-white font-medium">
                  {formatRegionLabel(resolvedRegion)}
                </strong>
              </span>
              <span>
                Cost Center:{' '}
                <strong className="font-mono text-black dark:text-white font-semibold">
                  {selectedBranchObj.costCenter || selectedBranchObj.code}
                </strong>
              </span>
              <span>
                สาขา:{' '}
                <strong className="text-black dark:text-white font-medium">
                  {selectedBranchObj.name}
                </strong>
              </span>
            </div>
          )}

          <div ref={requesterPickerRef} className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="exp-requester" className="block text-xs font-medium text-black dark:text-neutral-200">
                ชื่อผู้ขอเบิก (แสดงรหัสพนักงาน 5 หลักด้านหน้า + ตำแหน่ง) <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <button
                type="button"
                onClick={() => setRequesterDropdownOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
              >
                <Search className="w-3 h-3" />
                <span>{requesterDropdownOpen ? 'ปิดรายชื่อทีมขาย' : 'เลือกจากฐานข้อมูลพนักงาน'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <input
                  type="text"
                  aria-label="รหัสพนักงาน 5 หลัก"
                  maxLength={VALIDATION_LIMITS.EMPLOYEE_CODE_MAX}
                  placeholder="รหัส 5 หลัก"
                  value={requesterEmpCodeInput}
                  onChange={(e) => setRequesterEmpCodeInput(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-base sm:text-sm font-mono border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div className="sm:col-span-5 relative">
                <input
                  id="exp-requester"
                  type="text"
                  maxLength={VALIDATION_LIMITS.REQUESTER_NAME_MAX}
                  placeholder="ชื่อ-นามสกุลผู้ขอเบิก..."
                  value={requesterName}
                  onFocus={() => setRequesterDropdownOpen(true)}
                  onChange={(e) => {
                    setRequesterName(e.target.value);
                    setRequesterSearchQuery(e.target.value);
                    setRequesterDropdownOpen(true);
                  }}
                  required
                  className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div className="sm:col-span-4">
                <input
                  type="text"
                  aria-label="ตำแหน่งผู้ขอเบิก"
                  maxLength={VALIDATION_LIMITS.POSITION_MAX}
                  placeholder="ตำแหน่ง (เช่น PSSR)"
                  value={requesterPositionInput}
                  onChange={(e) => setRequesterPositionInput(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
            </div>

            {requesterDropdownOpen && (
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-lg overflow-hidden">
                <div className="p-2 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={requesterSearchQuery}
                      onChange={(e) => setRequesterSearchQuery(e.target.value)}
                      placeholder="ค้นหาด้วยรหัสพนักงาน 5 หลัก, ชื่อ หรือตำแหน่ง..."
                      className="w-full pl-8 pr-3 py-1.5 text-base sm:text-xs border border-neutral-300 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setRequesterDropdownOpen(false)}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#696969] dark:text-neutral-300 hover:text-black dark:hover:text-white cursor-pointer"
                  >
                    ปิด
                  </button>
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
                  {filteredStaffOptions.length === 0 ? (
                    <p className="p-3 text-xs text-center text-[#696969] dark:text-neutral-400">
                      ไม่พบรายชื่อที่ตรงกัน (สามารถพิมพ์รหัสพนักงาน ชื่อ และตำแหน่งด้านบนได้โดยตรง)
                    </p>
                  ) : (
                    filteredStaffOptions.slice(0, 60).map((s) => (
                      <button
                        key={`${s.employeeCode}-${s.costCenter}-${s.nameTh}`}
                        type="button"
                        onClick={() => handleSelectStaffOption(s)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#FFCC00]/15 dark:hover:bg-[#FFCC00]/10 transition-colors cursor-pointer"
                      >
                        <span className="min-w-0 truncate text-black dark:text-white">
                          <span className="inline-block font-mono font-semibold bg-neutral-100 dark:bg-neutral-800 px-1.5 py-0.5 rounded mr-2 text-[11px]">
                            {s.employeeCode ? s.employeeCode.padStart(5, '0') : '-----'}
                          </span>
                          <span className="font-medium">{s.nameTh}</span>
                          {s.position && (
                            <span className="text-[#696969] dark:text-neutral-400 ml-1.5">
                              · {s.position}
                            </span>
                          )}
                        </span>
                        <span className="font-mono text-[11px] text-[#696969] dark:text-neutral-400 shrink-0">
                          {s.costCenter}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#696969] dark:text-neutral-400">
              {requesterEmpCodeInput || requesterName || requesterPositionInput ? (
                <span className="text-black dark:text-neutral-200">
                  รูปแบบที่แสดงบนใบเบิก:{' '}
                  <strong className="font-mono">
                    {requesterEmpCodeInput ? `${requesterEmpCodeInput} ` : ''}
                  </strong>
                  <strong>{requesterName || '-'}</strong>
                  {requesterPositionInput ? ` (${requesterPositionInput})` : ''}
                </span>
              ) : (
                'เลือกรายชื่อจากฐานข้อมูล หรือกรอกรหัสพนักงาน 5 หลัก ชื่อ และตำแหน่งด้วยตนเอง'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="exp-maincat" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
                ประเภทค่าใช้จ่ายหลัก <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <select
                id="exp-maincat"
                value={mainCategory}
                onChange={(e) => handleMainCategoryChange(e.target.value as MainCategory)}
                required
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
              >
                {(Object.keys(MAIN_CATEGORY_LABELS) as MainCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {MAIN_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-subcat" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
                หมวดหมู่ย่อย <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <select
                id="exp-subcat"
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                required
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
              >
                {SUBCATEGORIES_BY_MAIN[mainCategory].map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isFieldOps && (
            <div className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 space-y-3.5">
              <div>
                <label
                  htmlFor="exp-activity-type"
                  className="block text-xs font-semibold text-black dark:text-white mb-1.5"
                >
                  ลักษณะการปฏิบัติงานนอกสถานที่ <span className="text-red-600 dark:text-red-400">*</span>
                </label>
                <select
                  id="exp-activity-type"
                  value={fieldActivityType}
                  onChange={(e) => setFieldActivityType(e.target.value as FieldActivityType)}
                  required
                  className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                >
                  {(Object.keys(FIELD_ACTIVITY_LABELS) as Array<Exclude<FieldActivityType, ''>>).map(
                    (key) => (
                      <option key={key} value={key}>
                        {FIELD_ACTIVITY_LABELS[key]}
                      </option>
                    )
                  )}
                </select>
              </div>

              {fieldActivityType === 'customer_visit' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label
                      htmlFor="exp-customer-code"
                      className="block text-xs font-medium text-black dark:text-neutral-200 mb-1"
                    >
                      รหัสลูกค้า <span className="text-red-600 dark:text-red-400">*</span>
                    </label>
                    <input
                      id="exp-customer-code"
                      type="text"
                      list="customer-code-options"
                      maxLength={VALIDATION_LIMITS.CUSTOMER_CODE_MAX}
                      placeholder="เช่น C12345"
                      value={customerCode}
                      onChange={(e) => setCustomerCode(e.target.value.toUpperCase())}
                      required
                      className="w-full px-3 py-2 text-base sm:text-sm font-mono border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] uppercase"
                    />
                    <datalist id="customer-code-options">
                      {activeCustomers.map((c) => (
                        <option key={c.id} value={c.code}>
                          {c.code} · {c.name}
                        </option>
                      ))}
                    </datalist>
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-1">
                      ระบุรหัสลูกค้าเพื่อแมพปิ้งชื่อลูกค้าอัตโนมัติ (เช่น C12345)
                    </p>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                      ชื่อลูกค้า (แมพปิ้งอัตโนมัติ)
                    </span>
                    <div
                      className={`px-3 py-2 text-sm rounded-lg border min-h-[38px] flex items-center ${
                        resolvedCustomerName
                          ? 'bg-white dark:bg-neutral-800 border-black dark:border-[#FFCC00] text-black dark:text-white font-medium'
                          : normalizedCustomerCode.length > 0
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 text-xs'
                          : 'bg-neutral-100 dark:bg-neutral-800/80 border-neutral-200 dark:border-neutral-700 text-[#696969] dark:text-neutral-400 text-xs'
                      }`}
                    >
                      {resolvedCustomerName
                        ? resolvedCustomerName
                        : normalizedCustomerCode.length > 0
                        ? `ไม่พบรหัส "${normalizedCustomerCode}" ในฐานข้อมูลลูกค้า`
                        : 'ระบบจะแสดงชื่อลูกค้าอัตโนมัติเมื่อระบุรหัส'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {isFuelSelected && (
            <div className="p-4 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 space-y-3.5">
              <div>
                <p className="text-xs font-semibold text-black dark:text-white">
                  ข้อมูลรถและระยะทางเดินทาง (สำหรับค่าน้ำมัน)
                </p>
                <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-0.5">
                  กรุณาระบุข้อมูลยานพาหนะและระยะทางไป - กลับเพื่อความโปร่งใสในการตรวจสอบ
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="exp-vehicletype" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                    ข้อมูลรถ <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <select
                    id="exp-vehicletype"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                    required
                    className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                  >
                    <option value="company">รถบริษัท</option>
                    <option value="personal">รถส่วนตัว</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="exp-plate" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                    ทะเบียนรถ <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <input
                    id="exp-plate"
                    type="text"
                    maxLength={VALIDATION_LIMITS.LICENSE_PLATE_MAX}
                    placeholder="เช่น 1กก 2345 กทม"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                  />
                </div>

                <div>
                  <label htmlFor="exp-km" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                    ระยะทางไป - กลับ (กม.) <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <input
                    id="exp-km"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0.1"
                    placeholder="0.0"
                    value={roundTripKm}
                    onChange={(e) => setRoundTripKm(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums text-right"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="exp-amount" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
              จำนวนเงิน (บาท) <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              id="exp-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="1"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums text-right"
            />
            {Number(amount) > 0 && (() => {
              const tier = getRequiredApprovalTier(Number(amount));
              return (
                <div className="mt-1.5 px-3 py-1.5 rounded-md bg-[#FAFAFA] dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#696969] dark:text-neutral-400">
                    ผู้มีอำนาจอนุมัติตามวงเงิน:{' '}
                    <strong className="text-black dark:text-[#FFCC00]">{tier.title}</strong>
                  </span>
                  <span className="font-mono text-[#696969] dark:text-neutral-400">
                    ({tier.budgetLabel})
                  </span>
                </div>
              );
            })()}
          </div>

          <div>
            <label htmlFor="exp-desc" className="block text-xs font-medium text-black dark:text-neutral-200 mb-1.5">
              รายละเอียดค่าใช้จ่าย / วัตถุประสงค์ <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <textarea
              id="exp-desc"
              rows={3}
              maxLength={VALIDATION_LIMITS.DESCRIPTION_MAX}
              placeholder="เช่น ค่าน้ำมันเดินทางพบลูกค้าหน้างานโครงการเหมืองแร่ จ.สระบุรี หรือ ค่าโทรศัพท์สำนักงานประจำเดือน..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] resize-y"
            />
            <div className="flex justify-end mt-1">
              <span className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                {description.length} / {VALIDATION_LIMITS.DESCRIPTION_MAX}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-black dark:text-neutral-200">
                แนบหลักฐาน (บิล, รูปถ่าย, ใบเสร็จ, สลิปโอนเงิน){' '}
                <span className="text-red-600 dark:text-red-400">*</span>
              </span>
              <span className="text-xs text-[#696969] dark:text-neutral-400 tabular-nums">
                {totalCount} / {VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM} ไฟล์
              </span>
            </div>

            {compressing ? (
              <div className="flex items-center justify-center gap-2 border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-5 bg-[#FAFAFA] dark:bg-neutral-800/50 text-sm text-black dark:text-white">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังบีบอัดและตรวจสอบไฟล์...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex items-center justify-center gap-2.5 border-2 border-[#FFCC00] bg-amber-50/60 dark:bg-amber-950/25 hover:bg-[#FFCC00]/20 rounded-lg px-4 py-3.5 min-h-[64px] cursor-pointer transition-colors">
                  <Camera className="w-5 h-5 text-black dark:text-[#FFCC00] shrink-0" />
                  <div className="text-left">
                    <span className="block text-sm font-semibold text-black dark:text-white">
                      ถ่ายรูปใบเสร็จ
                    </span>
                    <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                      เปิดกล้องมือถือถ่ายบิลทันที
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={compressing || totalCount >= VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM}
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                <label className="flex items-center justify-center gap-2.5 border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-black dark:hover:border-[#FFCC00] rounded-lg px-4 py-3.5 min-h-[64px] bg-[#FAFAFA] dark:bg-neutral-800/50 cursor-pointer transition-colors">
                  <Upload className="w-5 h-5 text-black dark:text-[#FFCC00] shrink-0" />
                  <div className="text-left">
                    <span className="block text-sm font-medium text-black dark:text-white">
                      เลือกจากคลังภาพ / ไฟล์ PDF
                    </span>
                    <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                      JPG, PNG, WebP หรือ PDF (≤ 320 KB)
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    disabled={compressing || totalCount >= VALIDATION_LIMITS.MAX_ATTACHMENTS_PER_CLAIM}
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>
            )}

            {(keptExistingItems.length > 0 || newAttachments.length > 0) && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {keptExistingItems.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center gap-3 p-2.5 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800"
                  >
                    {att.mimeType === 'application/pdf' ? (
                      <div className="w-11 h-11 rounded bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-black dark:text-white" />
                      </div>
                    ) : (
                      <img
                        src={att.dataUrl}
                        alt={att.fileName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-black dark:text-white truncate">{att.fileName}</p>
                      <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                        ไฟล์เดิม · {formatBytes(att.fileSizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setKeptExistingIds((prev) => prev.filter((id) => id !== att.id))
                      }
                      aria-label={`ลบไฟล์ ${att.fileName}`}
                      className="p-1.5 text-[#696969] dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}

                {newAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center gap-3 p-2.5 border border-neutral-200 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800"
                  >
                    {att.mimeType === 'application/pdf' ? (
                      <div className="w-11 h-11 rounded bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-black dark:text-white" />
                      </div>
                    ) : (
                      <img
                        src={att.dataUrl}
                        alt={att.fileName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-black dark:text-white truncate">{att.fileName}</p>
                      <p className="text-[11px] text-[#696969] dark:text-neutral-400 tabular-nums">
                        ใหม่ · {formatBytes(att.fileSizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      aria-label={`ลบไฟล์ ${att.fileName}`}
                      className="p-1.5 text-[#696969] dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            {!editingExpense ? (
              <button
                type="button"
                onClick={() => {
                  clearExpenseDraft(userProfile?.uid);
                  applyCleanDefaults();
                  setFormError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] text-xs font-medium text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>ล้างค่าเริ่มต้น</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-3 flex-1 sm:flex-initial justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-[#696969] dark:text-neutral-300 hover:text-black dark:hover:text-white border border-neutral-200 dark:border-neutral-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="submit"
                disabled={submitting || compressing}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {editingExpense
                    ? isAdminActive
                      ? 'บันทึกการแก้ไข (ผู้ดูแลระบบ)'
                      : 'บันทึกและส่งตรวจสอบใหม่'
                    : 'ส่งรายการขอเบิก'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
