# Security Specification — Stok Titipan Stiker (Wigata Digital Print)

## 1. Data Invariants
1. `/stickerTransactions/{transactionId}`:
   - Only verified owner (`wigatadigitalprint@gmail.com`) or approved employees in `/allowedEmployees/{email}` (or record's own `ownerId`) may read/write.
   - `transactionId` MUST match `^[a-zA-Z0-9_\-]+$` (1..128 chars).
   - `type` in `['CHROMO', 'VINIL']`, `kind` in `['MASUK', 'KELUAR']`, `qty` int `1..1000000`, `date` `YYYY-MM-DD`, `note <= 200`, `shop <= 120`, `createdAt == request.time`.
   - `shopId` if present MUST be `'wigata'`.
   - Immutable ledger (`allow update: if false;`).
2. `/shopStock/{stockId}`:
   - Only document ID `'wigata'` can be fetched (`allow get: if stockId == 'wigata';`); `allow list: if false;` prevents collection scraping.
   - Contains zero PII (only non-negative stock counts and date strings).
   - Only `isWigataTeam()` (owner or approved employee) may create/update `/shopStock/wigata` with strict schema validation and `updatedAt == request.time`.
3. `/allowedEmployees/{employeeEmail}`:
   - Only the bootstrapped owner (`wigatadigitalprint@gmail.com`, `email_verified == true`) can list, create, or delete employee records (`addedBy == request.auth.uid`).
   - An employee can `get` only their own record to check authorization.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing**: Create transaction with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`. -> `PERMISSION_DENIED`
2. **Unverified Email Spoofing**: Create/write with `email_verified: false` (even with owner email). -> `PERMISSION_DENIED`
3. **Shadow Field Injection**: Create transaction or update `/shopStock/wigata` with extra field `isAdmin: true`. -> `PERMISSION_DENIED`
4. **Missing Required Field**: Create transaction omitting `shop` or `note`, or update `/shopStock/wigata` omitting `vinilStock`. -> `PERMISSION_DENIED`
5. **Invalid Sticker Type Enum**: Create transaction with `type: "HVS"`. -> `PERMISSION_DENIED`
6. **Unauthorized Public Stock Write**: Unauthenticated or non-team user attempts to write `/shopStock/wigata`. -> `PERMISSION_DENIED`
7. **Unauthorized Stock Collection List**: Any user attempts `list` on `/shopStock`. -> `PERMISSION_DENIED`
8. **Invalid Stock Document ID**: Attempt `get` or `create` on `/shopStock/otherShop`. -> `PERMISSION_DENIED`
9. **Oversized Note / Shop (Denial of Wallet)**: Create transaction with `note` > 200 chars or `shop` > 120 chars. -> `PERMISSION_DENIED`
10. **Client-Forged Timestamp**: Create transaction or update `/shopStock/wigata` without `request.time`. -> `PERMISSION_DENIED`
11. **Privilege Escalation in Employee List**: Non-owner authenticated user tries to add themselves to `/allowedEmployees/{email}`. -> `PERMISSION_DENIED`
12. **Cross-User List / Immutable Update Attempt**: Non-team user lists `/stickerTransactions` or attempts `update` on a transaction. -> `PERMISSION_DENIED`
