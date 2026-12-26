# CSM Memory lane Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths are strictly denied (`allow read, write: if false`).
2. **PII Isolation**: `/vaultProfiles/{uid}` contains email addresses and can only be read by the exact document owner (`request.auth.uid == uid`) or a verified Master Admin (`shaikmukthar125@gmail.com`, `muktharpersnol@gmail.com`, or `muktharnecn@gmail.com` with `email_verified == true`).
3. **No Self-Assigned Privilege Escalation**: Regular users cannot assign themselves `master_admin` or alter their `role` field in `/vaultProfiles/{uid}`.
4. **Relational Integrity**: Every `/archiveMedia/{mediaId}` document must reference an existing `/archiveCollections/{collectionId}` document on creation and update (`exists(...)`).
5. **Immutable Audit Logs**: `/archiveAuditLogs/{logId}` documents are append-only by verified Master Admins; `update` and `delete` are strictly forbidden for all users.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time` on write, and `createdAt` is immutable on update.
7. **Strict Key & Size Bounds**: Every string field enforces `.size()` limits matching `firebase-blueprint.json`, every ID matches `^[a-zA-Z0-9_\-]+$`, and shadow/extra fields are rejected via `hasOnly(...)` and `affectedKeys().hasOnly(...)`.
8. **Permanent Cloud Storage Retention (`storage.rules`)**: Binary files (images, videos, PDFs, documents) under `/archive-media/{collectionId}/{mediaId}/{fileName}` can only be created, updated, or deleted by verified admins, enforce MIME allowlists and size caps (150 MB), and have no automatic expiry or deletion.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: `GET /archiveCollections/col-1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof**: `GET /vaultProfiles/other` with `email = "shaikmukthar125@gmail.com"`, `email_verified = false` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `GET /vaultProfiles/victimUid` as `attackerUid` -> `PERMISSION_DENIED`.
4. **Self-Role Escalation on Create**: `CREATE /vaultProfiles/userA` with `{ role: "master_admin" }` as non-master user -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: `CREATE /archiveCollections/col-2` with extra field `isAdminOverride: true` -> `PERMISSION_DENIED`.
6. **Oversized ID Poisoning**: `CREATE /archiveCollections/<200-char-junk>` -> `PERMISSION_DENIED`.
7. **Oversized String Payload**: `CREATE /archiveMedia/m-1` with 2,500-char `description` -> `PERMISSION_DENIED`.
8. **Orphaned Media Reference**: `CREATE /archiveMedia/m-2` referencing non-existent `collectionId: "ghost-col"` -> `PERMISSION_DENIED`.
9. **Identity Spoofing on Media Upload**: `CREATE /archiveMedia/m-3` with `uploadedBy: "someoneElse"` -> `PERMISSION_DENIED`.
10. **Client-Forged Timestamp**: `CREATE /archiveAuditLogs/log-1` with `createdAt: Timestamp(2020-01-01)` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: `UPDATE /archiveAuditLogs/log-1` attempting to alter `details` -> `PERMISSION_DENIED`.
12. **Audit Log Deletion**: `DELETE /archiveAuditLogs/log-1` even as Master Admin -> `PERMISSION_DENIED`.
