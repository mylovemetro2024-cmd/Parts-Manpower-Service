import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  Bell,
  Building2,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  Moon,
  PenTool,
  ShieldCheck,
  Sun,
  UserCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useTheme } from '../context/ThemeContext';
import {
  findCsvStaffByEmail,
  findCsvStaffByEmployeeCode,
} from '../data/metroCatMasterData';
import {
  COMPANY_EMAIL_DOMAIN,
  isCompanyEmailAllowed,
  isStrictCompanyEmail,
  VALIDATION_LIMITS,
} from '../types/expense';
import { PWAInstallButton } from './PWAInstallButton';
import { SignaturePad } from './SignaturePad';

type AuthMode = 'login' | 'register' | 'reset';

export function LoginScreen() {
  const {
    authError,
    clearAuthError,
    enterPreviewMode,
    signInWithGoogle,
    registerWithCompanyEmail,
    signInWithCompanyEmail,
    sendCompanyPasswordReset,
  } = useFirebase();
  const { isDark, toggleTheme } = useTheme();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegSignature, setShowRegSignature] = useState(false);
  const [regSignatureDataUrl, setRegSignatureDataUrl] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const isInAppBrowser = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    return /\b(Line|FBAN|FBAV|FBIOS|Messenger|Instagram|MicroMessenger)\b/i.test(
      navigator.userAgent
    );
  }, []);

  const handleCopyAppUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 3000);
    } catch {
      setInfoMessage(`กรุณาคัดลอกลิงก์นี้ไปเปิดใน Safari หรือ Chrome: ${window.location.href}`);
    }
  };

  const matchedCsvStaff = useMemo(
    () => findCsvStaffByEmail(email) || findCsvStaffByEmployeeCode(employeeCode),
    [email, employeeCode]
  );
  const visibleError = error || authError;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    clearAuthError();
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    setInfoMessage(null);
    clearAuthError();
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCompanyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    if (!isCompanyEmailAllowed(cleanEmail)) {
      setError(`อนุญาตเฉพาะอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) เท่านั้น`);
      return;
    }
    if (!password) {
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }

    setLoading(true);
    try {
      await signInWithCompanyEmail({ email: cleanEmail, password });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    const cleanEmpCode = employeeCode.trim().toUpperCase();
    if (!isStrictCompanyEmail(cleanEmail)) {
      setError(`กรุณาใช้อีเมลบริษัทที่ลงท้ายด้วย ${COMPANY_EMAIL_DOMAIN} ในการลงทะเบียนเท่านั้น`);
      return;
    }
    if (!cleanEmpCode) {
      setError('กรุณากรอกรหัสพนักงาน');
      return;
    }
    if (
      cleanEmpCode.length > VALIDATION_LIMITS.EMPLOYEE_CODE_MAX ||
      !/^[a-zA-Z0-9_-]+$/.test(cleanEmpCode)
    ) {
      setError(
        `รหัสพนักงานต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีดกลาง (- / _) ไม่เกิน ${VALIDATION_LIMITS.EMPLOYEE_CODE_MAX} ตัวอักษร`
      );
      return;
    }
    const resolvedName = (displayName.trim() || matchedCsvStaff?.nameTh || '').trim();
    if (resolvedName.length < 2) {
      setError('กรุณาระบุชื่อ-นามสกุลอย่างน้อย 2 ตัวอักษร');
      return;
    }
    if (password.length < 6) {
      setError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (password !== confirmPassword) {
      setError('รหัสผ่านและการยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setLoading(true);
    try {
      await registerWithCompanyEmail({
        email: cleanEmail,
        password,
        employeeCode: cleanEmpCode,
        displayName: resolvedName,
        signatureDataUrl: regSignatureDataUrl,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถลงทะเบียนได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    if (!isCompanyEmailAllowed(cleanEmail)) {
      setError(`กรุณากรอกอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) ที่ลงทะเบียนไว้`);
      return;
    }

    setLoading(true);
    try {
      await sendCompanyPasswordReset(cleanEmail);
      setInfoMessage(`ส่งลิงก์ตั้งรหัสผ่านใหม่ไปยัง ${cleanEmail} แล้ว กรุณาตรวจสอบกล่องจดหมายของคุณ`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถส่งอีเมลรีเซ็ตรหัสผ่านได้'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-white dark:bg-neutral-950 flex flex-col justify-between transition-colors">
      <header className="border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 lg:px-12 py-3.5 sm:py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {!logoError ? (
            <div className="inline-block dark:bg-white dark:px-2 dark:py-1 dark:rounded-md">
              <img
                src="/assets/aistudio/Metro_Logo__fce8548f.jpg"
                alt="METRO CAT"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-9 w-auto object-contain"
              />
            </div>
          ) : (
            <div className="inline-flex items-center bg-[#FFCC00] text-black font-bold px-3 py-1.5 text-sm tracking-tight rounded">
              METRO | CAT
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={enterPreviewMode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span>ดูตัวอย่างระบบ (Preview)</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 text-xs font-medium text-black dark:text-neutral-100 hover:border-black dark:hover:border-[#FFCC00] transition-colors cursor-pointer whitespace-nowrap"
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#FFCC00]" />
                <span className="hidden sm:inline">โหมดสว่าง</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">โหมดมืด</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          <div className="lg:col-span-5 flex items-center justify-center">
            <div className="w-full max-w-sm lg:max-w-full rounded-2xl overflow-hidden border border-neutral-800 shadow-xl bg-neutral-950 text-white">
              <div className="h-1.5 bg-[#FFCC00]" />
              <div className="p-6 sm:p-7 space-y-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center bg-[#FFCC00] text-black font-extrabold px-2.5 py-1 text-xs tracking-tight rounded">
                    METRO | CAT
                  </div>
                  <span className="text-[11px] font-mono font-semibold tracking-wider text-[#FFCC00] uppercase">
                    HR ↔ Parts MKT SA
                  </span>
                </div>

                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-white">
                    Parts Salesman
                    <span className="block text-[#FFCC00]">Lifecycle Hub</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-300 mt-2 leading-relaxed">
                    แพลตฟอร์มกลางประสานงาน HR และ Parts MKT SA สำหรับจัดการพนักงานขายอะไหล่ รหัสขาย 3 หลัก และสิทธิ์ระบบงานทั้งหมด
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/90 border border-neutral-800">
                    <div className="w-8 h-8 rounded-lg bg-[#FFCC00]/15 text-[#FFCC00] flex items-center justify-center shrink-0 mt-0.5">
                      <UserPlus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">พนักงานใหม่ &amp; รันรหัสขาย 3 หลัก</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        รันรหัสขาย 3 หลักอัตโนมัติพร้อมเช็กซ้ำจากฐาน SLMN
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/90 border border-neutral-800">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                      <ArrowLeftRight className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">โอนย้ายสาขา &amp; ปรับตำแหน่ง</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        อัปเดต Cost Center, Email, ERP/DMS และ CRM เป็นระบบเดียว
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/90 border border-neutral-800">
                    <div className="w-8 h-8 rounded-lg bg-red-500/15 text-red-400 flex items-center justify-center shrink-0 mt-0.5">
                      <UserMinus className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">แจ้งลาออก &amp; ปิดสิทธิ์อัตโนมัติ</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        ปิดรหัสขายและอัปเดตทำเนียบพนักงานกลางทันทีเมื่อ SA ปิดงาน
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 p-3 rounded-xl bg-neutral-900/90 border border-neutral-800">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">Dashboard &amp; SLA Alert Real-Time</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        แจ้งเตือนงานด่วน เกินกำหนด SLA และประวัติตรวจสอบย้อนหลัง
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-800 grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-neutral-900/60">
                    <div className="text-sm font-bold text-[#FFCC00] font-mono tabular-nums">35</div>
                    <div className="text-[10px] text-neutral-400">สาขา / CC</div>
                  </div>
                  <div className="p-2 rounded-lg bg-neutral-900/60">
                    <div className="text-sm font-bold text-white font-mono tabular-nums flex items-center justify-center gap-1">
                      <Hash className="w-3 h-3 text-[#FFCC00]" />
                      <span>3-Digit</span>
                    </div>
                    <div className="text-[10px] text-neutral-400">Auto SLMN</div>
                  </div>
                  <div className="p-2 rounded-lg bg-neutral-900/60">
                    <div className="text-sm font-bold text-emerald-400 font-mono tabular-nums flex items-center justify-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Sync</span>
                    </div>
                    <div className="text-[10px] text-neutral-400">HR ↔ SA</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 flex items-center">
            <div className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-8 bg-[#FAFAFA] dark:bg-neutral-900">
                  {isInAppBrowser && (
                    <div className="mb-4 p-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-950 dark:text-amber-200 space-y-2">
                      <div className="flex items-start gap-2">
                        <ExternalLink className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                        <p className="leading-relaxed">
                          คุณกำลังเปิดหน้านี้ผ่านเบราว์เซอร์ภายในแอป (เช่น LINE / Messenger) หากล็อกอิน Google หรือถ่ายรูปแนบใบเสร็จไม่ได้ แนะนำให้กดปุ่ม <strong>⋮ / แชร์</strong> แล้วเลือก <strong>&ldquo;เปิดใน Safari / Chrome&rdquo;</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyAppUrl()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md bg-white dark:bg-neutral-800 border border-amber-300 dark:border-amber-700 text-black dark:text-white font-medium text-xs cursor-pointer"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>คัดลอกลิงก์แล้ว นำไปวางใน Safari / Chrome ได้เลย</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>คัดลอกลิงก์เพื่อเปิดใน Safari / Chrome</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Mode Switcher Tabs: Login vs Register */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-neutral-200/80 dark:bg-neutral-800 mb-5">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2.5 min-h-[44px] rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'login' || mode === 'reset'
                          ? 'bg-white dark:bg-neutral-900 text-black dark:text-white shadow-xs'
                          : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>เข้าสู่ระบบ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className={`flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2.5 min-h-[44px] rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'register'
                          ? 'bg-[#FFCC00] text-black shadow-xs'
                          : 'text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>ลงทะเบียนเข้าใช้งาน</span>
                    </button>
                  </div>

                  <div className="mb-4">
                    <h2 className="text-lg font-bold text-black dark:text-white">
                      {mode === 'register'
                        ? 'ลงทะเบียนใช้งานด้วยอีเมลบริษัท'
                        : mode === 'reset'
                        ? 'ตั้งรหัสผ่านใหม่'
                        : 'เข้าสู่ระบบด้วยอีเมลบริษัท'}
                    </h2>
                    <p className="text-xs text-[#696969] dark:text-neutral-400 mt-0.5">
                      {mode === 'register'
                        ? `ลงทะเบียนด้วยอีเมล ${COMPANY_EMAIL_DOMAIN} และรหัสพนักงาน เพื่อเข้าใช้งานระบบได้ทันที`
                        : mode === 'reset'
                        ? `ระบุอีเมล ${COMPANY_EMAIL_DOMAIN} เพื่อรับลิงก์สำหรับตั้งรหัสผ่านใหม่`
                        : `รองรับเฉพาะบัญชีพนักงานภายใต้โดเมน ${COMPANY_EMAIL_DOMAIN}`}
                    </p>
                  </div>

                  {visibleError && (
                    <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300">
                      {visibleError}
                    </div>
                  )}

                  {infoMessage && (
                    <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300">
                      {infoMessage}
                    </div>
                  )}

                  {mode === 'register' && (
                    <form onSubmit={handleRegister} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                          อีเมลบริษัท ({COMPANY_EMAIL_DOMAIN}) *
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="name@metrocat.com"
                            value={email}
                            onChange={(e) => {
                              const nextEmail = e.target.value;
                              setEmail(nextEmail);
                              const match = findCsvStaffByEmail(nextEmail);
                              if (match) {
                                if (!employeeCode.trim()) {
                                  setEmployeeCode(match.employeeCode);
                                }
                                if (!displayName.trim()) {
                                  setDisplayName(match.nameTh);
                                }
                              }
                            }}
                            className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                        </div>
                        {email.includes('@') && !isStrictCompanyEmail(email) && (
                          <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                            ต้องใช้อีเมลที่ลงท้ายด้วย {COMPANY_EMAIL_DOMAIN} เท่านั้น
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                            รหัสพนักงาน *
                          </label>
                          <div className="relative">
                            <BadgeCheck className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              required
                              maxLength={VALIDATION_LIMITS.EMPLOYEE_CODE_MAX}
                              placeholder="เช่น 92100"
                              value={employeeCode}
                              onChange={(e) => {
                                const nextCode = e.target.value;
                                setEmployeeCode(nextCode);
                                const match = findCsvStaffByEmployeeCode(nextCode);
                                if (match && !displayName.trim()) {
                                  setDisplayName(match.nameTh);
                                }
                              }}
                              className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-7">
                          <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                            ชื่อ-นามสกุล *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={VALIDATION_LIMITS.DISPLAY_NAME_MAX}
                            placeholder="เช่น สมชาย ใจดี"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                        </div>
                      </div>

                      {matchedCsvStaff && (
                        <div className="p-3 rounded-lg border border-black/15 dark:border-[#FFCC00]/40 bg-[#FFCC00]/15 dark:bg-[#FFCC00]/10 text-xs space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-black dark:text-[#FFCC00]">
                            <UserCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>พบข้อมูลในทำเนียบพนักงาน METRO | CAT</span>
                          </div>
                          <p className="text-black dark:text-neutral-100">
                            {matchedCsvStaff.nameTh} · รหัส {matchedCsvStaff.employeeCode}
                            {matchedCsvStaff.salesCode ? ` (S${matchedCsvStaff.salesCode})` : ''}
                          </p>
                          <p className="text-[#696969] dark:text-neutral-300 flex items-center gap-1">
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span>
                              {matchedCsvStaff.position} · {matchedCsvStaff.costCenter} ({matchedCsvStaff.branchName})
                            </span>
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                            รหัสผ่าน (อย่างน้อย 6 ตัว) *
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              placeholder="••••••"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="w-full pl-9 pr-9 py-2.5 min-h-[44px] text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label="แสดงหรือซ่อนรหัสผ่าน"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                            ยืนยันรหัสผ่าน *
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            placeholder="••••••"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                        </div>
                      </div>

                      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800/60 p-3 space-y-3">
                        <button
                          type="button"
                          onClick={() => setShowRegSignature((v) => !v)}
                          className="w-full flex items-center justify-between gap-2 text-left text-xs font-medium text-black dark:text-white cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <PenTool className="w-3.5 h-3.5 text-black dark:text-[#FFCC00]" />
                            <span>บันทึกลายเซ็นอิเล็กทรอนิกส์ (ไม่บังคับ · เพิ่มหรือแก้ไขภายหลังได้)</span>
                          </span>
                          <span className="text-[11px] font-semibold text-[#696969] dark:text-neutral-300">
                            {regSignatureDataUrl
                              ? 'บันทึกแล้ว ✓'
                              : showRegSignature
                              ? 'ซ่อน'
                              : 'เพิ่มลายเซ็น'}
                          </span>
                        </button>
                        {showRegSignature && (
                          <SignaturePad
                            compact
                            value={regSignatureDataUrl}
                            onChange={setRegSignatureDataUrl}
                            label="วาดหรืออัปโหลดลายเซ็น"
                            helperText="วางหรืออัปโหลดรูป JPG ได้เลย ระบบจะลบพื้นหลังออกให้อัตโนมัติ (ข้ามได้)"
                          />
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black font-semibold text-sm rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <span>
                          {loading ? 'กำลังลงทะเบียนและเข้าสู่ระบบ...' : 'ลงทะเบียนเข้าใช้งาน'}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </form>
                  )}

                  {mode === 'login' && (
                    <form onSubmit={handleCompanyLogin} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                          อีเมลบริษัท ({COMPANY_EMAIL_DOMAIN}) *
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="name@metrocat.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-black dark:text-neutral-200">
                            รหัสผ่าน *
                          </label>
                          <button
                            type="button"
                            onClick={() => switchMode('reset')}
                            className="text-[11px] font-medium text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-[#FFCC00] underline cursor-pointer"
                          >
                            ลืมรหัสผ่าน?
                          </button>
                        </div>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            placeholder="••••••"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full pl-9 pr-9 py-2.5 min-h-[44px] text-base sm:text-sm bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label="แสดงหรือซ่อนรหัสผ่าน"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black font-semibold text-sm rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <span>{loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วยอีเมลบริษัท'}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>

                      <p className="text-[11px] text-center text-[#696969] dark:text-neutral-400">
                        ใช้งานครั้งแรก?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('register')}
                          className="font-semibold text-black dark:text-[#FFCC00] underline cursor-pointer"
                        >
                          ลงทะเบียนเข้าใช้งาน
                        </button>
                      </p>
                    </form>
                  )}

                  {mode === 'reset' && (
                    <form onSubmit={handleResetPassword} className="space-y-3.5">
                      <div>
                        <label className="block text-xs font-medium text-black dark:text-neutral-200 mb-1">
                          อีเมลบริษัท ({COMPANY_EMAIL_DOMAIN}) *
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#696969] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="name@metrocat.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-base sm:text-sm font-mono bg-white dark:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-black dark:focus:border-[#FFCC00]"
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] bg-black dark:bg-[#FFCC00] text-white dark:text-black font-semibold text-sm rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <span>{loading ? 'กำลังส่งลิงก์...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="w-full text-xs text-center text-[#696969] dark:text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                      >
                        กลับไปหน้าเข้าสู่ระบบ
                      </button>
                    </form>
                  )}

                  {/* Secondary Google Sign-In & Live Preview Mode */}
                  <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:border-black dark:hover:border-[#FFCC00] text-black dark:text-white text-xs font-medium text-center leading-snug rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <span>เข้าสู่ระบบด้วย Google (สำหรับผู้ดูแลระบบ / บัญชีองค์กร)</span>
                    </button>

                    <div className="p-3 rounded-lg border border-black/15 dark:border-[#FFCC00]/30 bg-[#FFCC00]/10 dark:bg-[#FFCC00]/5 space-y-2">
                      <p className="text-[11px] text-[#696969] dark:text-neutral-300 leading-relaxed">
                        ต้องการดูแดชบอร์ดและข้อมูลจริงจาก Google Sheet (265 คำขอ HR ↔ SA · ทำเนียบพนักงาน · ตรวจรหัสขาย 3 หลัก) ในหน้า Preview โดยไม่ต้องล็อกอินก่อน?
                      </p>
                      <button
                        type="button"
                        onClick={enterPreviewMode}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] bg-black dark:bg-[#FFCC00] hover:opacity-90 text-white dark:text-black text-xs font-semibold rounded-lg transition-opacity cursor-pointer"
                      >
                        <LayoutDashboard className="w-4 h-4 shrink-0" />
                        <span>เปิดดูตัวอย่างพร้อมข้อมูล Google Sheet (Preview Mode)</span>
                      </button>
                    </div>

                    <PWAInstallButton variant="compact" />
                  </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 lg:px-12 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#696969] dark:text-neutral-500">
        <span>METRO | CAT HR &amp; Parts MKT SA Salesperson Hub</span>
        <span>จำกัดสิทธิ์เฉพาะอีเมลบริษัท ({COMPANY_EMAIL_DOMAIN}) พร้อม Audit Trail</span>
      </footer>
    </div>
  );
}
