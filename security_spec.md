# Security Specification — SablonKasir POS

## 1. Data Invariants
1. Every document across `storeSettings`, `products`, `transactions`, `stockMovements`, and `expenses` belongs strictly to a single verified owner (`ownerId == request.auth.uid`).
2. `storeSettings/{ownerId}` path ID must match `request.auth.uid` and `incoming().ownerId`.
3. `stockMovements` documents are append-only immutable ledger records (no client update or delete allowed) and must reference an existing `productId` owned by the caller.
4. `transactions` records lock once `productionStatus` reaches a terminal state (`diambil` or `batal`), except no client delete is permitted.
5. All writes require `request.auth != null && request.auth.token.email_verified == true`.
6. All `createdAt` fields equal `request.time` on create and are immutable on update; all `updatedAt` fields equal `request.time` on create and update.
7. Every document ID passes `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
8. Every string field enforces strict `.size()` bounds; every array enforces strict `.size()` bounds (`sablonTypes <= 20`, `printSizes <= 20`, `designFees <= 15`, `priceTiers <= 10`, `items <= 30`).
9. Monetary and quantity fields enforce valid numeric ranges (non-negative prices, costs, amounts, and stock counts).
10. All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid` — never delegating filtering solely to the client.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-Tenant Read/List**: Signed-in User B attempts `list` on `/products` without filtering `ownerId == userB.uid`.
2. **Identity Spoofing on Create**: User A attempts to create `/products/p1` with `ownerId: "userB_uid"`.
3. **Unverified Email Write**: Token with `email_verified: false` attempts to create `/expenses/e1`.
4. **Shadow Field Injection**: User A creates `/products/p1` containing all required fields plus `isAdmin: true`.
5. **ID Poisoning**: User A attempts `get`/`create` on `/products/invalid$id!with/junk`.
6. **Timestamp Forgery**: User A creates `/transactions/t1` with backdated `createdAt` instead of `request.time`.
7. **Orphan Stock Movement**: User A creates `/stockMovements/m1` referencing a non-existent `productId: "ghost_prod"`.
8. **Cross-Tenant Stock Movement**: User A creates `/stockMovements/m1` referencing User B's `productId`.
9. **Immutable Ledger Tampering**: User A attempts `update` or `delete` on `/stockMovements/m1`.
10. **Terminal State Bypass**: User A attempts `update` on `/transactions/t1` where existing `productionStatus == "diambil"`.
11. **Value Poisoning on Update**: User A updates `/products/p1` setting `basePrice: -50000` or `shirtType: "<1MB string>"`.
12. **Array Bomb Attack**: User A creates `/transactions/t1` with `items` array containing 31 entries (exceeds max 30).
