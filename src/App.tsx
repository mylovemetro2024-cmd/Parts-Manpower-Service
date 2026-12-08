import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Settings,
  Users,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NotificationBell } from './components/NotificationBell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsAdminView } from './components/SettingsAdminView';
import { NavTab, Sidebar, SidebarMode } from './components/Sidebar';
import { StaffDirectoryView } from './components/StaffDirectoryView';
import { StaffReportsPrintView } from './components/StaffReportsPrintView';
import { StaffRequestDashboardView } from './components/StaffRequestDashboardView';
import { StaffRequestDetailDrawer } from './components/StaffRequestDetailDrawer';
import { StaffRequestFormModal } from './components/StaffRequestFormModal';
import {
  StaffRequestLedgerView,
  StaffRequestQueueMode,
} from './components/StaffRequestLedgerView';
import { ToastItem, ToastStack } from './components/Toast';
import { TopRightUserMenu } from './components/TopRightUserMenu';
import { FirebaseProvider, useFirebase } from './context/FirebaseContext';
import { ThemeProvider } from './context/ThemeContext';
import { ROLE_META, StaffMember } from './types/expense';
import {
  StaffRequest,
  StaffRequestAttachment,
  StaffRequestType,
} from './types/staffRequest';
import { AppNotification } from './utils/notifications';

const ACTIVE_TAB_STORAGE_PREFIX = 'metro_cat_hr_sa_tab_';
const SIDEBAR_MODE_STORAGE_KEY = 'metro_cat_sidebar_mode';
const VALID_TABS: NavTab[] = ['dashboard', 'requests', 'directory', 'reports', 'settings'];

function readInitialSidebarMode(): SidebarMode {
  try {
    const saved = localStorage.getItem(SIDEBAR_MODE_STORAGE_KEY);
    if (saved === 'expanded' || saved === 'collapsed' || saved === 'hidden') {
      return saved;
    }
  } catch {
    // ignore storage restriction
  }
  return 'expanded';
}

function MainWorkspace() {
  const {
    firebaseUser,
    previewMode,
    exitPreviewMode,
    profileError,
    retryProfileBootstrap,
    signOutUser,
    userProfile,
    activeViewRole,
    effectiveActor,
    authReady,
    staffRequests,
  } = useFirebase();

  const [activeTab, setActiveTabState] = useState<NavTab>('dashboard');
  const [queuePreset, setQueuePreset] = useState<{
    mode: StaffRequestQueueMode;
    nonce: number;
  } | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<StaffRequest | null>(null);
  const [editingAttachments, setEditingAttachments] = useState<StaffRequestAttachment[]>([]);
  const [prefillType, setPrefillType] = useState<StaffRequestType | undefined>(undefined);
  const [prefillStaff, setPrefillStaff] = useState<StaffMember | null>(null);
  const [prefillSalesCode, setPrefillSalesCode] = useState<string | undefined>(undefined);

  const [sidebarMode, setSidebarModeState] = useState<SidebarMode>(readInitialSidebarMode);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const canCreateRequest = activeViewRole === 'hr' || activeViewRole === 'admin';

  const setSidebarMode = useCallback((mode: SidebarMode) => {
    setSidebarModeState(mode);
    try {
      localStorage.setItem(SIDEBAR_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore storage restriction
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleToggleBrowserFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        setSidebarMode('hidden');
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        }
      }
    } catch {
      setSidebarMode(sidebarMode === 'hidden' ? 'expanded' : 'hidden');
    }
  }, [setSidebarMode, sidebarMode]);

  const setActiveTab = useCallback(
    (tab: NavTab) => {
      setActiveTabState(tab);
      if (userProfile?.uid) {
        try {
          localStorage.setItem(`${ACTIVE_TAB_STORAGE_PREFIX}${userProfile.uid}`, tab);
        } catch {
          // ignore storage restriction
        }
      }
    },
    [userProfile?.uid]
  );

  // Restore saved tab for current user once profile is loaded
  useEffect(() => {
    if (!userProfile?.uid) return;
    try {
      const saved = localStorage.getItem(
        `${ACTIVE_TAB_STORAGE_PREFIX}${userProfile.uid}`
      ) as NavTab | null;
      if (saved && VALID_TABS.includes(saved)) {
        setActiveTabState(saved);
        return;
      }
    } catch {
      // ignore
    }
    setActiveTabState(activeViewRole === 'parts_sa' ? 'requests' : 'dashboard');
  }, [userProfile?.uid, activeViewRole]);

  const pushToast = useCallback((type: 'success' | 'error', message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const selectedRequest = useMemo(
    () => staffRequests.find((r) => r.id === selectedRequestId) || null,
    [staffRequests, selectedRequestId]
  );

  const pendingActionCount = useMemo(() => {
    const role = effectiveActor?.role || 'hr';
    if (role === 'parts_sa') {
      return staffRequests.filter(
        (r) => r.status === 'pending_sa' || r.status === 'in_progress'
      ).length;
    }
    if (role === 'hr') {
      return staffRequests.filter((r) => r.status === 'rework_hr').length;
    }
    if (role === 'admin') {
      return staffRequests.filter(
        (r) =>
          r.status === 'pending_sa' ||
          r.status === 'in_progress' ||
          r.status === 'rework_hr'
      ).length;
    }
    return staffRequests.filter(
      (r) => r.status !== 'completed' && r.status !== 'cancelled'
    ).length;
  }, [staffRequests, effectiveActor?.role]);

  const handleSelectNotification = useCallback(
    (alert: AppNotification) => {
      if (alert.requestId) {
        setActiveTab('requests');
        setSelectedRequestId(alert.requestId);
        return;
      }
      if (alert.targetTab === 'dashboard') {
        setActiveTab('dashboard');
        return;
      }
      if (alert.targetTab === 'directory') {
        setActiveTab('directory');
        return;
      }
      setActiveTab('requests');
      setQueuePreset({ mode: 'actionable', nonce: Date.now() });
    },
    [setActiveTab]
  );

  const handleOpenNewRequest = useCallback(() => {
    setEditingRequest(null);
    setEditingAttachments([]);
    setPrefillType(undefined);
    setPrefillStaff(null);
    setPrefillSalesCode(undefined);
    setFormModalOpen(true);
  }, []);

  const handleStartRequestForStaff = useCallback(
    (type: StaffRequestType, staff?: StaffMember | null, salesCode?: string) => {
      setEditingRequest(null);
      setEditingAttachments([]);
      setPrefillType(type);
      setPrefillStaff(staff || null);
      setPrefillSalesCode(salesCode);
      setFormModalOpen(true);
    },
    []
  );

  const handleRequestEdit = useCallback(
    (request: StaffRequest, attachments: StaffRequestAttachment[]) => {
      setSelectedRequestId(null);
      setEditingRequest(request);
      setEditingAttachments(attachments);
      setPrefillType(undefined);
      setPrefillStaff(null);
      setPrefillSalesCode(undefined);
      setFormModalOpen(true);
    },
    []
  );

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-white dark:bg-neutral-950 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-black dark:text-[#FFCC00]" />
        <p className="text-sm text-[#696969] dark:text-neutral-400">
          กำลังตรวจสอบสิทธิ์การเข้าใช้งาน...
        </p>
      </div>
    );
  }

  if (!firebaseUser && !previewMode) {
    return <LoginScreen />;
  }

  if (!userProfile) {
    if (profileError) {
      return (
        <div className="min-h-dvh bg-white dark:bg-neutral-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-4">
            <div className="w-11 h-11 rounded-lg bg-[#FFCC00] text-black flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-black dark:text-white">
                ไม่สามารถโหลดข้อมูลบัญชีผู้ใช้งานได้
              </h1>
              <p className="text-xs text-[#696969] dark:text-neutral-400 mt-1 leading-relaxed break-words">
                {profileError}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => void retryProfileBootstrap()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#FFCC00] hover:bg-[#F0C000] text-black text-sm font-semibold rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>ลองใหม่อีกครั้ง</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-sm font-medium rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-dvh bg-white dark:bg-neutral-950 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-black dark:text-[#FFCC00]" />
        <p className="text-sm text-[#696969] dark:text-neutral-400">
          กำลังโหลดข้อมูลบัญชีพนักงาน...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-white dark:bg-neutral-950 flex flex-col lg:flex-row transition-colors">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenNewRequest={handleOpenNewRequest}
        pendingCount={pendingActionCount}
        onSelectNotification={handleSelectNotification}
        onSuccess={(msg) => pushToast('success', msg)}
        onError={(msg) => pushToast('error', msg)}
        sidebarMode={sidebarMode}
        onChangeSidebarMode={setSidebarMode}
      />

      <main className="flex-1 min-w-0 bg-[#FAFAFA] dark:bg-neutral-950 print:bg-white transition-colors">
        {/* Desktop Top Utility Bar */}
        <div className="hidden lg:flex items-center justify-between gap-4 px-5 xl:px-8 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-sm sticky top-0 z-20 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() =>
                setSidebarMode(sidebarMode === 'hidden' ? 'expanded' : 'hidden')
              }
              title={
                sidebarMode === 'hidden'
                  ? 'แสดงแถบเมนูด้านซ้าย'
                  : 'ซ่อนแถบเมนูด้านซ้าย (Full Screen)'
              }
              aria-label={
                sidebarMode === 'hidden'
                  ? 'แสดงแถบเมนูด้านซ้าย'
                  : 'ซ่อนแถบเมนูด้านซ้าย'
              }
              className={`min-h-[36px] px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                sidebarMode === 'hidden'
                  ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black'
                  : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00]'
              }`}
            >
              {sidebarMode === 'hidden' ? (
                <>
                  <PanelLeftOpen className="w-4 h-4 shrink-0" />
                  <span>แสดงเมนู</span>
                </>
              ) : (
                <PanelLeftClose className="w-4 h-4 shrink-0" />
              )}
            </button>

            {sidebarMode === 'hidden' ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="inline-flex items-center bg-[#FFCC00] text-black font-bold px-2 py-1 text-[11px] rounded shrink-0">
                  METRO | CAT
                </div>
                <nav className="flex items-center gap-1 ml-1" aria-label="เมนูลัด">
                  <button
                    type="button"
                    onClick={() => setActiveTab('dashboard')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      activeTab === 'dashboard'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-medium'
                        : 'text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>แดชบอร์ด</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('requests')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      activeTab === 'requests'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-medium'
                        : 'text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    <span>ติดตามคำขอ</span>
                    {pendingActionCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#FFCC00] text-black tabular-nums">
                        {pendingActionCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('directory')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      activeTab === 'directory'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-medium'
                        : 'text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>ทำเนียบพนักงาน</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('reports')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      activeTab === 'reports'
                        ? 'bg-black dark:bg-[#FFCC00] text-white dark:text-black font-medium'
                        : 'text-[#696969] dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>รายงาน</span>
                  </button>
                  {canCreateRequest && (
                    <button
                      type="button"
                      onClick={handleOpenNewRequest}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FFCC00] hover:bg-[#F0C000] text-black text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ml-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>แจ้งเรื่องใหม่</span>
                    </button>
                  )}
                </nav>
              </div>
            ) : (
              <div className="text-xs text-[#696969] dark:text-neutral-400 flex items-center gap-2 min-w-0">
                <span className="font-semibold text-black dark:text-white truncate">
                  {ROLE_META[activeViewRole].label}
                </span>
                {userProfile.costCenter && (
                  <>
                    <span>·</span>
                    <span className="font-mono">{userProfile.costCenter}</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleBrowserFullscreen()}
              title={isBrowserFullscreen ? 'ออกจากเต็มหน้าจอ' : 'เต็มหน้าจอ (Full Screen)'}
              aria-label={isBrowserFullscreen ? 'ออกจากเต็มหน้าจอ' : 'เต็มหน้าจอ'}
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                isBrowserFullscreen
                  ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black'
                  : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00]'
              }`}
            >
              {isBrowserFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <NotificationBell onSelectNotification={handleSelectNotification} />
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="ตั้งค่าสาขาและสิทธิ์"
              title="ตั้งค่าสาขาและสิทธิ์ (RBAC)"
              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                activeTab === 'settings'
                  ? 'border-black dark:border-[#FFCC00] bg-[#FFCC00] text-black'
                  : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-black dark:text-neutral-200 hover:border-black dark:hover:border-[#FFCC00]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <TopRightUserMenu
              onOpenSettings={() => setActiveTab('settings')}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          </div>
        </div>

        {previewMode && (
          <div className="bg-[#FFCC00]/20 dark:bg-[#FFCC00]/15 border-b border-amber-300 dark:border-[#FFCC00]/40 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <p className="text-xs font-medium text-black dark:text-amber-100">
              โหมดดูตัวอย่างข้อมูล (Preview Mode) — กำลังแสดงข้อมูลจาก Google Sheet จริง 265 คำขอ สามารถกดดู/ทดสอบสลับบทบาท HR / Parts MKT SA ได้ (การเปลี่ยนแปลงในโหมดนี้จะไม่บันทึกลงฐานข้อมูลจริง)
            </p>
            <button
              type="button"
              onClick={exitPreviewMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black dark:bg-[#FFCC00] text-white dark:text-black text-xs font-semibold rounded-lg hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>เข้าสู่ระบบเพื่อใช้งานจริง</span>
            </button>
          </div>
        )}

        <div
          className={`mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:py-8 print:p-0 ${
            sidebarMode === 'hidden' ? 'max-w-full' : 'max-w-[1360px]'
          }`}
        >
          {activeTab === 'dashboard' && (
            <StaffRequestDashboardView
              onSelectRequest={(req) => setSelectedRequestId(req.id)}
              onOpenNewRequest={handleOpenNewRequest}
              onOpenQueue={(mode) => {
                setActiveTab('requests');
                setQueuePreset({ mode, nonce: Date.now() });
              }}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {activeTab === 'requests' && (
            <StaffRequestLedgerView
              onSelectRequest={(req) => setSelectedRequestId(req.id)}
              onOpenNewRequest={handleOpenNewRequest}
              presetSignal={queuePreset}
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}

          {activeTab === 'directory' && (
            <StaffDirectoryView onStartRequestForStaff={handleStartRequestForStaff} />
          )}

          {activeTab === 'reports' && <StaffReportsPrintView />}

          {activeTab === 'settings' && (
            <SettingsAdminView
              onSuccess={(msg) => pushToast('success', msg)}
              onError={(msg) => pushToast('error', msg)}
            />
          )}
        </div>
      </main>

      <StaffRequestFormModal
        isOpen={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingRequest(null);
          setEditingAttachments([]);
          setPrefillType(undefined);
          setPrefillStaff(null);
          setPrefillSalesCode(undefined);
        }}
        editingRequest={editingRequest}
        existingAttachments={editingAttachments}
        prefillType={prefillType}
        prefillStaff={prefillStaff}
        prefillSalesCode={prefillSalesCode}
        onSuccess={(msg) => pushToast('success', msg)}
        onError={(msg) => pushToast('error', msg)}
      />

      <StaffRequestDetailDrawer
        request={selectedRequest}
        onClose={() => setSelectedRequestId(null)}
        onRequestEdit={handleRequestEdit}
        onSuccess={(msg) => pushToast('success', msg)}
        onError={(msg) => pushToast('error', msg)}
      />

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenNewRequest={handleOpenNewRequest}
        pendingCount={pendingActionCount}
        canCreateRequest={canCreateRequest}
      />

      <OfflineIndicator />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <FirebaseProvider>
          <MainWorkspace />
        </FirebaseProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
