# Security Specification: Cat Vocalization Interpreter & Community

## 1. Data Invariants
1. User profile documents (`/users/{userId}`) contain PII (`email`) and are strictly readable and writable only by the matching verified owner (`request.auth.uid == userId`).
2. User alert settings (`/users/{userId}/settings/alerts`) and sound diary logs (`/users/{userId}/soundLogs/{logId}`) belong exclusively to `{userId}` and require `userId == request.auth.uid`.
3. Shared community posts (`/communityPosts/{postId}`) contain zero PII (`email` is excluded), require `visibility == 'public'`, and enforce immutable `authorId` and `createdAt == request.time`.
4. Community likes (`/communityPosts/{postId}/likes/{likeUserId}`) and comments (`/communityPosts/{postId}/comments/{commentId}`) must reference an existing parent post and keep `likesCount` / `commentsCount` synchronized atomically via `existsAfter` / `getAfter` checks.
5. All document IDs (`userId`, `logId`, `postId`, `likeUserId`, `commentId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA`.
2. Cross-user read of `/users/userA` by `userB` (PII leak test).
3. Unverified email write to `/users/userA/soundLogs/log1` (`email_verified: false`).
4. Shadow field injection (`isAdmin: true`) on `/users/userA` creation.
5. Identity spoofing on `/communityPosts/post1` (`authorId: "someoneElse"`).
6. Oversized 10KB `translation` string in `/users/userA/soundLogs/log1`.
7. Oversized `postId` (>128 chars) or invalid characters (`post/../../evil`).
8. Fake timestamp backdating (`createdAt` != `request.time`) on `/communityPosts/post1`.
9. Non-author attempting to edit `story` on `/communityPosts/post1`.
10. Incrementing `likesCount` by +50 without creating `/likes/{uid}` atomically.
11. Creating a comment on a non-existent `/communityPosts/missingPost/comments/c1`.
12. Unconstrained list query on `/users/userA/soundLogs` by `userB`.
