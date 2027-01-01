# RUBAIYA PHARMACY — Security Specification

## 1. Data Invariants
1. **Catalog Isolation**: Public `/products/{productId}` MUST NOT store internal `purchasePrice`, supplier IDs, or supplier names. Those live exclusively in `/productInternals/{productId}` (admin-only).
2. **Order Privacy & Integrity**: A customer can only create an order with `customerUid == request.auth.uid`, `paymentStatus == 'pending'` (for online/COD orders), and `status == 'Pending'`. Only admins can mark payments verified (`paid`), approve credit, or advance fulfillment states.
3. **Immutable Accounting**: Posted `/journalEntries/{entryId}` cannot be deleted or mutated once posted, and must satisfy `totalDebit == totalCredit`.
4. **Admin Verification**: Admin privilege requires either `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified owner email `rasidulhasanifty@gmail.com` with `request.auth.token.email_verified == true`.
5. **PII Protection**: `/customers`, `/users/{userId}`, `/users/{userId}/addresses`, and `/orders` are strictly restricted to owner or admin. No blanket `isSignedIn()` reads.
6. **ID & Payload Bounds**: Every single-doc operation validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string check enforces `.size()`.

## 2. Adversarial Test Matrix (Dirty Dozen)
1. Unauthenticated read on `/customers/c1` -> DENIED
2. Unauthenticated read on `/orders/o1` -> DENIED
3. Customer A reading Customer B's order `/orders/orderB` -> DENIED
4. Customer creating order with spoofed `customerUid: "otherUser"` -> DENIED
5. Customer creating order with `paymentStatus: "paid"` directly -> DENIED
6. Customer writing shadow field `{ isAdmin: true }` to `/users/uid` -> DENIED
7. Unverified email matching owner email reading `/productInternals/p1` -> DENIED
8. Customer attempting to delete a posted `/journalEntries/j1` -> DENIED
9. Customer attempting to list all `/orders` without `customerUid == auth.uid` -> DENIED
10. Customer attempting to read `/batches/b1` or `/suppliers/s1` -> DENIED
11. Injecting 1500-char junk document ID into `/orders/{id}` -> DENIED
12. Creating a `/journalEntries` doc where `totalDebit != totalCredit` -> DENIED
