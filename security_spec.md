# Security Specification — METRO | CAT Salesperson Lifecycle & Central Request Platform

## 1. Data Invariants
1. **Identity & Company Email Integrity**: Every user profile (`/users/{userId}`) must have `uid == request.auth.uid` on self-creation and belong to `@metrocat.com` (except the bootstrapped Admin `mylovemetro2024@gmail.com`, which strictly requires `email_verified == true`). Self-registration defaults to `hr` (or legacy `salesperson` / `viewer`); regular users cannot self-assign `parts_sa`, `supervisor`, `hq_finance`, or `admin` roles.
2. **PII Isolation**: User documents containing `email` (`/users/{userId}`) may only be read by the document owner or an Admin. `/loginLogs/{logId}` and `/activityLogs/{logId}` may only be read by the document owner (`uid` / `actorUid`), `hr`, `parts_sa`, `hq_finance`, or `admin`. Staff Directory entries (`/staffDirectory/{staffId}`) containing corporate emails may only be read by `admin`, `parts_sa`, `hr`, `hq_finance`, branch `supervisor` (for assigned branches), or the matching `@metrocat.com` staff member.
3. **Orphan Prevention**: Every `StaffRequest` (`/staffRequests/{requestId}`) must reference a valid existing `Branch` (`/branches/{branchId}`) as `targetBranchId` (and `fromBranchId` if non-empty). Every `StaffRequestAttachment` and `StaffRequestAuditLog` must reference its parent `StaffRequest` via `exists()` / `existsAfter()`.
4. **Strict HR ↔ Parts MKT SA Workflow State Machine**:
   - Requests can only be created by `hr` or `admin` with `status == 'pending_sa'`, `submittedByUid == request.auth.uid`, and `completedAtMs == 0`.
   - `pending_sa` → `in_progress`, `rework_hr`, or `completed` (`parts_sa` or `admin` only).
   - `in_progress` → `in_progress` (progress/checklist update), `rework_hr` (requires `reworkReason.size() >= 2`), or `completed` (`parts_sa` or `admin` only).
   - `rework_hr` → `pending_sa` (original submitter / `hr` resubmission) or `cancelled`.
   - `pending_sa` → `cancelled` (original submitter / `hr` or `admin`).
   - `completed` and `cancelled` are terminal locked states (only `admin` can override if an audit correction is required).
5. **Audit Trail Immutability**: `StaffRequestAuditLog`, `ExpenseAuditLog`, `LoginLog` (`/loginLogs/{logId}`), and `ActivityLog` (`/activityLogs/{logId}`) records cannot be updated or deleted by non-admins. Creation enforces `uid == request.auth.uid` (or `actorUid == request.auth.uid`) and `createdAt == request.time`.
6. **Temporal Integrity & Field Immutability**: `createdAt == request.time` on create, `updatedAt == request.time` on update, and `submittedByUid` / `createdAt` / `requestNo` / `requestType` remain immutable after creation (except admin override).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Privilege Escalation on Signup**: `POST /users/{uid}` with `role: "admin"` or `role: "parts_sa"` by non-bootstrapped user → `PERMISSION_DENIED`.
2. **Unauthorized Email Domain Write**: Write to `/users/{uid}`, `/staffRequests/{id}`, `/loginLogs/{id}`, or `/activityLogs/{id}` using a non-`@metrocat.com` email (other than verified bootstrapped Admin) → `PERMISSION_DENIED`.
3. **Profile Role Tampering on Update**: `PATCH /users/{uid}` with `role: "parts_sa"` or `role: "admin"` by the owner → `PERMISSION_DENIED`.
4. **PII Scraping**: `GET /users/{otherUid}` or `LIST /staffDirectory` by an unauthorized viewer or unverified user → `PERMISSION_DENIED`.
5. **Unverified Admin Email Spoofing**: Request claiming `request.auth.token.email == 'mylovemetro2024@gmail.com'` with `email_verified == false` → `PERMISSION_DENIED`.
6. **Ghost Field Injection (Shadow Update)**: `POST /staffRequests/{id}` or `PATCH /staffRequests/{id}` including an extra undeclared field (e.g. `isApproved: true`) → `PERMISSION_DENIED`.
7. **Submitter / Actor Spoofing**: `POST /staffRequests/{id}` with `submittedByUid: "other_user_uid"` or `POST /staffRequests/{id}/auditLogs/{logId}` with `actorUid: "other_user_uid"` → `PERMISSION_DENIED`.
8. **State Shortcutting on Create**: `POST /staffRequests/{id}` created directly with `status: "completed"` → `PERMISSION_DENIED`.
9. **Unauthorized SA Completion**: `hr` user attempting to update a `StaffRequest` from `pending_sa` directly to `completed` → `PERMISSION_DENIED`.
10. **Array Poisoning / Unbounded Arrays**: `POST /staffRequests/{id}` with `requestedAccounts` or `completedAccounts` exceeding 12 items or containing non-string elements → `PERMISSION_DENIED`.
11. **Terminal State Mutation**: Non-admin attempting to edit `salesCode`, `targetBranchId`, or `status` of a `completed` or `cancelled` `StaffRequest` → `PERMISSION_DENIED`.
12. **Audit Log & Subcollection Tampering**: Attempting to `UPDATE` or `DELETE` an entry in `/staffRequests/{id}/auditLogs/{logId}` or create an attachment for a non-existent parent `/staffRequests/{id}` → `PERMISSION_DENIED`.
