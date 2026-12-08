import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Loader2,
  LogOut,
  Moon,
  Settings,
  Sun,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useTheme } from '../context/ThemeContext';
import { updateOwnAvatar, updateOwnBranchOrName } from '../services/expenseService';
import { ROLE_META, UserRole } from '../types/expense';
import { formatThaiDateTime } from '../utils/format';
import { compressAvatarImage } from '../utils/imageCompress';
import { PWAInstallButton } from './PWAInstallButton';
import { SignaturePad } from './SignaturePad';

interface TopRightUserMenuProps {
  onOpenSettings: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function TopRightUserMenu({
  onOpenSettings,
  onSuccess,
  onError,
}: TopRightUserMenuProps) {
  const { userProfile, activeViewRole, setActiveViewRole, branches, signOutUser, previewMode } =
    useFirebase();
  const { isDark, toggleTheme } = useTheme();

  const [menuOpen, setMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [uploadingQuickAvatar, setUploadingQuickAvatar] = useState(false);

  // Profile modal edit states
  const [editName, setEditName] = useState(userProfile?.displayName || '');
  const [editBranchId, setEditBranchId] = useState(userProfile?.branchId || '');
  const [editAvatar, setEditAvatar] = useState(userProfile?.avatarDataUrl || '');
  const [editSignature, setEditSignature] = useState(userProfile?.signatureDataUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const quickFileInputRef = useRef<HTMLInputElement>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!userProfile) return;
    setEditName(userProfile.displayName || '');
    setEditBranchId(userProfile.branchId || '');
    setEditAvatar(userProfile.avatarDataUrl || '');
    setEditSignature(userProfile.signatureDataUrl || '');
  }, [
    userProfile?.uid,
    userProfile?.displayName,
    userProfile?.branchId,
    userProfile?.avatarDataUrl,
    userProfile?.signatureDataUrl,
  ]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const branchSummaryLabel = useMemo(() => {
    if (!userProfile) return '-';
    if (userProfile.branchId === 'ALL' || userProfile.assignedBranchIds?.includes('ALL')) {
      return 'ทุกสาขา';
    }
    const assigned =
      userProfile.assignedBranchIds && userProfile.assignedBranchIds.length > 0
        ? userProfile.assignedBranchIds
        : userProfile.branchId
        ? [userProfile.branchId]
        : [];
    if (assigned.length === 0) return 'ยังไม่ระบุสาขา';
    if (assigned.length > 1) return `${assigned.length} สาขา`;
    const matched = branches.find((b) => b.id === assigned[0]);
    return matched ? `${matched.code} - ${matched.name}` : assigned[0];
  }, [userProfile, branches]);

  if (!userProfile) return null;

  const initials = getInitials(userProfile.displayName);

  const handleQuickAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (previewMode) {
      onError('กำลังอยู่ในโหมดดูตัวอย่าง (Preview) — กรุณาเข้าสู่ระบบเพื่อบันทึกรูปโปรไฟล์');
      return;
    }
    setUploadingQuickAvatar(true);
    try {
      const dataUrl = await compressAvatarImage(file);
      await updateOwnAvatar(userProfile.uid, dataUrl);
      setEditAvatar(dataUrl);
      onSuccess('อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปโปรไฟล์ได้');
    } finally {
      setUploadingQuickAvatar(false);
    }
  };

  const handleModalAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingQuickAvatar(true);
    try {
      const dataUrl = await compressAvatarImage(file);
      setEditAvatar(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์รูปโปรไฟล์ได้');
    } finally {
      setUploadingQuickAvatar(false);
    }
  };

  const handleOpenProfileModal = () => {
    setEditName(userProfile.displayName || '');
    setEditBranchId(userProfile.branchId || '');
    setEditAvatar(userProfile.avatarDataUrl || '');
    setEditSignature(userProfile.signatureDataUrl || '');
    setMenuOpen(false);
    setProfileModalOpen(true);
  };

  const handleSaveProfileModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) {
      onError('กำลังอยู่ในโหมดดูตัวอย่าง (Preview) — กรุณาเข้าสู่ระบบเพื่อบันทึกโปรไฟล์');
      return;
    }
    if (!editName.trim()) {
      onError('กรุณากรอกชื่อ-นามสกุลที่แสดง');
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnBranchOrName({
        uid: userProfile.uid,
        role: userProfile.role,
        displayName: editName,
        branchId: editBranchId,
        avatarDataUrl: editAvatar,
        signatureDataUrl: editSignature,
      });
      onSuccess('บันทึกข้อมูลโปรไฟล์ รูปประจำตัว และลายเซ็นเรียบร้อยแล้ว');
      setProfileModalOpen(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกโปรไฟล์ได้');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <>
      <div className="relative" ref={containerRef}>
        <input
          ref={quickFileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          onChange={handleQuickAvatarChange}
          className="sr-only"
          aria-label="อัปโหลดรูปโปรไฟล์"
        />

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="เมนูผู้ใช้งาน"
          className="inline-flex items-center gap-2 pl-1 pr-2 py-1 rounded-full border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-black dark:hover:border-[#FFCC00] transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-full overflow-hidden bg-[#FFCC00] text-black font-bold text-xs flex items-center justify-center shrink-0">
            {userProfile.avatarDataUrl ? (
              <img
                src={userProfile.avatarDataUrl}
                alt={userProfile.displayName}
                className="w-full h-full object-cover"
              />
            ) : (
              initials
            )}
          </span>
          <span className="hidden xl:block text-xs font-semibold text-black dark:text-white max-w-[140px] truncate">
            {userProfile.displayName}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[#696969] dark:text-neutral-400 transition-transform ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-[300px] sm:w-[320px] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-2xl z-50 overflow-hidden"
          >
            {/* User Identity Header */}
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
              <div className="flex items-center gap-3">
                <div className="relative shrink-0">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#FFCC00] text-black font-bold text-sm flex items-center justify-center border border-neutral-300 dark:border-neutral-700">
                    {userProfile.avatarDataUrl ? (
                      <img
                        src={userProfile.avatarDataUrl}
                        alt={userProfile.displayName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      initials
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={uploadingQuickAvatar}
                    onClick={() => quickFileInputRef.current?.click()}
                    title="เปลี่ยนรูปโปรไฟล์"
                    aria-label="เปลี่ยนรูปโปรไฟล์"
                    className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-black dark:bg-[#FFCC00] text-white dark:text-black flex items-center justify-center border-2 border-white dark:border-neutral-900 cursor-pointer hover:scale-105 transition-transform disabled:opacity-60"
                  >
                    {uploadingQuickAvatar ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Camera className="w-3 h-3" />
                    )}
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-black dark:text-white truncate">
                    {userProfile.displayName}
                  </p>
                  <p className="text-[11px] font-mono text-[#696969] dark:text-neutral-400 truncate">
                    {userProfile.email}
                  </p>
                  <p className="text-[11px] font-medium text-amber-800 dark:text-[#FFCC00] truncate mt-0.5">
                    {ROLE_META[activeViewRole].label} · {branchSummaryLabel}
                  </p>
                </div>
              </div>

              {userProfile.lastLoginAt && (
                <p className="text-[10px] text-[#696969] dark:text-neutral-500 mt-2.5 tabular-nums">
                  เข้าสู่ระบบล่าสุด: {formatThaiDateTime(userProfile.lastLoginAt)}
                </p>
              )}
            </div>

            {/* Admin Role View Switcher (moved from left sidebar) */}
            {userProfile.role === 'admin' && (
              <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
                <label
                  htmlFor="topbar-role-preview-select"
                  className="block text-[11px] font-medium text-[#696969] dark:text-neutral-400 mb-1.5"
                >
                  สลับมุมมองบทบาท (สำหรับผู้ดูแล)
                </label>
                <select
                  id="topbar-role-preview-select"
                  value={activeViewRole}
                  onChange={(e) => setActiveViewRole(e.target.value as UserRole)}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#FAFAFA] dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] cursor-pointer"
                >
                  <option value="admin">ผู้ดูแลระบบ (ดูทั้งหมด)</option>
                  <option value="hr">มุมมอง: HR (ฝ่ายบุคคล)</option>
                  <option value="parts_sa">มุมมอง: Parts MKT SA</option>
                  <option value="viewer">มุมมอง: ผู้บริหาร / ผู้ติดตาม</option>
                </select>
              </div>
            )}

            {/* Menu Actions */}
            <div className="p-1.5 space-y-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={handleOpenProfileModal}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-black dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
              >
                <UserIcon className="w-4 h-4 text-[#696969] dark:text-neutral-400 shrink-0" />
                <span>โปรไฟล์ &amp; รูปประจำตัว</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-black dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
              >
                <Settings className="w-4 h-4 text-[#696969] dark:text-neutral-400 shrink-0" />
                <span>ตั้งค่าสาขาและสิทธิ์ (RBAC)</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={toggleTheme}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-black dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
              >
                <span className="flex items-center gap-3">
                  {isDark ? (
                    <Sun className="w-4 h-4 text-[#FFCC00] shrink-0" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#696969] shrink-0" />
                  )}
                  <span>{isDark ? 'โหมดสว่าง (Light mode)' : 'โหมดมืด (Dark mode)'}</span>
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[#696969] dark:text-neutral-400">
                  {isDark ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="px-1.5 pt-1">
                <PWAInstallButton variant="compact" />
              </div>
            </div>

            <div className="p-1.5 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void signOutUser();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer text-left"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{previewMode ? 'ออกจากโหมดตัวอย่าง / เข้าสู่ระบบ' : 'ออกจากระบบ (Logout)'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Profile & Avatar Upload Modal */}
      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="แก้ไขโปรไฟล์และรูปประจำตัว"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-black dark:text-white">
                  ข้อมูลโปรไฟล์ &amp; รูปประจำตัว
                </h2>
                <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                  ข้อมูลและรูปโปรไฟล์จะถูกบันทึกไว้ในระบบ แม้กดออกจากระบบ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                aria-label="ปิดหน้าต่างโปรไฟล์"
                className="p-2 rounded-lg text-[#696969] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfileModal} className="p-6 space-y-5 overflow-y-auto">
              {/* Avatar Upload Block */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950/60">
                <div className="w-20 h-20 rounded-full overflow-hidden bg-[#FFCC00] text-black font-bold text-xl flex items-center justify-center border-2 border-neutral-300 dark:border-neutral-700 shrink-0 mx-auto sm:mx-0">
                  {editAvatar ? (
                    <img src={editAvatar} alt={editName} className="w-full h-full object-cover" />
                  ) : (
                    getInitials(editName || userProfile.displayName)
                  )}
                </div>

                <div className="flex-1 text-center sm:text-left space-y-2">
                  <div>
                    <p className="text-sm font-semibold text-black dark:text-white">
                      รูปโปรไฟล์ผู้ใช้งาน
                    </p>
                    <p className="text-[11px] text-[#696969] dark:text-neutral-400">
                      รองรับ JPG, PNG, WebP (ระบบครอปสี่เหลี่ยมจัตุรัสและบีบอัดให้อัตโนมัติ)
                    </p>
                  </div>
                  <input
                    ref={modalFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/*"
                    onChange={handleModalAvatarChange}
                    className="sr-only"
                  />
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      disabled={uploadingQuickAvatar}
                      onClick={() => modalFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {uploadingQuickAvatar ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" />
                      )}
                      <span>{editAvatar ? 'เปลี่ยนรูปโปรไฟล์' : 'เพิ่มรูปโปรไฟล์'}</span>
                    </button>
                    {editAvatar && (
                      <button
                        type="button"
                        onClick={() => setEditAvatar('')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 text-xs font-medium text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบรูป</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#696969] dark:text-neutral-400 mb-1">
                    ชื่อ-นามสกุลที่แสดง *
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#696969] dark:text-neutral-400 mb-1">
                    สาขาประจำ{' '}
                    {userProfile.role !== 'hr' &&
                      userProfile.role !== 'salesperson' &&
                      userProfile.role !== 'admin' &&
                      '(กำหนดโดย Admin)'}
                  </label>
                  <select
                    value={editBranchId}
                    disabled={
                      userProfile.role !== 'hr' &&
                      userProfile.role !== 'salesperson' &&
                      userProfile.role !== 'admin'
                    }
                    onChange={(e) => setEditBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-800 text-black dark:text-white focus:outline-none focus:border-black dark:focus:border-[#FFCC00] disabled:bg-neutral-100 dark:disabled:bg-neutral-800/60"
                  >
                    <option value="">-- ยังไม่ระบุสาขา --</option>
                    {(userProfile.role === 'admin' || userProfile.branchId === 'ALL') && (
                      <option value="ALL">ทุกสาขา (ALL)</option>
                    )}
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} · {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <SignaturePad
                compact
                value={editSignature}
                onChange={setEditSignature}
                label="ลายเซ็นอิเล็กทรอนิกส์ประจำตัว"
                helperText="วาดหรือวางรูป JPG ลายเซ็น (ระบบลบพื้นหลังให้อัตโนมัติ)"
              />

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium border border-neutral-300 dark:border-neutral-700 rounded-lg text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>บันทึกโปรไฟล์</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
