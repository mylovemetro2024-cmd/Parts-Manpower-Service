import {
  Branch,
  ExpenseClaim,
  UserProfile,
  UserRole,
} from '../types/expense';
import {
  getChecklistProgress,
  getRequestSlaInfo,
  REQUEST_TYPE_META,
  StaffRequest,
} from '../types/staffRequest';
import { formatCleanBranchName } from './filters';
import { formatThaiDate } from './format';

export type NotificationSeverity = 'urgent' | 'action' | 'info' | 'success';

export interface AppNotification {
  id: string;
  versionKey: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  meta: string;
  timestampMs: number;
  requestId?: string;
  expenseId?: string;
  targetTab?: 'dashboard' | 'requests' | 'directory';
}

export function buildUserNotifications(params: {
  staffRequests: StaffRequest[];
  expenses?: ExpenseClaim[];
  branches: Branch[];
  userProfile: UserProfile | null;
  effectiveRole: UserRole;
}): AppNotification[] {
  const { staffRequests, userProfile, effectiveRole } = params;
  if (!userProfile) return [];

  const alerts: AppNotification[] = [];
  const uid = userProfile.uid;

  staffRequests.forEach((req) => {
    const updatedMs =
      req.updatedAt?.toMillis?.() ??
      req.createdAt?.toMillis?.() ??
      Date.parse(req.effectiveDate || '') ??
      Date.now();
    const isOwner = req.submittedByUid === uid;
    const cleanTargetBranch = formatCleanBranchName(req.targetBranchName);
    const branchTag = req.targetCostCenter
      ? `${req.targetCostCenter} - ${cleanTargetBranch}`
      : cleanTargetBranch;
    const typeLabel = REQUEST_TYPE_META[req.requestType]?.shortLabel || req.requestType;
    const sla = getRequestSlaInfo(req);
    const progress = getChecklistProgress(req);

    // 1. Parts MKT SA & Admin alerts
    if (effectiveRole === 'parts_sa' || effectiveRole === 'admin') {
      if (req.status === 'pending_sa') {
        const isUrgent = req.priority === 'urgent' || sla.state === 'overdue' || sla.state === 'due_soon';
        alerts.push({
          id: `sa_pending_${req.id}`,
          versionKey: `sa_pending_${req.id}_${updatedMs}`,
          severity: isUrgent ? 'urgent' : 'action',
          title: `${isUrgent ? 'ด่วน · ' : ''}รอ SA รับเรื่อง · ${req.requestNo}`,
          message: `[${typeLabel}] ${req.staffNameTh} (${req.employeeCode}) · ${progress.total} รายการ`,
          meta: `${branchTag} · มีผล ${formatThaiDate(req.effectiveDate)} · ${sla.label}`,
          timestampMs: updatedMs,
          requestId: req.id,
          targetTab: 'requests',
        });
      } else if (req.status === 'in_progress') {
        if (sla.state === 'overdue' || sla.state === 'due_soon') {
          alerts.push({
            id: `sa_sla_${req.id}`,
            versionKey: `sa_sla_${req.id}_${sla.state}_${updatedMs}`,
            severity: sla.state === 'overdue' ? 'urgent' : 'action',
            title: `${sla.state === 'overdue' ? 'เกินกำหนด SLA' : 'ใกล้ครบกำหนด SLA'} · ${req.requestNo}`,
            message: `[${typeLabel}] ${req.staffNameTh} · คืบหน้า ${progress.done}/${progress.total}`,
            meta: `${branchTag} · ${sla.label}`,
            timestampMs: updatedMs,
            requestId: req.id,
            targetTab: 'requests',
          });
        }
      }
    }

    // 2. HR & Owner & Admin alerts
    if (effectiveRole === 'hr' || effectiveRole === 'admin' || isOwner) {
      if (req.status === 'rework_hr') {
        alerts.push({
          id: `hr_rework_${req.id}`,
          versionKey: `hr_rework_${req.id}_${updatedMs}`,
          severity: 'urgent',
          title: `ตีกลับ HR แก้ไข (Rework) · ${req.requestNo}`,
          message: req.reworkReason
            ? `${req.staffNameTh}: ${req.reworkReason}`
            : `[${typeLabel}] ${req.staffNameTh} ต้องตรวจสอบข้อมูลเพิ่มเติม`,
          meta: `${branchTag}${req.saActionByName ? ` · โดย ${req.saActionByName}` : ''}`,
          timestampMs: updatedMs,
          requestId: req.id,
          targetTab: 'requests',
        });
      } else if (req.status === 'completed') {
        alerts.push({
          id: `hr_done_${req.id}`,
          versionKey: `hr_done_${req.id}_${updatedMs}`,
          severity: 'success',
          title: `SA ดำเนินการเสร็จสิ้น · ${req.requestNo}`,
          message: `${req.staffNameTh}${req.salesCode ? ` · Sales Code: ${req.salesCode}` : ''}${req.corporateEmail ? ` · ${req.corporateEmail}` : ''}`,
          meta: `${branchTag} · ซิงค์ทำเนียบพนักงานแล้ว`,
          timestampMs: updatedMs,
          requestId: req.id,
          targetTab: 'requests',
        });
      } else if (req.status === 'in_progress' && effectiveRole === 'hr') {
        alerts.push({
          id: `hr_prog_${req.id}`,
          versionKey: `hr_prog_${req.id}_${progress.done}_${updatedMs}`,
          severity: 'info',
          title: `SA กำลังดำเนินการ (${progress.done}/${progress.total}) · ${req.requestNo}`,
          message: `[${typeLabel}] ${req.staffNameTh}${req.saAssignedName ? ` · ผู้รับเรื่อง: ${req.saAssignedName}` : ''}`,
          meta: `${branchTag} · ${sla.label}`,
          timestampMs: updatedMs,
          requestId: req.id,
          targetTab: 'requests',
        });
      }
    }

    // 3. Viewer / Executive / Supervisor SLA Alert
    if (
      (effectiveRole === 'viewer' || effectiveRole === 'supervisor') &&
      (req.status === 'pending_sa' || req.status === 'in_progress' || req.status === 'rework_hr') &&
      (sla.state === 'overdue' || req.priority === 'urgent')
    ) {
      alerts.push({
        id: `watch_req_${req.id}`,
        versionKey: `watch_req_${req.id}_${updatedMs}`,
        severity: sla.state === 'overdue' ? 'urgent' : 'action',
        title: `${sla.state === 'overdue' ? 'คำขอเกิน SLA' : 'คำขอด่วน'} · ${req.requestNo}`,
        message: `[${typeLabel}] ${req.staffNameTh} (${req.employeeCode})`,
        meta: `${branchTag} · ${sla.label}`,
        timestampMs: updatedMs,
        requestId: req.id,
        targetTab: 'requests',
      });
    }
  });

  const weight: Record<NotificationSeverity, number> = {
    urgent: 0,
    action: 1,
    info: 2,
    success: 3,
  };

  return alerts.sort((a, b) => {
    if (weight[a.severity] !== weight[b.severity]) {
      return weight[a.severity] - weight[b.severity];
    }
    return b.timestampMs - a.timestampMs;
  });
}
