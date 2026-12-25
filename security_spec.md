# Nexa Arch AI — Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. PII (`email`, `name`, `photoUrl`) is isolated in `/users/{userId}` and can never be read or listed by any other user.
3. No chat session (`/users/{userId}/sessions/{sessionId}`) can be created or updated unless `ownerId == request.auth.uid` and `id == sessionId`.
4. No message (`/users/{userId}/sessions/{sessionId}/messages/{messageId}`) can exist without an existing parent session owned by `request.auth.uid`.
5. No stored image (`/users/{userId}/images/{imageId}`) can exceed `700,000` characters in `dataUrl` (keeping every document safely under Firestore's 1 MiB cap).
6. All `createdAt` and `updatedAt` timestamps must match `request.time` on write, and `createdAt`, `ownerId`, `uid`, `id`, and `sessionId` are immutable after creation.
7. Every `allow list` rule enforces ownership strictly on `userId == request.auth.uid` and `resource.data.ownerId == request.auth.uid` — never delegating filtering to the client.
8. Unknown/ghost fields are blocked on both `create` (`hasAll` + `hasOnly`) and `update` (`affectedKeys().hasOnly(...)`).
9. Document IDs are hardened with `^[a-zA-Z0-9_\-]+$` and max length `128`.
10. Array fields (`attachmentImageIds`, `generatedImageIds`) are bounded to `.size() <= 4` and element type checked when non-empty.

## 2. "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/userA`.
2. Cross-user read of `/users/userA` by `userB`.
3. Cross-user list of `/users/userA/sessions` by `userB`.
4. Unverified email (`email_verified: false`) create of `/users/userA`.
5. Identity spoofing: `userA` creates session with `ownerId: "userB"`.
6. Ghost/shadow field injection: `userA` creates profile with extra `isAdmin: true` or `isVip: true`.
7. Path/ID poisoning: session ID containing invalid characters or length > 128.
8. Oversized payload: message `content` > 100,000 chars or image `dataUrl` > 700,000 chars.
9. Client-forged timestamp: `createdAt` != `request.time` on create.
10. Immutable field mutation: updating `ownerId` or `createdAt` on an existing session or message.
11. Orphaned message creation under a nonexistent `sessionId`.
12. Value poisoning: updating message `feedback` to a boolean or integer, or updating `attachmentImageIds` with > 4 items.
