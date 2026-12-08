import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  Camera,
  Check,
  Clock,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { findCsvStaffByEmail, METRO_REGIONS } from '../data/metroCatMasterData';
import {
  createBranch,
  createCustomer,
  createStaffMember,
  deleteCustomer,
  deleteSingleBranch,
  deleteStaffMember,
  findDuplicateBranchPairs,
  updateBranch,
  updateCustomer,
  updateOwnBranchOrName,
  updateStaffMemberStatus,
  updateUserRoleAndBranch,
} from '../services/expenseService';
import {
  APPROVAL_AUTHORITY_TIERS,
  ApprovalTierKey,
  Branch,
  Customer,
  ROLE_META,
  StaffMember,
  UserProfile,
  UserRole,
} from '../types/expense';
import { exportLoginLogsToCSV, formatThaiDateTime, formatTHB } from '../utils/format';
import { compressAvatarImage } from '../utils/imageCompress';
import { parsePartsSalesmanUpdateCsv } from '../utils/salesCode';
import { SignaturePad } from './SignaturePad';

interface SettingsAdminViewProps {
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export function SettingsAdminView({ onSuccess, onError }: SettingsAdminViewProps) {
  const {
    userProfile,
    branches,
    staffDirectory,
    customers,
    allUsers,
    loginLogs,
    syncingMasterData,
    importingSheetData,
    previewMode,
    syncCsvMasterData,
    importCustomCsvMasterData,
    importGoogleSheetSeedData,
    deduplicateBranches,
    seedDefaultCustomers,
  } = useFirebase();
  const isAdmin = userProfile?.role === 'admin';
  const canImportGoogleSheet =
    userProfile?.role === 'admin' ||
    userProfile?.role === 'hr' ||
    userProfile?.role === 'parts_sa';
  const canViewStaffDirectory =
    userProfile?.role === 'admin' ||
    userProfile?.role === 'hr' ||
    userProfile?.role === 'parts_sa' ||
    userProfile?.role === 'hq_finance' ||
    userProfile?.role === 'supervisor';

  // Own profile edit state
  const [myName, setMyName] = useState(userProfile?.displayName || '');
  const [myBranchId, setMyBranchId] = useState(userProfile?.branchId || '');
  const [myAvatar, setMyAvatar] = useState(userProfile?.avatarDataUrl || '');
  const [uploadingMyAvatar, setUploadingMyAvatar] = useState(false);
  const myAvatarInputRef = useRef<HTMLInputElement>(null);
  const [mySignature, setMySignature] = useState(userProfile?.signatureDataUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    setMyName(userProfile.displayName || '');
    setMyBranchId(userProfile.branchId || '');
    setMyAvatar(userProfile.avatarDataUrl || '');
    setMySignature(userProfile.signatureDataUrl || '');
  }, [
    userProfile?.uid,
    userProfile?.displayName,
    userProfile?.branchId,
    userProfile?.avatarDataUrl,
    userProfile?.signatureDataUrl,
  ]);

  // Branch filters & add state
  const [branchSearch, setBranchSearch] = useState('');
  const [branchRegionFilter, setBranchRegionFilter] = useState('ALL');
  const [showAddBranch, setShowAddBranch] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('Central');
  const [newStoreCode, setNewStoreCode] = useState('');
  const [newBudget, setNewBudget] = useState('80000');
  const [newThreshold, setNewThreshold] = useState('80');
  const [creatingBranch, setCreatingBranch] = useState(false);

  // Edit branch inline state
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editRegion, setEditRegion] = useState('');
  const [editStoreCode, setEditStoreCode] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editThreshold, setEditThreshold] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingBranch, setSavingBranch] = useState(false);
  const [confirmDeleteBranchId, setConfirmDeleteBranchId] = useState<string | null>(null);
  const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);

  // Staff directory filter & add state
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRegionFilter, setStaffRegionFilter] = useState('ALL');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'ALL' | 'ACTIVE' | 'RESIGNED'>('ALL');
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [newEmpCode, setNewEmpCode] = useState('');
  const [newSalesCode, setNewSalesCode] = useState('');
  const [newStaffNameTh, setNewStaffNameTh] = useState('');
  const [newStaffNameEn, setNewStaffNameEn] = useState('');
  const [newStaffPosition, setNewStaffPosition] = useState('PSSR');
  const [newStaffBranchId, setNewStaffBranchId] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [updatingStaffId, setUpdatingStaffId] = useState<string | null>(null);
  const [confirmDeleteStaffId, setConfirmDeleteStaffId] = useState<string | null>(null);
  const [deletingStaffId, setDeletingStaffId] = useState<string | null>(null);

  // Add customer state
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustCode, setNewCustCode] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  // Edit customer inline state
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [editCustCode, setEditCustCode] = useState('');
  const [editCustName, setEditCustName] = useState('');
  const [editCustActive, setEditCustActive] = useState(true);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [confirmDeleteCustomerId, setConfirmDeleteCustomerId] = useState<string | null>(null);
  const [deletingCustomerId, setDeletingCustomerId] = useState<string | null>(null);

  // Role edit tracking per user UID & RBAC UI states
  const [savingUserUid, setSavingUserUid] = useState<string | null>(null);
  const [rbacRoleFilter, setRbacRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [pendingAddBranchByUid, setPendingAddBranchByUid] = useState<Record<string, string>>({});

  const filteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    return branches.filter((b) => {
      if (branchRegionFilter !== 'ALL' && (b.region || 'อื่นๆ') !== branchRegionFilter) {
        return false;
      }
      if (q) {
        const hay = `${b.code} ${b.name} ${b.storeCode || ''} ${b.region || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branches, branchSearch, branchRegionFilter]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffDirectory.filter((s) => {
      if (staffRegionFilter !== 'ALL' && s.region !== staffRegionFilter) return false;
      if (staffStatusFilter === 'ACTIVE' && !s.isActive) return false;
      if (staffStatusFilter === 'RESIGNED' && s.isActive) return false;
      if (q) {
        const hay = [
          s.employeeCode,
          s.salesCode,
          s.nameTh,
          s.nameEn,
          s.position,
          s.costCenter,
          s.branchName,
          s.email,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [staffDirectory, staffSearch, staffRegionFilter, staffStatusFilter]);

  const duplicatePairs = useMemo(() => findDuplicateBranchPairs(branches), [branches]);
  const duplicatePairById = useMemo(() => {
    const map = new Map<string, (typeof duplicatePairs)[number]>();
    duplicatePairs.forEach((p) => map.set(p.duplicate.id, p));
    return map;
  }, [duplicatePairs]);

  if (!userProfile) return null;

  const ensureNotPreview = () => {
    if (!previewMode) return true;
    onError('กำลังอยู่ในโหมดดูตัวอย่าง (Preview) — กรุณาเข้าสู่ระบบเพื่อบันทึกหรือแก้ไขฐานข้อมูลจริง');
    return false;
  };

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureNotPreview()) return;
    setSavingProfile(true);
    try {
      await updateOwnBranchOrName({
        uid: userProfile.uid,
        role: userProfile.role,
        displayName: myName,
        branchId: myBranchId,
        avatarDataUrl: myAvatar,
        signatureDataUrl: mySignature,
      });
      onSuccess('บันทึกข้อมูลโปรไฟล์ รูปประจำตัว สาขา และลายเซ็นของคุณเรียบร้อยแล้ว');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMyAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingMyAvatar(true);
    try {
      const dataUrl = await compressAvatarImage(file);
      setMyAvatar(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์รูปโปรไฟล์ได้');
    } finally {
      setUploadingMyAvatar(false);
    }
  };

  const handleSyncCsv = async (cleanupDuplicates: boolean) => {
    if (!ensureNotPreview()) return;
    try {
      const res = await syncCsvMasterData(cleanupDuplicates);
      onSuccess(
        `ซิงค์ฐานข้อมูลองค์กรเรียบร้อยแล้ว (${res.branchesCount} สาขา/Cost Center · ${res.staffCount} รายชื่อทีมขาย)`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถซิงค์ฐานข้อมูล CSV ได้');
    }
  };

  const handleDeduplicateBranches = async () => {
    if (!ensureNotPreview()) return;
    try {
      const res = await deduplicateBranches();
      if (res.removedCount === 0) {
        onSuccess('ไม่พบสาขาที่ซ้ำกันในฐานข้อมูล');
      } else {
        const migratedTotal = res.migratedExpenses + res.migratedUsers + res.migratedStaff;
        onSuccess(
          `ลบสาขาที่ซ้ำออกแล้ว ${res.removedCount} สาขา${
            migratedTotal > 0 ? ` (โอนย้ายข้อมูลที่อ้างอิง ${migratedTotal} รายการไปยังสาขาหลักเรียบร้อย)` : ''
          }`
        );
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบสาขาที่ซ้ำได้');
    }
  };

  const handleDeleteBranch = async (branch: Branch) => {
    if (!ensureNotPreview()) return;
    setDeletingBranchId(branch.id);
    try {
      const dupPair = duplicatePairById.get(branch.id);
      const res = await deleteSingleBranch({
        branch,
        migrateToBranch: dupPair?.target,
        actor: userProfile,
      });
      setConfirmDeleteBranchId(null);
      onSuccess(
        res.migratedCount > 0
          ? `ลบสาขา ${branch.name} และย้ายข้อมูลอ้างอิง ${res.migratedCount} รายการเรียบร้อยแล้ว`
          : `ลบสาขา ${branch.name} เรียบร้อยแล้ว`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบสาขาได้');
    } finally {
      setDeletingBranchId(null);
    }
  };

  const handleUploadCustomCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ensureNotPreview()) return;
    try {
      const text = await file.text();
      const res = await importCustomCsvMasterData(text);
      onSuccess(
        `นำเข้าไฟล์ ${file.name} สำเร็จ (${res.branchesCount} สาขา · ${res.staffCount} รายชื่อ)`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถอ่านหรือนำเข้าไฟล์ CSV ได้');
    }
  };

  const handleImportGoogleSheetDefault = async () => {
    if (!ensureNotPreview()) return;
    try {
      const res = await importGoogleSheetSeedData();
      onSuccess(
        `นำเข้า Google Sheet สำเร็จ: คำขอ ${res.requestsImported} รายการ (รอ SA ${res.pendingCount} / เสร็จแล้ว ${res.completedCount}), ทำเนียบ ${res.staffSynced} รายชื่อ`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าข้อมูล Google Sheet ได้');
    }
  };

  const handleUploadUpdateHrSheetCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ensureNotPreview()) return;
    try {
      const text = await file.text();
      const seeds = parsePartsSalesmanUpdateCsv(text);
      const res = await importGoogleSheetSeedData(seeds);
      onSuccess(
        `นำเข้า ${file.name} สำเร็จ: คำขอใหม่ ${res.requestsImported} รายการ (ข้ามรายการเดิม ${res.skippedExisting})`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าไฟล์ Update-HR CSV ได้');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureNotPreview()) return;
    setCreatingBranch(true);
    try {
      await createBranch({
        code: newCode,
        name: newName,
        region: newRegion,
        storeCode: newStoreCode,
        costCenter: newCode,
        monthlyBudget: Number(newBudget),
        alertThresholdPercent: Number(newThreshold),
        actorUid: userProfile.uid,
        actor: userProfile,
      });
      onSuccess(`เพิ่มสาขา ${newName} เรียบร้อยแล้ว`);
      setNewCode('');
      setNewName('');
      setNewStoreCode('');
      setNewBudget('80000');
      setNewThreshold('80');
      setShowAddBranch(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถสร้างสาขาได้');
    } finally {
      setCreatingBranch(false);
    }
  };

  const startEditBranch = (b: Branch) => {
    setEditingBranchId(b.id);
    setEditCode(b.code);
    setEditName(b.name);
    setEditRegion(b.region || 'Central');
    setEditStoreCode(b.storeCode || '');
    setEditBudget(String(b.monthlyBudget));
    setEditThreshold(String(b.alertThresholdPercent));
    setEditActive(b.isActive);
  };

  const handleSaveBranch = async (b: Branch) => {
    if (!ensureNotPreview()) return;
    setSavingBranch(true);
    try {
      await updateBranch(b, {
        code: editCode,
        name: editName,
        region: editRegion,
        storeCode: editStoreCode,
        costCenter: editCode,
        monthlyBudget: Number(editBudget),
        alertThresholdPercent: Number(editThreshold),
        isActive: editActive,
        actor: userProfile,
      });
      onSuccess(`อัปเดตข้อมูล ${editName} เรียบร้อยแล้ว`);
      setEditingBranchId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถแก้ไขสาขาได้');
    } finally {
      setSavingBranch(false);
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureNotPreview()) return;
    const branchObj = branches.find((b) => b.id === newStaffBranchId);
    if (!branchObj) {
      onError('กรุณาเลือกสาขา / Cost Center ของพนักงาน');
      return;
    }
    setCreatingStaff(true);
    try {
      await createStaffMember({
        employeeCode: newEmpCode,
        salesCode: newSalesCode,
        nameTh: newStaffNameTh,
        nameEn: newStaffNameEn,
        position: newStaffPosition,
        branch: branchObj,
        email: newStaffEmail,
        actorUid: userProfile.uid,
        actor: userProfile,
      });
      onSuccess(`เพิ่มรายชื่อพนักงาน ${newStaffNameTh} เรียบร้อยแล้ว`);
      setNewEmpCode('');
      setNewSalesCode('');
      setNewStaffNameTh('');
      setNewStaffNameEn('');
      setNewStaffPosition('PSSR');
      setNewStaffEmail('');
      setShowAddStaff(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มรายชื่อพนักงานได้');
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleToggleStaffActive = async (staff: StaffMember) => {
    if (!ensureNotPreview()) return;
    setUpdatingStaffId(staff.id);
    try {
      await updateStaffMemberStatus(staff, { isActive: !staff.isActive, actor: userProfile });
      onSuccess(
        !staff.isActive
          ? `เปิดใช้งานรายชื่อ ${staff.nameTh} แล้ว`
          : `ปรับสถานะ ${staff.nameTh} เป็นลาออก/ปิดใช้งานแล้ว`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะพนักงานได้');
    } finally {
      setUpdatingStaffId(null);
    }
  };

  const handleDeleteStaff = async (staff: StaffMember) => {
    if (!ensureNotPreview()) return;
    setDeletingStaffId(staff.id);
    try {
      await deleteStaffMember(staff, userProfile);
      setConfirmDeleteStaffId(null);
      onSuccess(`ลบรายชื่อพนักงาน ${staff.nameTh} เรียบร้อยแล้ว`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบรายชื่อพนักงานได้');
    } finally {
      setDeletingStaffId(null);
    }
  };

  const handleUserRoleUpdate = async (
    targetUser: UserProfile,
    nextRole: UserRole,
    nextBranchId: string,
    extraMeta?: {
      displayName?: string;
      employeeCode?: string;
      salesCode?: string;
      position?: string;
      costCenter?: string;
      region?: string;
      assignedBranchIds?: string[];
      approvalTier?: ApprovalTierKey;
    }
  ) => {
    if (!ensureNotPreview()) return;
    setSavingUserUid(targetUser.uid);
    try {
      await updateUserRoleAndBranch({
        targetUid: targetUser.uid,
        role: nextRole,
        branchId: nextBranchId,
        assignedBranchIds: extraMeta?.assignedBranchIds,
        approvalTier: extraMeta?.approvalTier,
        displayName: extraMeta?.displayName || targetUser.displayName,
        employeeCode: extraMeta?.employeeCode,
        salesCode: extraMeta?.salesCode,
        position: extraMeta?.position,
        costCenter: extraMeta?.costCenter,
        region: extraMeta?.region,
        actor: userProfile,
      });
      onSuccess(
        `อัปเดตสิทธิ์ของ ${extraMeta?.displayName || targetUser.displayName} เป็น "${ROLE_META[nextRole].label}" แล้ว`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสิทธิ์ผู้ใช้ได้');
    } finally {
      setSavingUserUid(null);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureNotPreview()) return;
    setCreatingCustomer(true);
    try {
      await createCustomer({
        code: newCustCode,
        name: newCustName,
        actorUid: userProfile.uid,
        actor: userProfile,
      });
      onSuccess(`เพิ่มลูกค้า ${newCustCode.toUpperCase()} เรียบร้อยแล้ว`);
      setNewCustCode('');
      setNewCustName('');
      setShowAddCustomer(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มข้อมูลลูกค้าได้');
    } finally {
      setCreatingCustomer(false);
    }
  };

  const startEditCustomer = (c: Customer) => {
    setEditingCustomerId(c.id);
    setEditCustCode(c.code);
    setEditCustName(c.name);
    setEditCustActive(c.isActive);
  };

  const handleSaveCustomer = async (c: Customer) => {
    if (!ensureNotPreview()) return;
    setSavingCustomer(true);
    try {
      await updateCustomer(c, {
        code: editCustCode,
        name: editCustName,
        isActive: editCustActive,
        actor: userProfile,
      });
      onSuccess(`อัปเดตข้อมูลลูกค้า ${editCustCode.toUpperCase()} เรียบร้อยแล้ว`);
      setEditingCustomerId(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถแก้ไขข้อมูลลูกค้าได้');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (c: Customer) => {
    if (!ensureNotPreview()) return;
    setDeletingCustomerId(c.id);
    try {
      await deleteCustomer(c, userProfile);
      setConfirmDeleteCustomerId(null);
      onSuccess(`ลบข้อมูลลูกค้า ${c.code} (${c.name}) เรียบร้อยแล้ว`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถลบข้อมูลลูกค้าได้');
    } finally {
      setDeletingCustomerId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-black dark:text-white">
          ตั้งค่าสาขา งบประมาณ และฐานข้อมูลองค์กร
        </h1>
        <p className="text-sm text-[#696969] dark:text-neutral-400 mt-0.5">
          จัดการข้อมูลประจำตัว ฐานข้อมูลสาขา (Cost Center) ทีมขาย (Sales &amp; Store) และสิทธิ์ผู้ใช้งาน
        </p>
      </div>

      {previewMode && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/25 text-xs text-amber-900 dark:text-amber-200">
          คุณกำลังดูฐานข้อมูลตัวอย่างจาก Google Sheet ในโหมด Preview (35 สาขา, {staffDirectory.length} รายชื่อพนักงาน) — การแก้ไขหรือบันทึกฐานข้อมูลองค์กรจะใช้งานได้เมื่อเข้าสู่ระบบจริง
        </div>
      )}

      {/* Section 1: My Profile */}
      <section className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-black dark:text-[#FFCC00]" />
            <h2 className="text-base font-semibold text-black dark:text-white">
              ข้อมูลบัญชีผู้ใช้งานของคุณ
            </h2>
          </div>
          {userProfile.employeeCode && (
            <span className="text-xs font-mono text-[#696969] dark:text-neutral-400">
              รหัสพนักงาน {userProfile.employeeCode}
              {userProfile.salesCode ? ` · รหัสขาย ${userProfile.salesCode}` : ''}
              {userProfile.position ? ` · ${userProfile.position}` : ''}
              {userProfile.costCenter ? ` · ${userProfile.costCenter}` : ''}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveMyProfile} className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
            <div className="w-16 h-16 rounded-full overflow-hidden bg-[#FFCC00] text-black font-bold text-lg flex items-center justify-center border-2 border-neutral-300 dark:border-neutral-700 shrink-0">
              {myAvatar ? (
                <img src={myAvatar} alt={myName} className="w-full h-full object-cover" />
              ) : (
                (myName || userProfile.displayName || 'U').slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="flex-1 space-y-1.5">
              <p className="text-xs font-semibold text-black dark:text-white">
                รูปโปรไฟล์ผู้ใช้งาน (แสดงที่มุมบนขวาของระบบ)
              </p>
              <input
                ref={myAvatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handleMyAvatarFileChange}
                className="sr-only"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingMyAvatar}
                  onClick={() => myAvatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {uploadingMyAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{myAvatar ? 'เปลี่ยนรูปโปรไฟล์' : 'เพิ่มรูปโปรไฟล์'}</span>
                </button>
                {myAvatar && (
                  <button
                    type="button"
                    onClick={() => setMyAvatar('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ลบรูป</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-[#696969] dark:text-neutral-400 mb-1">
                ชื่อ-นามสกุลที่แสดง
              </label>
              <input
                type="text"
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                required
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#696969] dark:text-neutral-400 mb-1">
                สาขาประจำ{' '}
                {userProfile.role !== 'hr' &&
                  userProfile.role !== 'salesperson' &&
                  userProfile.role !== 'admin' &&
                  '(กำหนดโดยผู้ดูแลระบบ)'}
              </label>
              <select
                value={myBranchId}
                disabled={
                  userProfile.role !== 'hr' &&
                  userProfile.role !== 'salesperson' &&
                  userProfile.role !== 'admin'
                }
                onChange={(e) => setMyBranchId(e.target.value)}
                className="w-full px-3 py-2 text-base sm:text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] disabled:bg-neutral-100 dark:disabled:bg-neutral-800/60 disabled:text-[#696969] dark:disabled:text-neutral-500"
              >
                <option value="">-- ยังไม่ระบุสาขา --</option>
                {(userProfile.role === 'admin' || userProfile.branchId === 'ALL') && (
                  <option value="ALL">ทุกสาขา (ส่วนกลาง/ผู้ดูแล)</option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2 bg-black dark:bg-[#FFCC00] hover:bg-neutral-800 dark:hover:bg-[#F0C000] text-white dark:text-black text-sm font-medium rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>บันทึกข้อมูลส่วนตัว</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <SignaturePad
              compact
              value={mySignature}
              onChange={setMySignature}
              label="ลายเซ็นอิเล็กทรอนิกส์ประจำตัว (สำหรับสแตมป์ในใบสรุป PDF และการอนุมัติ)"
              helperText="วาดลายเซ็น หรืออัปโหลด/วางรูป JPG ได้เลย ระบบจะลบพื้นหลังออกให้อัตโนมัติ จากนั้นกด 'บันทึกข้อมูลส่วนตัว'"
            />
          </div>
        </form>
      </section>

      {/* Section 2: Branch / Cost Center & Monthly Budget Management */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-black dark:text-[#FFCC00]" />
            <div>
              <h2 className="text-base font-semibold text-black dark:text-white">
                ฐานข้อมูลสาขา / Cost Center และงบประมาณรายเดือน ({branches.length} รายการ)
              </h2>
              <p className="text-xs text-[#696969] dark:text-neutral-400">
                อ้างอิงโครงสร้าง Region, Cost Center, Store Code จากข้อมูล Sales &amp; Store
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              {duplicatePairs.length > 0 && (
                <button
                  type="button"
                  disabled={syncingMasterData}
                  onClick={() => void handleDeduplicateBranches()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {syncingMasterData ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>ลบสาขาที่ซ้ำ ({duplicatePairs.length})</span>
                </button>
              )}

              <button
                type="button"
                disabled={syncingMasterData}
                onClick={() => void handleSyncCsv(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-black dark:border-neutral-600 text-black dark:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-60 sm:whitespace-nowrap text-left"
              >
                {syncingMasterData ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>ซิงค์สาขาและทีมขายจาก CSV (35 สาขา / 140 คน)</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-black dark:text-white rounded-lg hover:border-black dark:hover:border-[#FFCC00] cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>นำเข้าไฟล์ CSV ใหม่</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={syncingMasterData}
                  onChange={handleUploadCustomCsv}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowAddBranch((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มสาขาใหม่</span>
              </button>
            </div>
          )}
        </div>

        {isAdmin && duplicatePairs.length > 0 && (
          <div className="px-6 py-3 border-b border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-red-900 dark:text-red-300">
              <span className="font-semibold">ตรวจพบสาขาที่ซ้ำซ้อน {duplicatePairs.length} รายการ: </span>
              <span>
                {duplicatePairs.map((p) => `${p.duplicate.code} → ${p.target.code}`).join(', ')}
              </span>
            </div>
            <button
              type="button"
              disabled={syncingMasterData}
              onClick={() => void handleDeduplicateBranches()}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              ลบสาขาที่ซ้ำทั้งหมดและย้ายข้อมูลอัตโนมัติ
            </button>
          </div>
        )}

        {/* Branch Search & Region Filter */}
        <div className="px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={branchSearch}
              onChange={(e) => setBranchSearch(e.target.value)}
              placeholder="ค้นหา Cost Center, Store Code หรือชื่อสาขา..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
            />
          </div>
          <select
            aria-label="กรองภูมิภาคสาขา"
            value={branchRegionFilter}
            onChange={(e) => setBranchRegionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
          >
            <option value="ALL">ทุกภูมิภาค (Regions)</option>
            {METRO_REGIONS.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
        </div>

        {showAddBranch && isAdmin && (
          <form
            onSubmit={handleCreateBranch}
            className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ภูมิภาค (Region)
              </label>
              <select
                value={newRegion}
                onChange={(e) => setNewRegion(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              >
                {METRO_REGIONS.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                Cost Center *
              </label>
              <input
                type="text"
                placeholder="เช่น 50QC"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                Store Code
              </label>
              <input
                type="text"
                placeholder="เช่น AT"
                value={newStoreCode}
                onChange={(e) => setNewStoreCode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ชื่อสาขา *
              </label>
              <input
                type="text"
                placeholder="เช่น Angthong (AT)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                งบ/เดือน (บาท) *
              </label>
              <input
                type="number"
                min="0"
                value={newBudget}
                onChange={(e) => setNewBudget(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums text-right"
              />
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  เตือน (%)
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={newThreshold}
                  onChange={(e) => setNewThreshold(e.target.value)}
                  required
                  className="w-full px-2 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] tabular-nums text-right"
                />
              </div>
              <button
                type="submit"
                disabled={creatingBranch}
                className="px-4 py-2 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-sm font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-[#F0C000] cursor-pointer whitespace-nowrap mt-5"
              >
                {creatingBranch ? 'กำลังเพิ่ม...' : 'บันทึก'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                <th className="py-3 px-4 whitespace-nowrap">ภูมิภาค</th>
                <th className="py-3 px-4 whitespace-nowrap">Cost Center</th>
                <th className="py-3 px-4 whitespace-nowrap">Store</th>
                <th className="py-3 px-4">ชื่อสาขา</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">งบประมาณรายเดือน</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">เตือนที่</th>
                <th className="py-3 px-4 whitespace-nowrap">สถานะ</th>
                {isAdmin && <th className="py-3 px-4 text-right whitespace-nowrap">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {filteredBranches.map((b) => {
                const isEditing = editingBranchId === b.id;
                const dupPair = duplicatePairById.get(b.id);
                const isConfirmingDelete = confirmDeleteBranchId === b.id;
                const isDeleting = deletingBranchId === b.id;
                return (
                  <tr
                    key={b.id}
                    className={
                      dupPair
                        ? 'bg-red-50/40 dark:bg-red-950/30 hover:bg-red-50/70 dark:hover:bg-red-950/50'
                        : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                    }
                  >
                    <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editRegion}
                          onChange={(e) => setEditRegion(e.target.value)}
                          className="w-24 px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded"
                        />
                      ) : (
                        b.region || '-'
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editCode}
                          onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                          className="w-20 px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded font-mono uppercase"
                        />
                      ) : (
                        b.code
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editStoreCode}
                          onChange={(e) => setEditStoreCode(e.target.value.toUpperCase())}
                          className="w-16 px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded font-mono uppercase"
                        />
                      ) : (
                        b.storeCode || '-'
                      )}
                    </td>
                    <td className="py-3 px-4 text-sm text-black dark:text-white">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded"
                        />
                      ) : (
                        <div>
                          <span>{b.name}</span>
                          {dupPair && (
                            <span className="block text-[11px] font-medium text-red-700 dark:text-red-400">
                              {dupPair.reason}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium text-black dark:text-white whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          value={editBudget}
                          onChange={(e) => setEditBudget(e.target.value)}
                          className="w-28 px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded text-right tabular-nums"
                        />
                      ) : (
                        formatTHB(b.monthlyBudget)
                      )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                      {isEditing ? (
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={editThreshold}
                          onChange={(e) => setEditThreshold(e.target.value)}
                          className="w-16 px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded text-right tabular-nums"
                        />
                      ) : (
                        `${b.alertThresholdPercent}%`
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {isEditing ? (
                        <select
                          value={editActive ? 'active' : 'inactive'}
                          onChange={(e) => setEditActive(e.target.value === 'active')}
                          className="px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800 text-black dark:text-white"
                        >
                          <option value="active">เปิดใช้งาน</option>
                          <option value="inactive">ปิดชั่วคราว</option>
                        </select>
                      ) : (
                        <span
                          className={
                            b.isActive
                              ? 'text-emerald-800 dark:text-emerald-400 font-medium'
                              : 'text-[#696969] dark:text-neutral-500'
                          }
                        >
                          {b.isActive ? 'เปิดใช้งาน' : 'ปิดชั่วคราว'}
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingBranch}
                              onClick={() => void handleSaveBranch(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFCC00] text-black text-xs font-semibold rounded cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>บันทึก</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBranchId(null)}
                              className="px-2.5 py-1 text-xs text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteBranch(b)}
                              className="px-2.5 py-1 bg-red-600 text-white text-xs font-semibold rounded cursor-pointer disabled:opacity-60"
                            >
                              {isDeleting ? 'กำลังลบ...' : 'ยืนยันลบ'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBranchId(null)}
                              className="px-2 py-1 text-xs text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteBranchId(null);
                                startEditBranch(b);
                              }}
                              className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
                            >
                              แก้ไข
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBranchId(null);
                                setConfirmDeleteBranchId(b.id);
                              }}
                              className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                            >
                              ลบ
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2B: Sales & Branch Staff Master Directory */}
      {canViewStaffDirectory && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-black dark:text-[#FFCC00]" />
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  ทำเนียบพนักงานและทีมขาย (Sales &amp; Staff Directory · {staffDirectory.length} รายชื่อ)
                </h2>
                <p className="text-xs text-[#696969] dark:text-neutral-400">
                  จับคู่รหัสพนักงาน รหัสพนักงานขาย ตำแหน่ง Cost Center และอีเมลองค์กรอัตโนมัติเมื่อเข้าสู่ระบบและขอเบิก
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canImportGoogleSheet && (
                <>
                  <button
                    type="button"
                    disabled={importingSheetData}
                    onClick={() => void handleImportGoogleSheetDefault()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-black dark:border-neutral-600 text-black dark:text-white text-xs font-medium rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {importingSheetData ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>นำเข้า Google Sheet (Update-HR 265 รายการ)</span>
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-xs font-medium rounded-lg hover:border-black dark:hover:border-[#FFCC00] cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>อัปโหลด CSV Update-HR</span>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      disabled={importingSheetData}
                      onChange={handleUploadUpdateHrSheetCsv}
                      className="sr-only"
                    />
                  </label>
                </>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setNewStaffBranchId(branches[0]?.id || '');
                    setShowAddStaff((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มรายชื่อพนักงาน</span>
                </button>
              )}
            </div>
          </div>

          {showAddStaff && isAdmin && (
            <form
              onSubmit={handleCreateStaff}
              className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  รหัสพนักงาน *
                </label>
                <input
                  type="text"
                  placeholder="เช่น 90660"
                  value={newEmpCode}
                  onChange={(e) => setNewEmpCode(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  รหัสพนักงานขาย
                </label>
                <input
                  type="text"
                  placeholder="เช่น 507"
                  value={newSalesCode}
                  onChange={(e) => setNewSalesCode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  ชื่อ-นามสกุล (ไทย) *
                </label>
                <input
                  type="text"
                  placeholder="ชื่อ นามสกุล"
                  value={newStaffNameTh}
                  onChange={(e) => setNewStaffNameTh(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  ชื่อ (อังกฤษ)
                </label>
                <input
                  type="text"
                  placeholder="FIRST LAST"
                  value={newStaffNameEn}
                  onChange={(e) => setNewStaffNameEn(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  ตำแหน่ง *
                </label>
                <input
                  type="text"
                  placeholder="เช่น PSSR, PSS, ISR, BRANCH MANAGER"
                  value={newStaffPosition}
                  onChange={(e) => setNewStaffPosition(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  สาขา / Cost Center *
                </label>
                <select
                  value={newStaffBranchId}
                  onChange={(e) => setNewStaffBranchId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                >
                  <option value="">-- เลือกสาขา --</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                  อีเมล (@metrocat.com)
                </label>
                <input
                  type="email"
                  placeholder="name@metrocat.com"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                />
              </div>
              <div>
                <button
                  type="submit"
                  disabled={creatingStaff}
                  className="w-full px-4 py-2 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-sm font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-[#F0C000] cursor-pointer whitespace-nowrap"
                >
                  {creatingStaff ? 'กำลังบันทึก...' : 'บันทึกพนักงาน'}
                </button>
              </div>
            </form>
          )}

          {/* Staff Filters */}
          <div className="px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder="ค้นหารหัสพนักงาน, รหัสขาย, ชื่อ, ตำแหน่ง, Cost Center หรืออีเมล..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>
            <select
              aria-label="กรองภูมิภาคทีมขาย"
              value={staffRegionFilter}
              onChange={(e) => setStaffRegionFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
            >
              <option value="ALL">ทุกภูมิภาค</option>
              {METRO_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
            <select
              aria-label="กรองสถานะพนักงาน"
              value={staffStatusFilter}
              onChange={(e) =>
                setStaffStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'RESIGNED')
              }
              className="px-3 py-1.5 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
            >
              <option value="ALL">ทุกสถานะ ({staffDirectory.length})</option>
              <option value="ACTIVE">
                ปฏิบัติงาน ({staffDirectory.filter((s) => s.isActive).length})
              </option>
              <option value="RESIGNED">
                ลาออก / ปิด ({staffDirectory.filter((s) => !s.isActive).length})
              </option>
            </select>
          </div>

          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                  <th className="py-3 px-4 whitespace-nowrap">รหัสพนักงาน / ขาย</th>
                  <th className="py-3 px-4 whitespace-nowrap">ชื่อ-นามสกุล</th>
                  <th className="py-3 px-4 whitespace-nowrap">ตำแหน่ง</th>
                  <th className="py-3 px-4 whitespace-nowrap">สาขา / Cost Center</th>
                  <th className="py-3 px-4 whitespace-nowrap">อีเมลองค์กร</th>
                  <th className="py-3 px-4 whitespace-nowrap">ผลตรวจรายชื่อ</th>
                  {isAdmin && <th className="py-3 px-4 text-right whitespace-nowrap">สถานะ</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 7 : 6} className="py-8 px-4 text-center text-xs text-[#696969] dark:text-neutral-400">
                      ไม่พบข้อมูลพนักงานตามเงื่อนไขที่ค้นหา
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((s) => (
                    <tr key={s.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-2.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-black dark:text-white">{s.employeeCode}</span>
                        {s.salesCode && (
                          <span className="text-[#696969] dark:text-neutral-400"> · S{s.salesCode}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="text-xs font-medium text-black dark:text-white">{s.nameTh}</p>
                        {s.nameEn && (
                          <p className="text-[11px] text-[#696969] dark:text-neutral-400">{s.nameEn}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span className="text-black dark:text-white font-medium">{s.position}</span>
                        <span className="block text-[11px] text-[#696969] dark:text-neutral-400">
                          สิทธิ์แนะนำ: {ROLE_META[s.suggestedRole]?.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span className="font-mono font-semibold text-black dark:text-white">{s.costCenter}</span>
                        <span className="text-[#696969] dark:text-neutral-400"> · {s.branchName}</span>
                        <span className="block text-[11px] text-[#696969] dark:text-neutral-400">{s.region}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                        {s.email || '-'}
                      </td>
                      <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            !s.isActive
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : s.listCheckResult.includes('ไม่พบ')
                              ? 'text-amber-800 dark:text-amber-300 font-medium'
                              : 'text-emerald-800 dark:text-emerald-400 font-medium'
                          }
                        >
                          {s.listCheckResult || (s.isActive ? 'ใช้งาน' : 'ไม่ใช้งาน')}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {confirmDeleteStaffId === s.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingStaffId === s.id}
                                onClick={() => void handleDeleteStaff(s)}
                                className="px-2.5 py-1 bg-red-600 text-white text-xs font-semibold rounded cursor-pointer disabled:opacity-60"
                              >
                                {deletingStaffId === s.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteStaffId(null)}
                                className="px-2 py-1 text-xs text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                disabled={updatingStaffId === s.id}
                                onClick={() => void handleToggleStaffActive(s)}
                                className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer disabled:opacity-50"
                              >
                                {s.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteStaffId(s.id)}
                                className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                ลบ
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Section 3: Customer Master Directory */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Briefcase className="w-5 h-5 text-black dark:text-[#FFCC00]" />
            <div>
              <h2 className="text-base font-semibold text-black dark:text-white">
                ฐานข้อมูลรหัสลูกค้า (สำหรับแมพปิ้งค่าปฏิบัติงานนอกสถานที่)
              </h2>
              <p className="text-xs text-[#696969] dark:text-neutral-400">
                เมื่อพนักงานเลือกลักษณะงาน &quot;เยี่ยมลูกค้า&quot; และกรอกรหัสลูกค้า ระบบจะแมพปิ้งชื่อลูกค้าจากฐานข้อมูลนี้ให้อัตโนมัติ
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              {customers.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!ensureNotPreview()) return;
                    void seedDefaultCustomers();
                  }}
                  className="px-3.5 py-2 text-xs font-medium border border-black dark:border-neutral-600 text-black dark:text-white rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                >
                  เพิ่มรหัสลูกค้าตัวอย่าง
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddCustomer((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มรหัสลูกค้า</span>
              </button>
            </div>
          )}
        </div>

        {showAddCustomer && isAdmin && (
          <form
            onSubmit={handleCreateCustomer}
            className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800/50 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                รหัสลูกค้า *
              </label>
              <input
                type="text"
                placeholder="เช่น C12345"
                value={newCustCode}
                onChange={(e) => setNewCustCode(e.target.value.toUpperCase())}
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00] uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                ชื่อลูกค้า / บริษัท *
              </label>
              <input
                type="text"
                placeholder="เช่น บริษัท เมโทร ก่อสร้างและเหมืองแร่ จำกัด"
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
              />
            </div>
            <div>
              <button
                type="submit"
                disabled={creatingCustomer}
                className="w-full sm:w-auto px-5 py-2 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-sm font-medium rounded-lg hover:bg-neutral-800 dark:hover:bg-[#F0C000] cursor-pointer whitespace-nowrap"
              >
                {creatingCustomer ? 'กำลังบันทึก...' : 'บันทึกลูกค้า'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                <th className="py-3 px-4">รหัสลูกค้า</th>
                <th className="py-3 px-4">ชื่อลูกค้า / บริษัท</th>
                <th className="py-3 px-4">สถานะ</th>
                {isAdmin && <th className="py-3 px-4 text-right">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 4 : 3} className="py-8 px-4 text-center text-xs text-[#696969] dark:text-neutral-400">
                    ยังไม่มีข้อมูลลูกค้าในระบบ
                  </td>
                </tr>
              ) : (
                customers.map((c) => {
                  const isEditing = editingCustomerId === c.id;
                  return (
                    <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-black dark:text-white whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editCustCode}
                            onChange={(e) => setEditCustCode(e.target.value.toUpperCase())}
                            className="w-28 px-2 py-1 text-xs font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded uppercase"
                          />
                        ) : (
                          c.code
                        )}
                      </td>
                      <td className="py-3 px-4 text-sm text-black dark:text-white">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editCustName}
                            onChange={(e) => setEditCustName(e.target.value)}
                            className="w-full px-2 py-1 text-xs bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded"
                          />
                        ) : (
                          c.name
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {isEditing ? (
                          <select
                            value={editCustActive ? 'active' : 'inactive'}
                            onChange={(e) => setEditCustActive(e.target.value === 'active')}
                            className="px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800 text-black dark:text-white"
                          >
                            <option value="active">ใช้งาน</option>
                            <option value="inactive">ปิดชั่วคราว</option>
                          </select>
                        ) : (
                          <span
                            className={
                              c.isActive
                                ? 'text-emerald-800 dark:text-emerald-400 font-medium'
                                : 'text-[#696969] dark:text-neutral-500'
                            }
                          >
                            {c.isActive ? 'ใช้งาน' : 'ปิดชั่วคราว'}
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingCustomer}
                                onClick={() => void handleSaveCustomer(c)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFCC00] text-black text-xs font-semibold rounded cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>บันทึก</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCustomerId(null)}
                                className="px-2.5 py-1 text-xs text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : confirmDeleteCustomerId === c.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingCustomerId === c.id}
                                onClick={() => void handleDeleteCustomer(c)}
                                className="px-2.5 py-1 bg-red-600 text-white text-xs font-semibold rounded cursor-pointer disabled:opacity-60"
                              >
                                {deletingCustomerId === c.id ? 'กำลังลบ...' : 'ยืนยันลบ'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCustomerId(null)}
                                className="px-2 py-1 text-xs text-[#696969] dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded cursor-pointer"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteCustomerId(null);
                                  startEditCustomer(c);
                                }}
                                className="text-xs font-medium text-black dark:text-[#FFCC00] hover:underline cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCustomerId(null);
                                  setConfirmDeleteCustomerId(c.id);
                                }}
                                className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                ลบ
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: RBAC User Role Assignment (Admin Only) */}
      {isAdmin && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-black dark:text-[#FFCC00]" />
              <div>
                <h2 className="text-base font-semibold text-black dark:text-white">
                  จัดการสิทธิ์ผู้ใช้งานในองค์กร (RBAC)
                </h2>
                <p className="text-xs text-[#696969] dark:text-neutral-400">
                  Flow ทำงาน: HR (ลงข้อมูลพนักงาน) &gt; Parts MKT SA (สร้างรหัสขาย / Account &amp; ซิงค์ทำเนียบ) &gt; ผู้บริหารติดตามผล
                </p>
              </div>
            </div>
            {rbacRoleFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setRbacRoleFilter('ALL')}
                className="text-xs font-semibold text-black dark:text-[#FFCC00] underline cursor-pointer"
              >
                แสดงผู้ใช้งานทั้งหมด ({allUsers.length})
              </button>
            )}
          </div>

          {/* Pre-configured Role Boxes */}
          <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  {
                    role: 'hr' as UserRole,
                    title: '1. HR (ฝ่ายบุคคล)',
                    scope: 'ลงข้อมูลพนักงานใหม่ โอนย้าย ลาออก · แก้ไข Rework & ติดตามสถานะ',
                  },
                  {
                    role: 'parts_sa' as UserRole,
                    title: '2. Parts MKT SA',
                    scope: 'รับเรื่อง สร้างรหัสขาย / Account · ตีกลับ Rework & ปิดงานซิงค์ทำเนียบ',
                  },
                  {
                    role: 'viewer' as UserRole,
                    title: '3. ผู้บริหาร / ผู้ติดตามผล',
                    scope: 'ดูแดชบอร์ด ติดตามสถานะ SLA ทำเนียบพนักงานขาย และออกรายงาน',
                  },
                  {
                    role: 'admin' as UserRole,
                    title: '4. ผู้ดูแลระบบ',
                    scope: 'สิทธิ์เต็ม · จัดการสาขา ทีมขาย RBAC และอนุมัติคำขอทั้งหมด',
                  },
                ] as const
              ).map((box) => {
                const count = allUsers.filter((usr) => usr.role === box.role).length;
                const active = rbacRoleFilter === box.role;
                return (
                  <button
                    key={box.role}
                    type="button"
                    onClick={() =>
                      setRbacRoleFilter((prev) => (prev === box.role ? 'ALL' : box.role))
                    }
                    className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-[#FFCC00] bg-amber-50/80 dark:bg-amber-950/40 ring-1 ring-[#FFCC00]'
                        : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-black dark:hover:border-neutral-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-black dark:text-white">
                        {box.title}
                      </span>
                      <span className="text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-black dark:text-[#FFCC00]">
                        {count} คน
                      </span>
                    </div>
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400 mt-1.5 leading-relaxed">
                      {box.scope}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3">
              <p className="text-[11px] font-semibold text-black dark:text-white mb-2">
                เกณฑ์ผู้มีอำนาจอนุมัติตามมูลค่า (Approval Authority Tiers)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {APPROVAL_AUTHORITY_TIERS.map((tier) => (
                  <div
                    key={tier.key}
                    className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 text-xs flex flex-col justify-between"
                  >
                    <span className="font-semibold text-black dark:text-white">
                      {tier.title}
                    </span>
                    <span className="text-[11px] font-medium text-amber-800 dark:text-[#FFCC00] mt-0.5">
                      {tier.budgetLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                  <th className="py-3 px-4">ชื่อผู้ใช้งาน / ตำแหน่ง</th>
                  <th className="py-3 px-4">อีเมลองค์กร / บัญชี</th>
                  <th className="py-3 px-4">บทบาทสิทธิ์ &amp; ระดับอนุมัติ</th>
                  <th className="py-3 px-4 min-w-[290px]">สาขาที่ดูแล (เพิ่ม / ลบได้)</th>
                  <th className="py-3 px-4 whitespace-nowrap">เข้าสู่ระบบล่าสุด</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">จำนวนครั้ง</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {allUsers
                  .filter((u) => rbacRoleFilter === 'ALL' || u.role === rbacRoleFilter)
                  .map((u) => {
                    const busy = savingUserUid === u.uid;
                    const matchedStaff =
                      staffDirectory.find(
                        (s) => s.email && s.email === u.email.trim().toLowerCase()
                      ) || findCsvStaffByEmail(u.email);

                    const currentBranches: string[] =
                      u.assignedBranchIds && u.assignedBranchIds.length > 0
                        ? u.assignedBranchIds
                        : u.branchId
                        ? [u.branchId]
                        : [];

                    const canApplyCsvSuggestion =
                      Boolean(matchedStaff) &&
                      u.role !== 'admin' &&
                      (u.branchId !== matchedStaff!.branchId ||
                        u.role !== matchedStaff!.suggestedRole ||
                        u.employeeCode !== matchedStaff!.employeeCode);

                    const activeBranches = branches.filter((b) => b.isActive);
                    const availableSingleBranches = activeBranches.filter(
                      (b) => !currentBranches.includes(b.id)
                    );
                    const pendingSelection = pendingAddBranchByUid[u.uid] || '';

                    const handleAddBranchChoice = (choice: string) => {
                      if (!choice) return;
                      let nextList: string[];
                      if (choice === 'ALL') {
                        nextList = ['ALL'];
                      } else if (choice.startsWith('REGION:')) {
                        const regionKey = choice.slice('REGION:'.length);
                        const regionIds = activeBranches
                          .filter((b) => (b.region || '') === regionKey)
                          .map((b) => b.id);
                        const base = currentBranches.filter((id) => id !== 'ALL');
                        nextList = Array.from(new Set([...base, ...regionIds])).slice(0, 50);
                      } else {
                        const base = currentBranches.filter((id) => id !== 'ALL');
                        nextList = Array.from(new Set([...base, choice])).slice(0, 50);
                      }
                      setPendingAddBranchByUid((prev) => ({ ...prev, [u.uid]: '' }));
                      void handleUserRoleUpdate(u, u.role, nextList[0] || '', {
                        assignedBranchIds: nextList,
                        approvalTier: u.approvalTier || '',
                      });
                    };

                    const handleRemoveBranch = (branchIdToRemove: string) => {
                      const nextList = currentBranches.filter((id) => id !== branchIdToRemove);
                      void handleUserRoleUpdate(u, u.role, nextList[0] || '', {
                        assignedBranchIds: nextList,
                        approvalTier: u.approvalTier || '',
                      });
                    };

                    return (
                      <tr key={u.uid} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 align-top">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-medium text-black dark:text-white">
                            {u.displayName}
                            {u.uid === userProfile.uid && (
                              <span className="text-xs text-[#696969] dark:text-neutral-400 font-normal">
                                {' '}
                                (คุณ)
                              </span>
                            )}
                          </p>
                          {(u.employeeCode || matchedStaff) && (
                            <p className="text-[11px] text-[#696969] dark:text-neutral-400 font-mono">
                              รหัส {u.employeeCode || matchedStaff?.employeeCode} ·{' '}
                              {u.position || matchedStaff?.position}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 font-mono">
                          <p>{u.email}</p>
                          {canApplyCsvSuggestion && matchedStaff && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleUserRoleUpdate(
                                  u,
                                  matchedStaff.suggestedRole,
                                  matchedStaff.branchId,
                                  {
                                    displayName: matchedStaff.nameTh,
                                    employeeCode: matchedStaff.employeeCode,
                                    salesCode: matchedStaff.salesCode,
                                    position: matchedStaff.position,
                                    costCenter: matchedStaff.costCenter,
                                    region: matchedStaff.region,
                                    assignedBranchIds: [matchedStaff.branchId],
                                  }
                                )
                              }
                              className="mt-1 text-[11px] font-sans font-medium text-black dark:text-[#FFCC00] underline cursor-pointer"
                            >
                              ใช้สิทธิ์ตาม CSV ({ROLE_META[matchedStaff.suggestedRole].label} ·{' '}
                              {matchedStaff.costCenter})
                            </button>
                          )}
                        </td>
                        <td className="py-3 px-4 space-y-2">
                          <select
                            aria-label={`บทบาทของ ${u.displayName}`}
                            value={u.role}
                            disabled={busy}
                            onChange={(e) => {
                              const nextRole = e.target.value as UserRole;
                              const nextBranches =
                                (nextRole === 'parts_sa' ||
                                  nextRole === 'hr' ||
                                  nextRole === 'viewer' ||
                                  nextRole === 'hq_finance') &&
                                currentBranches.length === 0
                                  ? ['ALL']
                                  : currentBranches;
                              void handleUserRoleUpdate(u, nextRole, nextBranches[0] || '', {
                                assignedBranchIds: nextBranches,
                                approvalTier:
                                  nextRole === 'salesperson' || nextRole === 'viewer'
                                    ? ''
                                    : u.approvalTier || '',
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                          >
                            <option value="hr">HR (ฝ่ายบุคคล)</option>
                            <option value="parts_sa">Parts MKT SA</option>
                            <option value="viewer">ผู้บริหาร / ผู้ติดตาม</option>
                            <option value="admin">ผู้ดูแลระบบ</option>
                            <option value="salesperson">พนักงานขาย (Legacy)</option>
                            <option value="supervisor">RM (Legacy)</option>
                            <option value="hq_finance">SA Admin (Legacy)</option>
                          </select>

                          {(u.role === 'hq_finance' || u.role === 'admin' || u.role === 'supervisor') && (
                            <select
                              aria-label={`ระดับผู้อนุมัติของ ${u.displayName}`}
                              value={u.approvalTier || ''}
                              disabled={busy}
                              onChange={(e) =>
                                void handleUserRoleUpdate(u, u.role, currentBranches[0] || '', {
                                  assignedBranchIds: currentBranches,
                                  approvalTier: e.target.value as ApprovalTierKey,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-[11px] border border-neutral-200 dark:border-neutral-700 rounded-lg bg-[#FAFAFA] dark:bg-neutral-900 text-black dark:text-neutral-200 focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                            >
                              <option value="">SA Admin (ไม่จำกัดวงเงิน)</option>
                              {APPROVAL_AUTHORITY_TIERS.map((tier) => (
                                <option key={tier.key} value={tier.key}>
                                  {tier.title} ({tier.budgetLabel})
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="py-3 px-4 space-y-2">
                          {/* Assigned Branch Chips with Remove button */}
                          <div className="flex flex-wrap gap-1.5">
                            {currentBranches.length === 0 ? (
                              <span className="text-[11px] text-[#696969] dark:text-neutral-500">
                                ยังไม่ได้ระบุสาขา
                              </span>
                            ) : (
                              currentBranches.map((bId) => {
                                const branchObj = branches.find((b) => b.id === bId);
                                const chipLabel =
                                  bId === 'ALL'
                                    ? 'ทุกสาขา (ALL)'
                                    : branchObj
                                    ? `${branchObj.code} - ${branchObj.name}`
                                    : bId;
                                return (
                                  <span
                                    key={bId}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#FAFAFA] dark:bg-neutral-800 text-[11px] font-medium text-black dark:text-white"
                                  >
                                    <span>{chipLabel}</span>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleRemoveBranch(bId)}
                                      title={`ลบสาขา ${chipLabel}`}
                                      aria-label={`ลบสาขา ${chipLabel}`}
                                      className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/50 text-[#696969] hover:text-red-700 dark:hover:text-red-400 cursor-pointer disabled:opacity-50"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                );
                              })
                            )}
                          </div>

                          {/* Add Branch / Region Control */}
                          {!currentBranches.includes('ALL') && (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={`เลือกสาขาเพิ่มให้ ${u.displayName}`}
                                value={pendingSelection}
                                disabled={busy}
                                onChange={(e) =>
                                  setPendingAddBranchByUid((prev) => ({
                                    ...prev,
                                    [u.uid]: e.target.value,
                                  }))
                                }
                                className="flex-1 min-w-[160px] px-2 py-1 text-[11px] border border-neutral-300 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                              >
                                <option value="">+ เลือกสาขา หรือภาคที่จะเพิ่ม...</option>
                                <option value="ALL">ทุกสาขา (ALL · ส่วนกลาง/ดูทั้งหมด)</option>
                                {METRO_REGIONS.map((reg) => {
                                  const regCount = activeBranches.filter(
                                    (b) => (b.region || '') === reg
                                  ).length;
                                  if (regCount === 0) return null;
                                  return (
                                    <option key={`reg-${reg}`} value={`REGION:${reg}`}>
                                      เพิ่มทั้งภาค: {reg} ({regCount} สาขา)
                                    </option>
                                  );
                                })}
                                {availableSingleBranches.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.code} - {b.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busy || !pendingSelection}
                                onClick={() => handleAddBranchChoice(pendingSelection)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-[11px] font-semibold rounded-md cursor-pointer disabled:opacity-40 whitespace-nowrap"
                              >
                                <Plus className="w-3 h-3" />
                                <span>เพิ่มสาขา</span>
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 tabular-nums whitespace-nowrap">
                          {u.lastLoginAt ? formatThaiDateTime(u.lastLoginAt) : '-'}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-black dark:text-white tabular-nums text-right whitespace-nowrap">
                          {u.loginCount ?? 0}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Section 5: Login Audit History */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-black dark:text-[#FFCC00]" />
            <div>
              <h2 className="text-base font-semibold text-black dark:text-white">
                {isAdmin ||
                userProfile.role === 'parts_sa' ||
                userProfile.role === 'hr' ||
                userProfile.role === 'hq_finance'
                  ? 'ประวัติการเข้าสู่ระบบผู้ใช้งาน (Login Audit Log)'
                  : 'ประวัติการเข้าสู่ระบบของคุณ'}
              </h2>
              <p className="text-xs text-[#696969] dark:text-neutral-400">
                ระบบบันทึกอีเมลองค์กร วัน-เวลา บทบาท และสาขาทุกครั้งที่มีการเข้าสู่ระบบ
              </p>
            </div>
          </div>

          {(isAdmin ||
            userProfile.role === 'parts_sa' ||
            userProfile.role === 'hr' ||
            userProfile.role === 'hq_finance') && (
            <button
              type="button"
              disabled={loginLogs.length === 0}
              onClick={() =>
                exportLoginLogsToCSV(loginLogs, branches, 'METRO-CAT-Login-Logs')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-black dark:border-neutral-600 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-black dark:text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel ({loginLogs.length})</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-800 text-xs font-medium text-[#696969] dark:text-neutral-400">
                <th className="py-3 px-4 whitespace-nowrap">วัน-เวลาที่เข้าสู่ระบบ</th>
                <th className="py-3 px-4 whitespace-nowrap">ชื่อผู้ใช้งาน</th>
                <th className="py-3 px-4 whitespace-nowrap">อีเมลองค์กร / บัญชี</th>
                <th className="py-3 px-4 whitespace-nowrap">บทบาท</th>
                <th className="py-3 px-4 whitespace-nowrap">สาขา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {loginLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs text-[#696969] dark:text-neutral-400">
                    ยังไม่มีบันทึกการเข้าสู่ระบบ
                  </td>
                </tr>
              ) : (
                loginLogs.map((log) => {
                  const branchObj = branches.find((b) => b.id === log.branchId);
                  return (
                    <tr key={log.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-4 text-xs text-black dark:text-white tabular-nums whitespace-nowrap">
                        {formatThaiDateTime(log.loginAt)}
                      </td>
                      <td className="py-3 px-4 text-sm font-medium text-black dark:text-white whitespace-nowrap">
                        {log.displayName}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 font-mono whitespace-nowrap">
                        {log.email}
                      </td>
                      <td className="py-3 px-4 text-xs text-black dark:text-neutral-200 whitespace-nowrap">
                        {ROLE_META[log.role]?.label || log.role}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#696969] dark:text-neutral-400 whitespace-nowrap">
                        {log.branchId === 'ALL'
                          ? 'ทุกสาขา'
                          : branchObj
                          ? `${branchObj.code} · ${branchObj.name}`
                          : 'ยังไม่ระบุสาขา'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
