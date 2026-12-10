# Security Specification — Stok Titipan Stiker (Wigata Digital Print)

## 1. Data Invariants
1. Every document in `/stickerTransactions/{transactionId}` MUST belong to the authenticated, email-verified user (`ownerId == request.auth.uid`).
2. `transactionId` MUST match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. `type` MUST be `'CHROMO'` or `'VINIL'`.
4. `kind` MUST be `'MASUK'` or `'KELUAR'`.
5. `qty` MUST be an integer between `1` and `1000000`.
6. `date` MUST be a 10-character string matching `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`.
7. `note` (`<= 200` chars) and `shop` (`<= 120` chars) MUST be strings.
8. `createdAt` MUST equal `request.time` (server timestamp).
9. No shadow fields are permitted (`keys().hasAll(...) && keys().hasOnly(...)`).
10. Ledger entries are immutable (`allow update: if false;`), and `list` queries MUST enforce `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing**: Create with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`. -> `PERMISSION_DENIED`
2. **Unverified Email Spoofing**: Create with `email_verified: false`. -> `PERMISSION_DENIED`
3. **Shadow Field Injection**: Create with valid fields plus `isAdmin: true`. -> `PERMISSION_DENIED`
4. **Missing Required Field**: Create omitting `shop` or `note`. -> `PERMISSION_DENIED`
5. **Invalid Sticker Type Enum**: Create with `type: "HVS"`. -> `PERMISSION_DENIED`
6. **Invalid Direction Enum**: Create with `kind: "ADJUST"`. -> `PERMISSION_DENIED`
7. **Zero or Negative Quantity**: Create with `qty: 0` or `qty: -5` or float `qty: 1.5`. -> `PERMISSION_DENIED`
8. **Malformed Date String**: Create with `date: "10-12-2026"` or 100-char string. -> `PERMISSION_DENIED`
9. **Oversized Note / Shop (Denial of Wallet)**: Create with `note` of 5000 chars or `shop` of 500 chars. -> `PERMISSION_DENIED`
10. **Client-Forged Timestamp**: Create with `createdAt: "2026-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`
11. **ID Poisoning**: Create at `/stickerTransactions/bad$id!with.invalid@chars` or >128 char ID. -> `PERMISSION_DENIED`
12. **Cross-User Read/List/Delete & Mutation**: Unscoped `list` without `ownerId == uid` filter, `get`/`delete` on another user's document, or `update` on any transaction. -> `PERMISSION_DENIED`
