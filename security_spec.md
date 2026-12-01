# Security Specification — Lista Certa Firestore Rules

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}/...` belongs solely to `userId` (`request.auth.uid == userId` and `request.auth.token.email_verified == true`), and `ownerId` inside the document must match `request.auth.uid` and remain immutable after creation.
2. **Master Gate Integrity**: Items in `/users/{userId}/lists/{listId}/items/{itemId}` cannot exist without a valid parent list at `/users/{userId}/lists/{listId}` owned by `request.auth.uid`; markets in `/users/{userId}/comparisons/{comparisonId}/markets/{marketId}` cannot exist without a valid parent comparison document owned by `request.auth.uid`.
3. **Strict Shape & Size Bounds**: Every string field enforces `.size()` bounds; numeric fields (`price`, `quantity`, `packageSize`, `budget`) enforce finite non-negative bounds; enums (`category`, `unitType`) enforce exact allowlists.
4. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and never change; `updatedAt` must equal `request.time` on creation and update.
5. **No Ghost Fields**: `data.keys().hasAll(...)` + `data.keys().hasOnly(...)` on create, and `affectedKeys().hasOnly(...)` per action on update.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-Tenant Read/Write**: Authenticated User B attempts to `get`, `list`, `create`, `update`, or `delete` `/users/userA/lists/list1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a `ShoppingList` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User A writes `/users/userA/lists/list1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Ghost / Shadow Field Injection**: User A creates a `ShoppingList` with extra field `isAdmin: true` or `role: "admin"` -> `PERMISSION_DENIED`.
5. **Oversized ID Poisoning**: User A attempts to create a list with 1,500-char `listId` -> `PERMISSION_DENIED` (`isValidId`).
6. **Orphaned Subcollection Write**: User A creates `/users/userA/lists/nonexistentList/items/item1` -> `PERMISSION_DENIED` (Master Gate `exists()`/`get()` fails).
7. **Immutable Field Mutation**: User A updates `ShoppingItem` changing `createdAt`, `listId`, `id`, or `ownerId` -> `PERMISSION_DENIED`.
8. **Fake Client Timestamp**: User A creates `ShoppingList` with backdated `createdAt` (`2020-01-01`) instead of `request.time` -> `PERMISSION_DENIED`.
9. **Value Poisoning (Invalid Category/UnitType)**: User A updates `ShoppingItem` setting `category: "invalid_cat"` or `unitType: "liters"` -> `PERMISSION_DENIED`.
10. **Negative / Exhaustion Number Attack**: User A updates `ShoppingItem` with `price: -50` or `quantity: -1` or 500KB `name` string -> `PERMISSION_DENIED`.
11. **Unauthenticated List Query**: Unauthenticated client runs `list` on `/users/userA/lists` -> `PERMISSION_DENIED`.
12. **Cross-Collection Parent Mismatch**: User A creates `/users/userA/lists/list1/items/item1` with `listId: "list2"` -> `PERMISSION_DENIED` (`incoming().listId == listId`).
