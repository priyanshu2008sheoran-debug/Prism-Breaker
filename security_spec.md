# Security Specification — Prism Breaker

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. `UserProfile.email` is PII and is strictly inaccessible to any user other than the owner (no `list` permission on `/users`).
3. A `PlayerScore` document at `/users/{userId}/scores/{scoreId}` cannot exist without an existing parent `/users/{userId}` document belonging to `request.auth.uid`.
4. All `createdAt` and `updatedAt` fields must equal `request.time`; `createdAt` and `ownerId` are immutable after creation.
5. `score` is strictly an integer in `[0, 999999999]`, `stage` in `[1, 9999]`, `initials` matches `^[A-Z0-9]{1,3}$`.
6. No shadow/ghost fields are allowed on either collection (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly()` on update).
7. Unauthenticated users and unverified email tokens are denied all writes and private reads.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated profile write**: `POST /users/uid1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Cross-user profile read (PII leak)**: `GET /users/victimUid` as `attackerUid` -> `PERMISSION_DENIED`.
3. **Profile enumeration (`list`)**: `LIST /users` as signed-in user -> `PERMISSION_DENIED`.
4. **Identity spoofing on create**: `CREATE /users/uid1` as `uid1` with `{ ownerId: "otherUid", ... }` -> `PERMISSION_DENIED`.
5. **Unverified email write**: `CREATE /users/uid1` with `token.email_verified = false` -> `PERMISSION_DENIED`.
6. **Shadow/ghost field injection**: `CREATE /users/uid1` with extra `{ isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Immutable field tampering**: `UPDATE /users/uid1` changing `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
8. **Client timestamp spoofing**: `CREATE /users/uid1/scores/s1` with `createdAt = "2020-01-01T00:00:00Z"` -> `PERMISSION_DENIED`.
9. **Orphaned score creation**: `CREATE /users/uid1/scores/s1` when `/users/uid1` does not exist -> `PERMISSION_DENIED`.
10. **Path ID poisoning**: `CREATE /users/uid1/scores/<200-char junk or slashes>` -> `PERMISSION_DENIED`.
11. **Value poisoning on update**: `UPDATE /users/uid1` setting `bestScore: "999999"` (string) or `bestScore: -50` -> `PERMISSION_DENIED`.
12. **Score manipulation (`update`)**: `UPDATE /users/uid1/scores/s1` changing `score` after submission -> `PERMISSION_DENIED` (scores are append-only/deletable).
