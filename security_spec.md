# Security Specification — 6N EVENT MANAGEMENT Firestore Rules

## 1. Data Invariants

1. **Default-Deny Baseline:** Every collection and subcollection not explicitly matched under `/databases/{database}/documents` is denied for all reads and writes.
2. **Strict Ownership & Verified Email:** A document at `/users/{userId}` can only be read (`get`), created, updated, or deleted by the authenticated owner (`request.auth.uid == userId`) whose email is verified (`request.auth.token.email_verified == true`).
3. **No Directory Enumeration (`list` Denied):** `allow list` is explicitly disabled on `/users/{userId}` so no authenticated or unauthenticated caller can enumerate user profiles.
4. **No PII Leakage:** Email addresses, phone numbers, and street addresses are never stored in `/users/{userId}`; only display name, nation/region, and currency code are persisted, and access is strictly owner-only.
5. **Strict Schema & Allowlisted Keys:** Document creation requires exact keys (`uid`, `displayName`, `nationCode`, `nationName`, `currencyCode`, `createdAt`, `updatedAt`) with bounded string lengths and exact nation/currency enums. Ghost/shadow fields (e.g., `isAdmin`, `role`) are rejected.
6. **Immutable Identity & Server Timestamps:** `uid` must equal `request.auth.uid` and `userId`, and both `uid` and `createdAt` are immutable after creation. `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.
7. **Action-Scoped Updates:** Updates may only modify `['nationCode', 'nationName', 'currencyCode', 'displayName', 'updatedAt']` via `affectedKeys().hasOnly(...)` while re-passing `isValidUserProfile(incoming())`.
8. **Path ID Hardening:** Every single-document operation validates `isValidId(userId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Malicious Payload / Operation | Expected Result |
| :- | :--- | :--- | :--- |
| 1 | Unauthenticated Read | `GET /users/user_a` with `auth == null` | `PERMISSION_DENIED` |
| 2 | Cross-User Profile Read | `GET /users/user_b` as `auth.uid == "user_a"` | `PERMISSION_DENIED` |
| 3 | Collection Enumeration (`list`) | `LIST /users` as `auth.uid == "user_a"` | `PERMISSION_DENIED` |
| 4 | Unverified Email Write | `CREATE /users/user_a` with `email_verified: false` | `PERMISSION_DENIED` |
| 5 | Identity Spoofing | `CREATE /users/user_a` with `{ uid: "user_b", ... }` | `PERMISSION_DENIED` |
| 6 | Shadow / Privilege Field Injection | `CREATE /users/user_a` adding `{ role: "admin", isAdmin: true }` | `PERMISSION_DENIED` |
| 7 | Invalid Nation Code | `CREATE /users/user_a` with `{ nationCode: "XX" }` | `PERMISSION_DENIED` |
| 8 | Invalid Currency Code | `CREATE /users/user_a` with `{ currencyCode: "BTC" }` | `PERMISSION_DENIED` |
| 9 | Display Name Overflow (DoW) | `CREATE /users/user_a` with `displayName` of 500 chars (`> 120`) | `PERMISSION_DENIED` |
| 10 | Client Timestamp Forgery | `CREATE /users/user_a` with `createdAt != request.time` | `PERMISSION_DENIED` |
| 11 | Immutable Field Mutation | `UPDATE /users/user_a` modifying `createdAt` or `uid` | `PERMISSION_DENIED` |
| 12 | Path Poisoning / Unknown Collection | `WRITE /users/../../admin` or `WRITE /admins/user_a` | `PERMISSION_DENIED` |
