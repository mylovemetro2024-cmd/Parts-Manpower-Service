import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  CSV_BRANCH_SEEDS,
  CSV_STAFF_SEEDS,
  findCsvStaffByEmail,
  findCsvStaffByEmployeeCode,
} from '../data/metroCatMasterData';
import {
  addActivityLogToBatch,
  cleanupDuplicateBranches,
  findDuplicateBranchPairs,
  parseMetroCatCsvText,
  syncMasterSeedsToFirestore,
} from '../services/expenseService';
import {
  importPartsSalesmanSheetToFirestore,
  ImportSheetResult,
} from '../services/staffRequestService';
import {
  HR_UPDATE_SHEET_SEEDS,
  HrUpdateSheetSeed,
  SHEET_STAFF_UPDATES,
} from '../data/partsSalesmanSheetSeed';
import {
  ActivityLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  Branch,
  COMPANY_EMAIL_DOMAIN,
  Customer,
  DEFAULT_CUSTOMER_SEEDS,
  ExpenseClaim,
  isCompanyEmailAllowed,
  isStrictCompanyEmail,
  LoginLog,
  StaffMember,
  UserProfile,
  UserRole,
  VALIDATION_LIMITS,
} from '../types/expense';
import firebaseConfig from '../../firebase-applet-config.json';
import { StaffRequest, StaffRequestAuditLog } from '../types/staffRequest';

const SIGNIN_SESSION_PREFIX = 'metro_cat_signin_';
const VIEW_ROLE_STORAGE_PREFIX = 'metro_cat_view_role_';
const AUTO_SHEET_IMPORT_FLAG_KEY = `metro_cat_auto_sheet_imported_${firebaseConfig.projectId}_${
  firebaseConfig.firestoreDatabaseId || 'default'
}_v2`;
const VALID_ROLES: UserRole[] = [
  'hr',
  'parts_sa',
  'viewer',
  'admin',
  'salesperson',
  'supervisor',
  'hq_finance',
];

function readSavedViewRole(uid: string, actualRole: UserRole): UserRole {
  if (actualRole !== 'admin') return actualRole;
  try {
    const saved = localStorage.getItem(`${VIEW_ROLE_STORAGE_PREFIX}${uid}`) as UserRole | null;
    if (saved && VALID_ROLES.includes(saved)) {
      return saved;
    }
  } catch {
    // ignore storage restriction
  }
  return 'admin';
}

const PENDING_REG_EMP_PREFIX = 'metro_cat_reg_emp_';
const PENDING_REG_NAME_PREFIX = 'metro_cat_reg_name_';
const PENDING_REG_SIG_PREFIX = 'metro_cat_reg_sig_';

function savePendingRegMeta(
  email: string,
  employeeCode: string,
  displayName: string,
  signatureDataUrl = ''
) {
  try {
    localStorage.setItem(`${PENDING_REG_EMP_PREFIX}${email}`, employeeCode);
    localStorage.setItem(`${PENDING_REG_NAME_PREFIX}${email}`, displayName);
    if (signatureDataUrl) {
      localStorage.setItem(`${PENDING_REG_SIG_PREFIX}${email}`, signatureDataUrl);
    } else {
      localStorage.removeItem(`${PENDING_REG_SIG_PREFIX}${email}`);
    }
  } catch {
    // ignore storage restriction
  }
}

function readPendingRegMeta(email: string): {
  employeeCode: string;
  displayName: string;
  signatureDataUrl: string;
} {
  try {
    return {
      employeeCode: (localStorage.getItem(`${PENDING_REG_EMP_PREFIX}${email}`) || '').trim().toUpperCase(),
      displayName: (localStorage.getItem(`${PENDING_REG_NAME_PREFIX}${email}`) || '').trim(),
      signatureDataUrl: (localStorage.getItem(`${PENDING_REG_SIG_PREFIX}${email}`) || '').trim(),
    };
  } catch {
    return { employeeCode: '', displayName: '', signatureDataUrl: '' };
  }
}

function clearPendingRegMeta(email: string) {
  try {
    localStorage.removeItem(`${PENDING_REG_EMP_PREFIX}${email}`);
    localStorage.removeItem(`${PENDING_REG_NAME_PREFIX}${email}`);
    localStorage.removeItem(`${PENDING_REG_SIG_PREFIX}${email}`);
  } catch {
    // ignore storage restriction
  }
}

function getEffectiveAssignedBranches(profile: UserProfile): {
  isAll: boolean;
  branchIds: string[];
} {
  const combined = [
    ...(Array.isArray(profile.assignedBranchIds) ? profile.assignedBranchIds : []),
    ...(profile.branchId ? [profile.branchId] : []),
  ]
    .map((id) => (id || '').trim())
    .filter(Boolean);
  if (combined.includes('ALL')) {
    return { isAll: true, branchIds: ['ALL'] };
  }
  return { isAll: false, branchIds: Array.from(new Set(combined)) };
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'อีเมลบริษัทนี้ถูกลงทะเบียนไว้ในระบบแล้ว กรุณาเข้าสู่ระบบ หรือกด "ลืมรหัสผ่าน"';
    case 'auth/invalid-email':
      return 'รูปแบบอีเมลไม่ถูกต้อง';
    case 'auth/weak-password':
      return 'รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (หากยังไม่เคยใช้งาน กรุณาลงทะเบียนเข้าใช้งานก่อน)';
    case 'auth/too-many-requests':
      return 'ส่งคำขอถี่เกินไป ระบบความปลอดภัยระงับการส่งชั่วคราว กรุณารอประมาณ 5–15 นาทีแล้วลองใหม่อีกครั้ง';
    case 'auth/operation-not-allowed':
      return 'ผู้ดูแลระบบยังไม่ได้เปิดใช้งาน Email/Password Sign-in ใน Firebase Console (กรุณาติดต่อ Admin เพื่อเปิดใช้งาน)';
    case 'auth/popup-closed-by-user':
      return 'ปิดหน้าต่างยืนยันตัวตน Google ก่อนดำเนินการเสร็จสิ้น';
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์บนมือถือบล็อกหน้าต่างป๊อปอัป Google กรุณาอนุญาตป๊อปอัป หรือใช้อีเมลบริษัท (@metrocat.com) และรหัสผ่านด้านบน';
    case 'auth/cancelled-popup-request':
      return 'มีการเปิดหน้าต่างยืนยันตัวตนซ้ำ กรุณารอสักครู่แล้วกดใหม่อีกครั้ง';
    case 'auth/operation-not-supported-in-this-environment':
      return 'เบราว์เซอร์ภายในแอป (เช่น LINE / Messenger) ไม่รองรับการล็อกอิน Google กรุณาเปิดลิงก์ด้วย Safari หรือ Chrome หรือเข้าสู่ระบบด้วยอีเมลบริษัทด้านบน';
    case 'auth/unauthorized-domain':
      return 'โดเมนนี้ยังไม่ได้รับอนุญาตใน Firebase Authentication (กรุณาติดต่อผู้ดูแลระบบเพิ่มโดเมนใน Authorized Domains)';
    case 'auth/network-request-failed':
      return 'ไม่สามารถเชื่อมต่อเครือข่ายได้ กรุณาตรวจสอบอินเทอร์เน็ตบนมือถือแล้วลองใหม่อีกครั้ง';
    case 'auth/web-storage-unsupported':
      return 'เบราว์เซอร์ปิดกั้นพื้นที่จัดเก็บข้อมูล (Cookies / Storage) กรุณาเปิดใช้ Cookies หรือเปิดผ่าน Safari / Chrome';
    default:
      return err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการยืนยันตัวตน กรุณาลองใหม่อีกครั้ง';
  }
}

function extractReadableFirestoreError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // ignore JSON parse failure
    }
  }
  return raw;
}

function getRequestSortMillis(item: StaffRequest): number {
  if (item.id.startsWith('sheet-hr-') && item.effectiveDate) {
    const effMs = Date.parse(item.effectiveDate);
    if (Number.isFinite(effMs)) return effMs;
  }
  return item.createdAt?.toMillis?.() ?? (Date.parse(item.effectiveDate || '') || Date.now());
}

function sortStaffRequestsDesc(items: StaffRequest[]): StaffRequest[] {
  return [...items].sort((a, b) => {
    const diff = getRequestSortMillis(b) - getRequestSortMillis(a);
    if (diff !== 0) return diff;
    return (b.requestNo || '').localeCompare(a.requestNo || '');
  });
}

function buildPreviewSeedData(): {
  previewUser: UserProfile;
  branches: Branch[];
  staffDirectory: StaffMember[];
  customers: Customer[];
  staffRequests: StaffRequest[];
} {
  const nowTs = Timestamp.now();
  const previewUser: UserProfile = {
    uid: 'preview-admin',
    displayName: 'ผู้ทดลองใช้งาน (Preview Mode)',
    email: 'preview@metrocat.com',
    role: 'admin',
    branchId: 'ALL',
    costCenter: 'HQ',
    region: 'HQ',
    loginCount: 1,
    lastLoginAt: nowTs,
    createdAt: nowTs,
    updatedAt: nowTs,
  };

  const branches: Branch[] = CSV_BRANCH_SEEDS.map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    region: b.region,
    storeNo: b.storeNo,
    cc: b.cc,
    storeCode: b.storeCode,
    costCenter: b.costCenter,
    monthlyBudget: b.monthlyBudget,
    alertThresholdPercent: b.alertThresholdPercent,
    isActive: true,
    createdByUid: previewUser.uid,
    createdAt: nowTs,
    updatedAt: nowTs,
  }));

  const mergedStaffMap = new Map<string, StaffMember>();
  [...CSV_STAFF_SEEDS, ...SHEET_STAFF_UPDATES].forEach((s) => {
    mergedStaffMap.set(s.employeeCode, {
      id: s.id,
      employeeCode: s.employeeCode,
      salesCode: s.salesCode,
      nameTh: s.nameTh,
      nameEn: s.nameEn,
      position: s.position,
      suggestedRole: s.suggestedRole,
      region: s.region,
      branchId: s.branchId,
      branchName: s.branchName,
      storeCode: s.storeCode,
      costCenter: s.costCenter,
      email: s.email,
      status: s.status,
      listCheckResult: s.listCheckResult,
      isActive: s.isActive,
      lastUpdate: s.lastUpdate,
      createdByUid: previewUser.uid,
      createdAt: nowTs,
      updatedAt: nowTs,
    });
  });

  const customers: Customer[] = DEFAULT_CUSTOMER_SEEDS.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    isActive: true,
    createdByUid: previewUser.uid,
    createdAt: nowTs,
    updatedAt: nowTs,
  }));

  const staffRequests: StaffRequest[] = sortStaffRequestsDesc(
    HR_UPDATE_SHEET_SEEDS.map((seed) => {
      const isCompleted = seed.status === 'completed';
      const parsedEffMs = Date.parse(seed.effectiveDate || '') || Date.now();
      const createdTs = Timestamp.fromMillis(parsedEffMs);
      const updatedTs = Timestamp.fromMillis(
        seed.completedAtMs > 0 ? seed.completedAtMs : parsedEffMs
      );
      return {
        id: seed.docId,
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
        targetBranchId: seed.targetBranchId,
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
        submittedByUid: previewUser.uid,
        submittedByName: 'ฝ่ายบุคคล (Google Sheet)',
        submittedByEmail: 'hr@metrocat.com',
        hrSignatureDataUrl: '',
        saAssignedUid: isCompleted ? previewUser.uid : '',
        saAssignedName: isCompleted ? seed.saActionByName || 'Parts MKT SA' : '',
        saActionByName: isCompleted ? seed.saActionByName || 'Parts MKT SA' : '',
        saSignatureDataUrl: '',
        acceptedAtMs: seed.acceptedAtMs,
        completedAtMs: seed.completedAtMs,
        staffSynced: isCompleted,
        createdAt: createdTs,
        updatedAt: updatedTs,
      };
    })
  );

  return {
    previewUser,
    branches,
    staffDirectory: Array.from(mergedStaffMap.values()).sort(
      (a, b) => a.costCenter.localeCompare(b.costCenter) || a.nameTh.localeCompare(b.nameTh, 'th')
    ),
    customers,
    staffRequests,
  };
}

interface FirebaseContextValue {
  firebaseUser: User | null;
  authError: string | null;
  profileError: string | null;
  clearAuthError: () => void;
  retryProfileBootstrap: () => Promise<void>;
  userProfile: UserProfile | null;
  activeViewRole: UserRole;
  setActiveViewRole: (role: UserRole) => void;
  effectiveActor: UserProfile | null;
  authReady: boolean;
  dataLoading: boolean;
  branches: Branch[];
  staffDirectory: StaffMember[];
  customers: Customer[];
  expenses: ExpenseClaim[];
  staffRequests: StaffRequest[];
  allUsers: UserProfile[];
  loginLogs: LoginLog[];
  activityLogs: ActivityLog[];
  syncingMasterData: boolean;
  importingSheetData: boolean;
  autoSheetImportError: string | null;
  clearAutoSheetImportError: () => void;
  previewMode: boolean;
  enterPreviewMode: () => void;
  exitPreviewMode: () => void;
  getPreviewAuditLogs: (request: StaffRequest) => StaffRequestAuditLog[];
  previewMutateData: (params: {
    requestsUpdater?: (prev: StaffRequest[]) => StaffRequest[];
    staffUpdater?: (prev: StaffMember[]) => StaffMember[];
    auditEntry?: { requestId: string; log: StaffRequestAuditLog };
  }) => void;
  signInWithGoogle: () => Promise<void>;
  registerWithCompanyEmail: (params: {
    email: string;
    password: string;
    employeeCode: string;
    displayName: string;
    signatureDataUrl?: string;
  }) => Promise<void>;
  signInWithCompanyEmail: (params: {
    email: string;
    password: string;
  }) => Promise<void>;
  sendCompanyPasswordReset: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  seedDefaultBranches: () => Promise<void>;
  seedDefaultCustomers: () => Promise<void>;
  syncCsvMasterData: (deactivateLegacySamples?: boolean) => Promise<{ branchesCount: number; staffCount: number }>;
  importCustomCsvMasterData: (csvText: string) => Promise<{ branchesCount: number; staffCount: number }>;
  importGoogleSheetSeedData: (customSeeds?: HrUpdateSheetSeed[]) => Promise<ImportSheetResult>;
  deduplicateBranches: () => Promise<{
    removedCount: number;
    removedBranches: string[];
    migratedExpenses: number;
    migratedUsers: number;
    migratedStaff: number;
  }>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [activeViewRole, setActiveViewRoleState] = useState<UserRole>('admin');
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<StaffMember[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const [staffRequests, setStaffRequests] = useState<StaffRequest[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loginLogs, setLoginLogs] = useState<LoginLog[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [syncingMasterData, setSyncingMasterData] = useState(false);
  const [importingSheetData, setImportingSheetData] = useState(false);
  const [autoSheetImportError, setAutoSheetImportError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewUserProfile, setPreviewUserProfile] = useState<UserProfile | null>(null);
  const [previewBranches, setPreviewBranches] = useState<Branch[]>([]);
  const [previewStaffDirectory, setPreviewStaffDirectory] = useState<StaffMember[]>([]);
  const [previewCustomers, setPreviewCustomers] = useState<Customer[]>([]);
  const [previewStaffRequests, setPreviewStaffRequests] = useState<StaffRequest[]>([]);
  const [previewAuditLogsMap, setPreviewAuditLogsMap] = useState<Record<string, StaffRequestAuditLog[]>>({});
  const [branchesLoaded, setBranchesLoaded] = useState(false);
  const [staffRequestsReady, setStaffRequestsReady] = useState(false);
  const autoSyncedOnceRef = useRef(false);
  const autoDeduplicatedOnceRef = useRef(false);
  const autoSheetImportedOnceRef = useRef(false);
  const masterWriteLockRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRegMetaRef = useRef<
    Record<string, { employeeCode: string; displayName: string; signatureDataUrl?: string }>
  >({});

  const enqueueMasterWrite = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = masterWriteLockRef.current.then(task, task);
    masterWriteLockRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }, []);

  const clearAutoSheetImportError = useCallback(() => setAutoSheetImportError(null), []);

  const clearWorkspaceState = useCallback(() => {
    setUserProfile(null);
    setProfileError(null);
    setAutoSheetImportError(null);
    setBranches([]);
    setStaffDirectory([]);
    setCustomers([]);
    setExpenses([]);
    setStaffRequests([]);
    setAllUsers([]);
    setLoginLogs([]);
    setActivityLogs([]);
    setBranchesLoaded(false);
    setStaffRequestsReady(false);
    autoSyncedOnceRef.current = false;
    autoDeduplicatedOnceRef.current = false;
    autoSheetImportedOnceRef.current = false;
  }, []);

  const bootstrapAuthenticatedUser = useCallback(
    async (user: User) => {
      const normalizedEmail = (user.email || '').trim().toLowerCase();

      // 1. Enforce @metrocat.com company email (with explicit verified exception for bootstrapped admin)
      if (!isCompanyEmailAllowed(normalizedEmail) || (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL && !user.emailVerified)) {
        clearWorkspaceState();
        setFirebaseUser(null);
        setAuthError(
          `อนุญาตเฉพาะอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) เท่านั้น บัญชี "${user.email || 'ไม่ระบุ'}" ไม่สามารถเข้าใช้งานระบบได้`
        );
        try {
          await signOut(auth);
        } catch {
          // ignore
        }
        setAuthReady(true);
        setDataLoading(false);
        return;
      }

      setProfileError(null);
      setDataLoading(true);

      const userDocRef = doc(db, 'users', user.uid);
      const sessionKey = `${SIGNIN_SESSION_PREFIX}${user.uid}`;
      const signInToken = user.metadata.lastSignInTime || 'active';

      const storedPendingMeta = readPendingRegMeta(normalizedEmail);
      const memPendingMeta = pendingRegMetaRef.current[normalizedEmail];
      const pendingEmpCode = (
        memPendingMeta?.employeeCode ||
        storedPendingMeta.employeeCode ||
        ''
      )
        .trim()
        .toUpperCase()
        .slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX);
      const pendingRegDisplayName = (
        memPendingMeta?.displayName ||
        storedPendingMeta.displayName ||
        ''
      ).trim();
      const pendingRegSignature = (
        memPendingMeta?.signatureDataUrl ||
        storedPendingMeta.signatureDataUrl ||
        ''
      ).trim();

      // Lookup matching employee record (Firestore staffDirectory first, CSV fallback)
      let matchedStaff = findCsvStaffByEmail(normalizedEmail);
      if (normalizedEmail) {
        try {
          const staffSnap = await getDocs(
            query(collection(db, 'staffDirectory'), where('email', '==', normalizedEmail))
          );
          if (!staffSnap.empty) {
            const docData = staffSnap.docs[0].data() as StaffMember;
            matchedStaff = {
              id: staffSnap.docs[0].id,
              employeeCode: docData.employeeCode,
              salesCode: docData.salesCode || '',
              nameTh: docData.nameTh,
              nameEn: docData.nameEn || '',
              position: docData.position,
              suggestedRole: docData.suggestedRole,
              region: docData.region,
              branchId: docData.branchId,
              branchName: docData.branchName,
              storeCode: docData.storeCode || '',
              costCenter: docData.costCenter,
              email: docData.email || normalizedEmail,
              status: docData.status,
              listCheckResult: docData.listCheckResult || '',
              isActive: docData.isActive,
              lastUpdate: docData.lastUpdate || '',
            };
          }
        } catch {
          // Fallback silently to bundled CSV staff match
        }
      }
      if (!matchedStaff && pendingEmpCode) {
        matchedStaff = findCsvStaffByEmployeeCode(pendingEmpCode);
      }
      const resolvedEmployeeCode = (
        pendingEmpCode ||
        matchedStaff?.employeeCode ||
        ''
      )
        .trim()
        .toUpperCase()
        .slice(0, VALIDATION_LIMITS.EMPLOYEE_CODE_MAX);

      try {
        const snap = await getDoc(userDocRef);
        if (!snap.exists()) {
          const isBootAdmin = normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL;
          const initialRole: UserRole = isBootAdmin ? 'admin' : 'hr';
          const initialName = (
            pendingRegDisplayName ||
            user.displayName?.trim() ||
            matchedStaff?.nameTh ||
            user.email?.split('@')[0] ||
            'พนักงาน METRO | CAT'
          ).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
          const initialEmail = (user.email || '').trim().toLowerCase().slice(0, 160);
          const initialBranchId = isBootAdmin ? 'ALL' : matchedStaff?.branchId || '';

          const batch = writeBatch(db);
          batch.set(userDocRef, {
            uid: user.uid,
            displayName: initialName,
            email: initialEmail,
            role: initialRole,
            branchId: initialBranchId,
            employeeCode: resolvedEmployeeCode,
            salesCode: matchedStaff?.salesCode || '',
            position: matchedStaff?.position || '',
            costCenter: matchedStaff?.costCenter || '',
            region: matchedStaff?.region || '',
            signatureDataUrl:
              pendingRegSignature &&
              pendingRegSignature.length <= VALIDATION_LIMITS.SIGNATURE_MAX_CHARS &&
              /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(pendingRegSignature)
                ? pendingRegSignature
                : '',
            lastLoginAt: serverTimestamp(),
            loginCount: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          const logId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          batch.set(doc(db, 'loginLogs', logId), {
            uid: user.uid,
            displayName: initialName,
            email: initialEmail,
            role: initialRole,
            branchId: initialBranchId,
            loginAt: serverTimestamp(),
          });

          addActivityLogToBatch(batch, {
            actionType: 'user_registered',
            targetCollection: 'users',
            targetId: user.uid,
            targetRef: resolvedEmployeeCode ? `${resolvedEmployeeCode} · ${initialEmail}` : initialEmail,
            actorUid: user.uid,
            actor: {
              uid: user.uid,
              displayName: initialName,
              email: initialEmail,
              role: initialRole,
              branchId: initialBranchId,
              region: matchedStaff?.region || '',
            },
            branchId: initialBranchId,
            branchName: matchedStaff?.branchName || (initialBranchId === 'ALL' ? 'ทุกสาขา' : ''),
            region: matchedStaff?.region || '',
            amount: 0,
            status: 'registered',
            details: resolvedEmployeeCode
              ? `ลงทะเบียนผู้ใช้งานใหม่ด้วยอีเมล ${initialEmail} · รหัสพนักงาน ${resolvedEmployeeCode}${
                  matchedStaff ? ` (${matchedStaff.costCenter || matchedStaff.branchName})` : ''
                }`
              : `ลงทะเบียนผู้ใช้งานใหม่ด้วยอีเมล ${initialEmail}`,
          });

          await batch.commit();
          delete pendingRegMetaRef.current[normalizedEmail];
          clearPendingRegMeta(normalizedEmail);
          try {
            sessionStorage.setItem(sessionKey, signInToken);
          } catch {
            // ignore storage restriction
          }
        } else {
          const existingProfile = snap.data() as UserProfile;
          let recordedToken: string | null = null;
          try {
            recordedToken = sessionStorage.getItem(sessionKey);
          } catch {
            recordedToken = null;
          }

          if (recordedToken !== signInToken || !existingProfile.lastLoginAt) {
            const batch = writeBatch(db);
            const resolvedName = (
              existingProfile.displayName ||
              matchedStaff?.nameTh ||
              user.displayName?.trim() ||
              user.email?.split('@')[0] ||
              'ผู้ใช้งาน'
            ).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);
            const resolvedEmail = (existingProfile.email || user.email || '')
              .trim()
              .toLowerCase()
              .slice(0, 160);
            const resolvedRole = existingProfile.role || 'hr';
            const resolvedBranchId = existingProfile.branchId || '';

            const loginUpdate: Record<string, unknown> = {
              lastLoginAt: serverTimestamp(),
              loginCount: (Number(existingProfile.loginCount) || 0) + 1,
              updatedAt: serverTimestamp(),
            };
            if (!existingProfile.employeeCode && resolvedEmployeeCode) {
              loginUpdate.employeeCode = resolvedEmployeeCode;
            }
            if (matchedStaff && !existingProfile.employeeCode) {
              loginUpdate.employeeCode = resolvedEmployeeCode || matchedStaff.employeeCode;
              loginUpdate.salesCode = matchedStaff.salesCode;
              loginUpdate.position = matchedStaff.position;
              loginUpdate.costCenter = matchedStaff.costCenter;
              loginUpdate.region = matchedStaff.region;
            }
            batch.update(userDocRef, loginUpdate);
            const logId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            batch.set(doc(db, 'loginLogs', logId), {
              uid: user.uid,
              displayName: resolvedName,
              email: resolvedEmail,
              role: resolvedRole,
              branchId: resolvedBranchId,
              loginAt: serverTimestamp(),
            });

            addActivityLogToBatch(batch, {
              actionType: 'user_login',
              targetCollection: 'users',
              targetId: user.uid,
              targetRef: resolvedEmail,
              actorUid: user.uid,
              actor: {
                uid: user.uid,
                displayName: resolvedName,
                email: resolvedEmail,
                role: resolvedRole,
                branchId: resolvedBranchId,
                region: existingProfile.region || matchedStaff?.region || '',
              },
              branchId: resolvedBranchId,
              branchName:
                matchedStaff?.branchName || (resolvedBranchId === 'ALL' ? 'ทุกสาขา' : ''),
              region: existingProfile.region || matchedStaff?.region || '',
              amount: 0,
              status: 'active',
              details: `เข้าสู่ระบบด้วยอีเมล ${resolvedEmail}${
                existingProfile.employeeCode || resolvedEmployeeCode
                  ? ` (รหัสพนักงาน ${existingProfile.employeeCode || resolvedEmployeeCode})`
                  : ''
              }`,
            });

            await batch.commit();
            delete pendingRegMetaRef.current[normalizedEmail];
            clearPendingRegMeta(normalizedEmail);
            try {
              sessionStorage.setItem(sessionKey, signInToken);
            } catch {
              // ignore storage restriction
            }
          }
        }
      } catch (error) {
        const rawMsg = error instanceof Error ? error.message : String(error);
        console.error('Profile bootstrap failed:', error);
        setProfileError(
          rawMsg.toLowerCase().includes('offline') || rawMsg.toLowerCase().includes('network')
            ? 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ตบนมือถือแล้วกดลองใหม่'
            : `ไม่สามารถโหลดหรือสร้างบัญชีพนักงานได้ (${rawMsg})`
        );
        setDataLoading(false);
      } finally {
        setAuthReady(true);
      }
    },
    [clearWorkspaceState]
  );

  // 1. Auth Listener & Profile Bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        clearWorkspaceState();
        setAuthReady(true);
        setDataLoading(false);
        return;
      }
      await bootstrapAuthenticatedUser(user);
    });
    return () => unsub();
  }, [bootstrapAuthenticatedUser, clearWorkspaceState]);

  // 2. Real-time User Profile Listener
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (!isCompanyEmailAllowed(firebaseUser.email)) return;
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfileError(null);
          setUserProfile(data);
          setActiveViewRoleState(readSavedViewRole(data.uid, data.role));
        }
      },
      (error) => {
        const rawMsg = error instanceof Error ? error.message : String(error);
        console.error('User profile snapshot error:', error);
        setProfileError(`ไม่สามารถซิงค์ข้อมูลบัญชีพนักงานได้ (${rawMsg})`);
        setDataLoading(false);
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser]);

  // 3. Sync CSV Branches & Staff Master Data to Firestore (Admin Only, serialized)
  const syncCsvMasterData = useCallback(
    (deactivateLegacySamples = false) => {
      if (!firebaseUser || userProfile?.role !== 'admin') {
        return Promise.resolve({ branchesCount: 0, staffCount: 0 });
      }
      return enqueueMasterWrite(async () => {
        setSyncingMasterData(true);
        try {
          return await syncMasterSeedsToFirestore({
            actorUid: firebaseUser.uid,
            actor: userProfile,
            branchSeeds: CSV_BRANCH_SEEDS,
            staffSeeds: CSV_STAFF_SEEDS,
            deactivateLegacySamples,
          });
        } finally {
          setSyncingMasterData(false);
        }
      });
    },
    [firebaseUser, userProfile, enqueueMasterWrite]
  );

  const importCustomCsvMasterData = useCallback(
    (csvText: string) => {
      if (!firebaseUser || userProfile?.role !== 'admin') {
        return Promise.resolve({ branchesCount: 0, staffCount: 0 });
      }
      return enqueueMasterWrite(async () => {
        setSyncingMasterData(true);
        try {
          const parsed = parseMetroCatCsvText(csvText);
          return await syncMasterSeedsToFirestore({
            actorUid: firebaseUser.uid,
            actor: userProfile,
            branchSeeds: parsed.branchSeeds,
            staffSeeds: parsed.staffSeeds,
            deactivateLegacySamples: false,
          });
        } finally {
          setSyncingMasterData(false);
        }
      });
    },
    [firebaseUser, userProfile, enqueueMasterWrite]
  );

  const deduplicateBranches = useCallback(() => {
    if (!firebaseUser || userProfile?.role !== 'admin') {
      return Promise.resolve({
        removedCount: 0,
        removedBranches: [],
        migratedExpenses: 0,
        migratedUsers: 0,
        migratedStaff: 0,
      });
    }
    return enqueueMasterWrite(async () => {
      setSyncingMasterData(true);
      try {
        return await cleanupDuplicateBranches({ actorUid: firebaseUser.uid });
      } finally {
        setSyncingMasterData(false);
      }
    });
  }, [firebaseUser, userProfile?.role, enqueueMasterWrite]);

  const seedDefaultBranches = useCallback(async () => {
    await syncCsvMasterData(true);
  }, [syncCsvMasterData]);

  // 3b. Seed default customers automatically for Admin when empty
  const seedDefaultCustomers = useCallback(async () => {
    if (!firebaseUser || userProfile?.role !== 'admin') return;
    const batch = writeBatch(db);
    DEFAULT_CUSTOMER_SEEDS.forEach((seed) => {
      batch.set(doc(db, 'customers', seed.id), {
        code: seed.code,
        name: seed.name,
        isActive: true,
        createdByUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'customers');
    }
  }, [firebaseUser, userProfile?.role]);

  // 4. Branches Real-time Listener
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;
    const canSeeAllBranches =
      userProfile.role === 'admin' ||
      userProfile.role === 'hr' ||
      userProfile.role === 'parts_sa' ||
      userProfile.role === 'hq_finance';
    const branchQuery = canSeeAllBranches
      ? collection(db, 'branches')
      : query(collection(db, 'branches'), where('isActive', '==', true));

    const unsub = onSnapshot(
      branchQuery,
      (snap) => {
        const list: Branch[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Branch, 'id'>) }))
          .sort((a, b) => a.code.localeCompare(b.code));
        setBranches(list);
        setBranchesLoaded(true);

        const hasCsvStore = list.some((b) => Boolean(b.costCenter));
        if (!hasCsvStore && userProfile.role === 'admin' && !autoSyncedOnceRef.current) {
          autoSyncedOnceRef.current = true;
          void syncCsvMasterData(true);
        } else if (
          userProfile.role === 'admin' &&
          !autoDeduplicatedOnceRef.current &&
          findDuplicateBranchPairs(list).length > 0
        ) {
          autoDeduplicatedOnceRef.current = true;
          void deduplicateBranches();
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'branches')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile, syncCsvMasterData, deduplicateBranches]);

  // 4b. Staff Directory Real-time Listener
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      setStaffDirectory([]);
      return;
    }

    const normalizedEmail = (firebaseUser.email || '').trim().toLowerCase();
    const sortStaff = (items: StaffMember[]) =>
      items.sort(
        (a, b) => a.costCenter.localeCompare(b.costCenter) || a.nameTh.localeCompare(b.nameTh, 'th')
      );

    if (
      userProfile.role === 'admin' ||
      userProfile.role === 'hr' ||
      userProfile.role === 'parts_sa' ||
      userProfile.role === 'hq_finance'
    ) {
      const unsub = onSnapshot(
        collection(db, 'staffDirectory'),
        (snap) => {
          const list = sortStaff(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
          );
          setStaffDirectory(list);
          if (list.length === 0 && userProfile.role === 'admin' && !autoSyncedOnceRef.current) {
            autoSyncedOnceRef.current = true;
            void syncCsvMasterData(false);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'staffDirectory')
      );
      return () => unsub();
    }

    if (userProfile.role === 'supervisor') {
      const { isAll, branchIds } = getEffectiveAssignedBranches(userProfile);
      if (isAll) {
        const unsub = onSnapshot(
          collection(db, 'staffDirectory'),
          (snap) => {
            setStaffDirectory(
              sortStaff(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
              )
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'staffDirectory')
        );
        return () => unsub();
      }
      if (branchIds.length === 1) {
        const unsub = onSnapshot(
          query(collection(db, 'staffDirectory'), where('branchId', '==', branchIds[0])),
          (snap) => {
            setStaffDirectory(
              sortStaff(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
              )
            );
          },
          (error) => handleFirestoreError(error, OperationType.LIST, 'staffDirectory')
        );
        return () => unsub();
      }
      if (branchIds.length > 1) {
        const chunks: string[][] = [];
        for (let i = 0; i < branchIds.length; i += 30) {
          chunks.push(branchIds.slice(i, i + 30));
        }
        const chunkMap = new Map<number, StaffMember[]>();
        const unsubs = chunks.map((chunk, idx) =>
          onSnapshot(
            query(collection(db, 'staffDirectory'), where('branchId', 'in', chunk)),
            (snap) => {
              chunkMap.set(
                idx,
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
              );
              const merged = new Map<string, StaffMember>();
              chunkMap.forEach((arr) => arr.forEach((item) => merged.set(item.id, item)));
              setStaffDirectory(sortStaff(Array.from(merged.values())));
            },
            (error) => handleFirestoreError(error, OperationType.LIST, 'staffDirectory')
          )
        );
        return () => unsubs.forEach((u) => u());
      }
    }

    const unsub = onSnapshot(
      query(collection(db, 'staffDirectory'), where('email', '==', normalizedEmail)),
      (snap) => {
        setStaffDirectory(
          sortStaff(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
          )
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'staffDirectory')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile, syncCsvMasterData]);

  // 4c. Customers Real-time Listener
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;
    const isAdminOrHq = userProfile.role === 'admin' || userProfile.role === 'hq_finance';
    const customerQuery = isAdminOrHq
      ? collection(db, 'customers')
      : query(collection(db, 'customers'), where('isActive', '==', true));

    let seededOnce = false;
    const unsub = onSnapshot(
      customerQuery,
      (snap) => {
        const list: Customer[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
          .sort((a, b) => a.code.localeCompare(b.code));
        setCustomers(list);

        if (list.length === 0 && userProfile.role === 'admin' && !seededOnce) {
          seededOnce = true;
          void seedDefaultCustomers();
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'customers')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile, seedDefaultCustomers]);

  // 5. Expenses Real-time Listener
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;

    const sortExpensesDesc = (items: ExpenseClaim[]) =>
      items.sort((a, b) => {
        const ta = a.createdAt?.toMillis() ?? Date.now();
        const tb = b.createdAt?.toMillis() ?? Date.now();
        return tb - ta;
      });

    if (userProfile.role === 'admin' || userProfile.role === 'hq_finance') {
      const unsub = onSnapshot(
        collection(db, 'expenses'),
        (snap) => {
          setExpenses(
            sortExpensesDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseClaim, 'id'>) }))
            )
          );
          setDataLoading(false);
        },
        (error) => {
          setDataLoading(false);
          handleFirestoreError(error, OperationType.LIST, 'expenses');
        }
      );
      return () => unsub();
    }

    if (userProfile.role === 'supervisor') {
      const { isAll, branchIds } = getEffectiveAssignedBranches(userProfile);
      if (isAll) {
        const unsub = onSnapshot(
          collection(db, 'expenses'),
          (snap) => {
            setExpenses(
              sortExpensesDesc(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseClaim, 'id'>) }))
              )
            );
            setDataLoading(false);
          },
          (error) => {
            setDataLoading(false);
            handleFirestoreError(error, OperationType.LIST, 'expenses');
          }
        );
        return () => unsub();
      }
      if (branchIds.length === 1) {
        const unsub = onSnapshot(
          query(collection(db, 'expenses'), where('branchId', '==', branchIds[0])),
          (snap) => {
            setExpenses(
              sortExpensesDesc(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseClaim, 'id'>) }))
              )
            );
            setDataLoading(false);
          },
          (error) => {
            setDataLoading(false);
            handleFirestoreError(error, OperationType.LIST, 'expenses');
          }
        );
        return () => unsub();
      }
      if (branchIds.length > 1) {
        const chunks: string[][] = [];
        for (let i = 0; i < branchIds.length; i += 30) {
          chunks.push(branchIds.slice(i, i + 30));
        }
        const chunkMap = new Map<number, ExpenseClaim[]>();
        const unsubs = chunks.map((chunk, idx) =>
          onSnapshot(
            query(collection(db, 'expenses'), where('branchId', 'in', chunk)),
            (snap) => {
              chunkMap.set(
                idx,
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseClaim, 'id'>) }))
              );
              const merged = new Map<string, ExpenseClaim>();
              chunkMap.forEach((arr) => arr.forEach((item) => merged.set(item.id, item)));
              setExpenses(sortExpensesDesc(Array.from(merged.values())));
              setDataLoading(false);
            },
            (error) => {
              setDataLoading(false);
              handleFirestoreError(error, OperationType.LIST, 'expenses');
            }
          )
        );
        return () => unsubs.forEach((u) => u());
      }
    }

    const unsub = onSnapshot(
      query(collection(db, 'expenses'), where('submittedByUid', '==', firebaseUser.uid)),
      (snap) => {
        setExpenses(
          sortExpensesDesc(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseClaim, 'id'>) }))
          )
        );
        setDataLoading(false);
      },
      (error) => {
        setDataLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'expenses');
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile]);

  // 5b. Staff Lifecycle Requests Real-time Listener (Primary HR <-> Parts MKT SA Platform)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;

    const role = userProfile.role;
    if (
      role === 'admin' ||
      role === 'hr' ||
      role === 'parts_sa' ||
      role === 'viewer' ||
      role === 'hq_finance'
    ) {
      const unsub = onSnapshot(
        collection(db, 'staffRequests'),
        (snap) => {
          setStaffRequests(
            sortStaffRequestsDesc(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffRequest, 'id'>) }))
            )
          );
          setStaffRequestsReady(true);
          setDataLoading(false);
        },
        (error) => {
          setStaffRequestsReady(true);
          setDataLoading(false);
          setAutoSheetImportError(
            `ไม่สามารถโหลดข้อมูลคำขอพนักงานขายจากฐานข้อมูลได้ (${extractReadableFirestoreError(error)})`
          );
          console.error('staffRequests snapshot error:', error);
        }
      );
      return () => unsub();
    }

    const reqQuery = query(
      collection(db, 'staffRequests'),
      where('submittedByUid', '==', firebaseUser.uid)
    );
    const unsub = onSnapshot(
      reqQuery,
      (snap) => {
        setStaffRequests(
          sortStaffRequestsDesc(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffRequest, 'id'>) }))
          )
        );
        setStaffRequestsReady(true);
        setDataLoading(false);
      },
      (error) => {
        setStaffRequestsReady(true);
        setDataLoading(false);
        setAutoSheetImportError(
          `ไม่สามารถโหลดข้อมูลคำขอพนักงานขายได้ (${extractReadableFirestoreError(error)})`
        );
        console.error('staffRequests snapshot error:', error);
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile]);

  // 6. All Users Listener (Admin Only)
  useEffect(() => {
    if (!authReady || !firebaseUser || userProfile?.role !== 'admin') {
      setAllUsers([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list: UserProfile[] = snap.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => a.displayName.localeCompare(b.displayName, 'th'));
        setAllUsers(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile?.role]);

  // 7. Login Logs Listener (Admin, HR, Parts SA, HQ Finance see all; regular user sees own login history)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      setLoginLogs([]);
      return;
    }
    const canSeeAll =
      userProfile.role === 'admin' ||
      userProfile.role === 'hr' ||
      userProfile.role === 'parts_sa' ||
      userProfile.role === 'hq_finance';
    const logsQuery = canSeeAll
      ? collection(db, 'loginLogs')
      : query(collection(db, 'loginLogs'), where('uid', '==', firebaseUser.uid));

    const unsub = onSnapshot(
      logsQuery,
      (snap) => {
        const list: LoginLog[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<LoginLog, 'id'>) }))
          .sort((a, b) => {
            const ta = a.loginAt?.toMillis() ?? Date.now();
            const tb = b.loginAt?.toMillis() ?? Date.now();
            return tb - ta;
          });
        setLoginLogs(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'loginLogs')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile]);

  // 8. System Activity Logs Listener (Admin, HR, Parts SA, HQ Finance see all; others see own activity)
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) {
      setActivityLogs([]);
      return;
    }
    const canSeeAll =
      userProfile.role === 'admin' ||
      userProfile.role === 'hr' ||
      userProfile.role === 'parts_sa' ||
      userProfile.role === 'hq_finance';
    const actQuery = canSeeAll
      ? collection(db, 'activityLogs')
      : query(collection(db, 'activityLogs'), where('actorUid', '==', firebaseUser.uid));

    const unsub = onSnapshot(
      actQuery,
      (snap) => {
        const list: ActivityLog[] = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ActivityLog, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis() ?? Date.now();
            const tb = b.createdAt?.toMillis() ?? Date.now();
            return tb - ta;
          });
        setActivityLogs(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'activityLogs')
    );
    return () => unsub();
  }, [authReady, firebaseUser, userProfile]);

  const resetSessionMarkers = () => {
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith(SIGNIN_SESSION_PREFIX))
        .forEach((k) => sessionStorage.removeItem(k));
    } catch {
      // ignore storage restriction
    }
  };

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    resetSessionMarkers();
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const registerWithCompanyEmail = useCallback(
    async (params: {
      email: string;
      password: string;
      employeeCode: string;
      displayName: string;
      signatureDataUrl?: string;
    }) => {
      setAuthError(null);
      const cleanEmail = params.email.trim().toLowerCase();
      const cleanEmpCode = params.employeeCode.trim().toUpperCase();
      if (!isStrictCompanyEmail(cleanEmail)) {
        throw new Error(`การลงทะเบียนใหม่รองรับเฉพาะอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) เท่านั้น`);
      }
      if (!cleanEmpCode) {
        throw new Error('กรุณากรอกรหัสพนักงาน');
      }
      if (
        cleanEmpCode.length > VALIDATION_LIMITS.EMPLOYEE_CODE_MAX ||
        !/^[a-zA-Z0-9_-]+$/.test(cleanEmpCode)
      ) {
        throw new Error(
          `รหัสพนักงานต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีดกลาง (- / _) ไม่เกิน ${VALIDATION_LIMITS.EMPLOYEE_CODE_MAX} ตัวอักษร`
        );
      }
      if (params.password.length < 6) {
        throw new Error('กรุณากำหนดรหัสผ่านอย่างน้อย 6 ตัวอักษร');
      }
      const matchedStaff =
        findCsvStaffByEmail(cleanEmail) || findCsvStaffByEmployeeCode(cleanEmpCode);
      const finalName = (
        params.displayName.trim() ||
        matchedStaff?.nameTh ||
        cleanEmail.split('@')[0]
      ).slice(0, VALIDATION_LIMITS.DISPLAY_NAME_MAX);

      if (finalName.length < 2) {
        throw new Error('กรุณาระบุชื่อ-นามสกุลอย่างน้อย 2 ตัวอักษร');
      }

      const cleanSig = (params.signatureDataUrl || '').trim();
      const safeSig =
        cleanSig &&
        cleanSig.length <= VALIDATION_LIMITS.SIGNATURE_MAX_CHARS &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(cleanSig)
          ? cleanSig
          : '';

      pendingRegMetaRef.current[cleanEmail] = {
        employeeCode: cleanEmpCode,
        displayName: finalName,
        signatureDataUrl: safeSig,
      };
      savePendingRegMeta(cleanEmail, cleanEmpCode, finalName, safeSig);
      resetSessionMarkers();
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
        await updateProfile(cred.user, { displayName: finalName });
      } catch (err) {
        delete pendingRegMetaRef.current[cleanEmail];
        clearPendingRegMeta(cleanEmail);
        throw new Error(mapFirebaseAuthError(err));
      }
    },
    []
  );

  const signInWithCompanyEmail = useCallback(
    async (params: { email: string; password: string }) => {
      setAuthError(null);
      const cleanEmail = params.email.trim().toLowerCase();
      if (!isCompanyEmailAllowed(cleanEmail)) {
        throw new Error(`อนุญาตเฉพาะอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) เท่านั้น`);
      }
      if (!params.password) {
        throw new Error('กรุณากรอกรหัสผ่าน');
      }
      resetSessionMarkers();
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, params.password);
      } catch (err) {
        throw new Error(mapFirebaseAuthError(err));
      }
    },
    []
  );

  const sendCompanyPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!isCompanyEmailAllowed(cleanEmail)) {
      throw new Error(`กรุณาระบุอีเมลบริษัท (${COMPANY_EMAIL_DOMAIN}) ที่ลงทะเบียนไว้`);
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const effectiveUserProfile = previewMode ? previewUserProfile : userProfile;

  const setActiveViewRole = useCallback(
    (nextRole: UserRole) => {
      if (effectiveUserProfile?.role !== 'admin') {
        setActiveViewRoleState(effectiveUserProfile?.role || 'salesperson');
        return;
      }
      setActiveViewRoleState(nextRole);
      if (!previewMode && userProfile?.uid) {
        try {
          localStorage.setItem(`${VIEW_ROLE_STORAGE_PREFIX}${userProfile.uid}`, nextRole);
        } catch {
          // ignore storage restriction
        }
      }
    },
    [effectiveUserProfile?.role, previewMode, userProfile?.uid]
  );

  const effectiveActor = useMemo(() => {
    if (!effectiveUserProfile) return null;
    if (effectiveUserProfile.role === 'admin') {
      return {
        ...effectiveUserProfile,
        role: activeViewRole,
      };
    }
    return effectiveUserProfile;
  }, [effectiveUserProfile, activeViewRole]);

  const enterPreviewMode = useCallback(() => {
    const seeded = buildPreviewSeedData();
    setPreviewUserProfile(seeded.previewUser);
    setPreviewBranches(seeded.branches);
    setPreviewStaffDirectory(seeded.staffDirectory);
    setPreviewCustomers(seeded.customers);
    setPreviewStaffRequests(seeded.staffRequests);
    setPreviewAuditLogsMap({});
    setActiveViewRoleState('admin');
    setPreviewMode(true);
    setDataLoading(false);
  }, []);

  const exitPreviewMode = useCallback(() => {
    setPreviewMode(false);
    setPreviewUserProfile(null);
    setPreviewBranches([]);
    setPreviewStaffDirectory([]);
    setPreviewCustomers([]);
    setPreviewStaffRequests([]);
    setPreviewAuditLogsMap({});
  }, []);

  const getPreviewAuditLogs = useCallback(
    (request: StaffRequest): StaffRequestAuditLog[] => {
      const existing = previewAuditLogsMap[request.id];
      if (existing) return existing;

      const baseLogs: StaffRequestAuditLog[] = [
        {
          id: `preview-log-submit-${request.id}`,
          requestId: request.id,
          action: 'submitted',
          actorUid: request.submittedByUid,
          actorName: request.submittedByName || 'ฝ่ายบุคคล (Google Sheet)',
          actorRole: 'hr',
          note:
            request.status === 'completed'
              ? `นำเข้าประวัติจาก Google Sheet (${request.staffNameTh})`
              : `นำเข้าคำขอใหม่จาก Google Sheet รอ Parts MKT SA สร้างรหัสขาย 3 หลัก`,
          createdAt: request.createdAt,
        },
      ];
      if (request.status === 'completed') {
        baseLogs.push({
          id: `preview-log-done-${request.id}`,
          requestId: request.id,
          action: 'sa_completed',
          actorUid: request.saAssignedUid || 'preview-sa',
          actorName: request.saActionByName || 'Parts MKT SA (Google Sheet)',
          actorRole: 'parts_sa',
          note: `ดำเนินการเสร็จสิ้น${request.salesCode ? ` · รหัสขาย ${request.salesCode}` : ''}`,
          createdAt: request.updatedAt,
        });
      }
      return baseLogs;
    },
    [previewAuditLogsMap]
  );

  const previewMutateData = useCallback(
    (params: {
      requestsUpdater?: (prev: StaffRequest[]) => StaffRequest[];
      staffUpdater?: (prev: StaffMember[]) => StaffMember[];
      auditEntry?: { requestId: string; log: StaffRequestAuditLog };
    }) => {
      if (params.requestsUpdater) {
        setPreviewStaffRequests((prev) => sortStaffRequestsDesc(params.requestsUpdater!(prev)));
      }
      if (params.staffUpdater) {
        setPreviewStaffDirectory((prev) =>
          [...params.staffUpdater!(prev)].sort(
            (a, b) => a.costCenter.localeCompare(b.costCenter) || a.nameTh.localeCompare(b.nameTh, 'th')
          )
        );
      }
      if (params.auditEntry) {
        const { requestId, log } = params.auditEntry;
        setPreviewAuditLogsMap((prev) => {
          const targetReq = previewStaffRequests.find((r) => r.id === requestId);
          const current =
            prev[requestId] || (targetReq ? getPreviewAuditLogs(targetReq) : []);
          return {
            ...prev,
            [requestId]: [...current, log],
          };
        });
      }
    },
    [previewStaffRequests, getPreviewAuditLogs]
  );

  const signOutUser = useCallback(async () => {
    if (previewMode) {
      exitPreviewMode();
      return;
    }
    try {
      if (firebaseUser) {
        sessionStorage.removeItem(`${SIGNIN_SESSION_PREFIX}${firebaseUser.uid}`);
      }
    } catch {
      // ignore storage restriction
    }
    await signOut(auth);
  }, [firebaseUser, previewMode, exitPreviewMode]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const retryProfileBootstrap = useCallback(async () => {
    if (!firebaseUser) return;
    await bootstrapAuthenticatedUser(firebaseUser);
  }, [firebaseUser, bootstrapAuthenticatedUser]);

  const importGoogleSheetSeedData = useCallback(
    async (customSeeds?: HrUpdateSheetSeed[]): Promise<ImportSheetResult> => {
      if (previewMode) {
        return {
          branchesCreated: 0,
          staffSynced: previewStaffDirectory.length,
          requestsImported: 0,
          pendingCount: previewStaffRequests.filter((r) => r.status === 'pending_sa').length,
          completedCount: previewStaffRequests.filter((r) => r.status === 'completed').length,
          skippedExisting: previewStaffRequests.length,
        };
      }
      if (!firebaseUser || !userProfile) {
        throw new Error('กรุณาเข้าสู่ระบบก่อนนำเข้าข้อมูล');
      }
      if (
        userProfile.role !== 'admin' &&
        userProfile.role !== 'hr' &&
        userProfile.role !== 'parts_sa'
      ) {
        throw new Error('สิทธิ์ของคุณไม่สามารถนำเข้าข้อมูล Google Sheet ได้');
      }
      return enqueueMasterWrite(async () => {
        setImportingSheetData(true);
        setAutoSheetImportError(null);
        try {
          const res = await importPartsSalesmanSheetToFirestore({
            actor: effectiveActor || userProfile,
            realUserRole: userProfile.role,
            existingBranches: branches,
            customSeeds,
            syncDirectory: true,
          });
          if (res.requestsImported > 0 || res.skippedExisting > 0) {
            try {
              localStorage.setItem(AUTO_SHEET_IMPORT_FLAG_KEY, '1');
            } catch {
              // ignore
            }
          }
          return res;
        } catch (err) {
          const readable = extractReadableFirestoreError(err);
          setAutoSheetImportError(readable);
          throw new Error(readable);
        } finally {
          setImportingSheetData(false);
        }
      });
    },
    [
      previewMode,
      previewStaffDirectory.length,
      previewStaffRequests,
      firebaseUser,
      userProfile,
      effectiveActor,
      branches,
      enqueueMasterWrite,
    ]
  );

  // Guarded one-time automatic Google Sheet import when logged-in staffRequests lacks Parts Salesman Update-HR rows
  useEffect(() => {
    if (previewMode) return;
    if (!authReady || !firebaseUser || !userProfile) return;
    if (!branchesLoaded || !staffRequestsReady) return;
    if (syncingMasterData || importingSheetData) return;

    const hasSheetData = staffRequests.some(
      (r) => r.id.startsWith('sheet-hr-') || r.requestNo.startsWith('MC-SHEET-')
    );
    if (hasSheetData) {
      setAutoSheetImportError(null);
      try {
        localStorage.setItem(AUTO_SHEET_IMPORT_FLAG_KEY, '1');
      } catch {
        // ignore
      }
      return;
    }

    if (autoSheetImportedOnceRef.current) return;
    const isAuthorized =
      userProfile.role === 'admin' ||
      userProfile.role === 'hr' ||
      userProfile.role === 'parts_sa';
    if (!isAuthorized) return;
    if (userProfile.role !== 'admin' && branches.length === 0) return;

    let alreadyFlagged = false;
    try {
      alreadyFlagged = localStorage.getItem(AUTO_SHEET_IMPORT_FLAG_KEY) === '1';
    } catch {
      alreadyFlagged = false;
    }
    if (alreadyFlagged && staffRequests.length > 0) return;

    autoSheetImportedOnceRef.current = true;
    void importGoogleSheetSeedData().catch((err) => {
      console.warn('Auto Google Sheet import failed:', err);
    });
  }, [
    previewMode,
    authReady,
    firebaseUser,
    userProfile,
    branchesLoaded,
    branches.length,
    staffRequestsReady,
    staffRequests,
    syncingMasterData,
    importingSheetData,
    importGoogleSheetSeedData,
  ]);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      firebaseUser,
      authError,
      profileError,
      clearAuthError,
      retryProfileBootstrap,
      userProfile: effectiveUserProfile,
      activeViewRole:
        effectiveUserProfile?.role === 'admin'
          ? activeViewRole
          : effectiveUserProfile?.role || 'hr',
      setActiveViewRole,
      effectiveActor,
      authReady,
      dataLoading: previewMode ? false : dataLoading,
      branches: previewMode ? previewBranches : branches,
      staffDirectory: previewMode ? previewStaffDirectory : staffDirectory,
      customers: previewMode ? previewCustomers : customers,
      expenses,
      staffRequests: previewMode ? previewStaffRequests : staffRequests,
      allUsers,
      loginLogs,
      activityLogs,
      syncingMasterData,
      importingSheetData,
      autoSheetImportError,
      clearAutoSheetImportError,
      previewMode,
      enterPreviewMode,
      exitPreviewMode,
      getPreviewAuditLogs,
      previewMutateData,
      signInWithGoogle,
      registerWithCompanyEmail,
      signInWithCompanyEmail,
      sendCompanyPasswordReset,
      signOutUser,
      seedDefaultBranches,
      seedDefaultCustomers,
      syncCsvMasterData,
      importCustomCsvMasterData,
      importGoogleSheetSeedData,
      deduplicateBranches,
    }),
    [
      firebaseUser,
      authError,
      profileError,
      clearAuthError,
      retryProfileBootstrap,
      effectiveUserProfile,
      activeViewRole,
      setActiveViewRole,
      effectiveActor,
      authReady,
      previewMode,
      dataLoading,
      previewBranches,
      branches,
      previewStaffDirectory,
      staffDirectory,
      previewCustomers,
      customers,
      expenses,
      previewStaffRequests,
      staffRequests,
      allUsers,
      loginLogs,
      activityLogs,
      syncingMasterData,
      importingSheetData,
      autoSheetImportError,
      clearAutoSheetImportError,
      enterPreviewMode,
      exitPreviewMode,
      getPreviewAuditLogs,
      previewMutateData,
      signInWithGoogle,
      registerWithCompanyEmail,
      signInWithCompanyEmail,
      sendCompanyPasswordReset,
      signOutUser,
      seedDefaultBranches,
      seedDefaultCustomers,
      syncCsvMasterData,
      importCustomCsvMasterData,
      importGoogleSheetSeedData,
      deduplicateBranches,
    ]
  );

  return <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>;
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) throw new Error('useFirebase must be used inside FirebaseProvider');
  return ctx;
}
