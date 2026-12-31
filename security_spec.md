# Security Specification — M D Sales Corporation Catalogue & Quotation

## Data Invariants
1. All business collections (`categories`, `products`, `product_images`, `product_history`, `quotations`, `quotations/{id}/items`, `settings`, `import_logs`) require an authenticated, email-verified administrator or authorized staff member (`isAuthorized()`).
2. Unverified accounts (`email_verified == false`) and unauthenticated callers are strictly denied access to all documents, preventing email spoofing against the bootstrapped owner email.
3. Document IDs on single-document operations must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. Quotation line items live in a subcollection `/quotations/{quotationId}/items/{itemId}` and require parent quotation existence via `exists()` on create.
6. Product images are compressed thumbnails strictly bounded to `<= 160000` characters (`dataUrl`) and validated mime types (`image/jpeg`, `image/png`, `image/webp`).
7. Only the bootstrapped owner or an `admin` role in `/admins/{uid}` can manage `/admins/{uid}` records. Self-escalation of roles is strictly blocked.
8. Every write validator enforces both `keys().hasAll(...)` and `keys().hasOnly(...)` to block shadow fields.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/products/prod1` -> DENIED (`!isVerified()`).
2. Spoofed admin email with `email_verified: false` reading `/quotations` -> DENIED (`email_verified == true` check fails).
3. Non-admin authenticated user creating `/categories/pvc` -> DENIED (`!isAuthorized()`).
4. Shadow field injection `{ name: "PVC", ..., isAdmin: true }` on `/categories/pvc` -> DENIED (`keys().hasOnly(...)`).
5. Oversized ID `/products/{150-char-string}` -> DENIED (`!isValidId(productId)`).
6. Negative selling rate `{ sellingRate: -100 }` on `/products/p1` -> DENIED (`data.sellingRate >= 0`).
7. Forged timestamp `{ createdAt: "2020-01-01T00:00:00Z" }` on create -> DENIED (`data.createdAt == request.time`).
8. Mutating `ownerId` during update on `/products/p1` -> DENIED (`incoming().ownerId == existing().ownerId`).
9. Uploading 500KB base64 image in `/product_images/img1` -> DENIED (`data.dataUrl.size() <= 160000`).
10. Creating orphaned quotation item `/quotations/missing_quote/items/i1` -> DENIED (`!exists(parent)`).
11. Staff user modifying `/admins/staffUid` to `role: "admin"` -> DENIED (`!isOwnerAdmin()`).
12. Deleting `/settings/business` as non-owner -> DENIED (deletes disallowed on `/settings/{id}`).
