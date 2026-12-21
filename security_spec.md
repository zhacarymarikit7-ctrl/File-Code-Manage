# Security Specification & Dirty Dozen Invariants

## Data Invariants
1. **Owner-Only Isolation**: Every `/users/{userId}` document and subcollection (`/files/{fileId}`, `/subjects/{subjectId}`, `/folders/{folderId}`) belongs exclusively to a verified Firebase user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Master Gate Parent Check**: Subcollection document reads/writes validate the parent `/users/{userId}` exists and `ownerId == request.auth.uid`.
3. **Immutable Identity & Name Lock**: `ownerId`, `createdAt`, `first_name`, and `last_name` cannot be altered after creation.
4. **Strict Payload & Size Bounds**: Every string and numeric field is bounded, no undeclared keys are permitted, and timestamps must equal `request.time`.

## The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{userId}`.
2. Unverified email (`email_verified: false`) attempting create/update on `/users/{userId}`.
3. Cross-user `get` on another user's `/users/{otherUid}` (PII isolation).
4. Cross-user `list` query attempting to scrape `/users/{otherUid}/files`.
5. Identity spoofing on create (`ownerId != request.auth.uid`).
6. Shadow field injection (`isAdmin: true` or `role: "admin"`) on create or update.
7. Locked name tampering (changing `first_name` or `last_name` via Privacy & Information update).
8. Immortal field tampering (`createdAt` or `ownerId` mutated on update).
9. Client timestamp forgery (`updatedAt` set to past string instead of `request.time`).
10. Oversized ID poisoning (`fileId` > 128 chars or containing invalid characters).
11. Oversized file content (> 650,000 bytes) causing denial-of-wallet/doc-limit failure.
12. Orphaned subcollection write under a non-existent `/users/{userId}` parent.
13. Tampering/updating an existing `/users/{userId}/securityLogs/{logId}` audit record (`allow update: if false`).
14. Shadow field injection or forged `riskScore` (> 100) or invalid `severity` enum on `/users/{userId}/securityLogs/{logId}`.
15. Cross-user read/list scraping of another user's `/users/{otherUid}/securityLogs`.

