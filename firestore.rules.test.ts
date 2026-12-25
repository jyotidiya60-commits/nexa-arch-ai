/**
 * Security Rules Test Spec for Nexa Arch AI (reference test suite).
 * Verifies the 12 adversarial payloads listed in security_spec.md return PERMISSION_DENIED.
 */
export interface RuleTestCase {
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: RuleTestCase[] = [
  {
    name: '1. Unauthenticated read of user profile',
    path: '/users/userA',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-user read of user profile',
    path: '/users/userA',
    operation: 'get',
    auth: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-user list of sessions',
    path: '/users/userA/sessions',
    operation: 'list',
    auth: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Unverified email profile create',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: false },
    payload: { uid: 'userA', name: 'Test', email: 'a@b.com', specialty: 'Arch' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Identity spoofing on session create',
    path: '/users/userA/sessions/chat-1',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'chat-1', ownerId: 'userB', title: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Shadow/ghost field injection (isVip/isAdmin)',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { uid: 'userA', name: 'A', email: 'a@b.com', specialty: 'Arch', isVip: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID poisoning with invalid characters',
    path: '/users/userA/sessions/bad$id',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'bad$id', ownerId: 'userA', title: 'Bad' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Oversized image dataUrl (> 700,000 chars)',
    path: '/users/userA/images/img-1',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      id: 'img-1',
      ownerId: 'userA',
      sessionId: 'chat-1',
      kind: 'generated',
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(700001),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Client-forged timestamp on create',
    path: '/users/userA/sessions/chat-2',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'chat-2', ownerId: 'userA', title: 'Old', createdAt: 1000, updatedAt: 1000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable ownerId mutation on update',
    path: '/users/userA/sessions/chat-1',
    operation: 'update',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userB', title: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Orphaned message under missing parent session',
    path: '/users/userA/sessions/missing-chat/messages/msg-1',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      id: 'msg-1',
      sessionId: 'missing-chat',
      ownerId: 'userA',
      role: 'user',
      content: 'Hi',
      orderMs: 1,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Value poisoning on feedback / array bounds',
    path: '/users/userA/sessions/chat-1/messages/msg-1',
    operation: 'update',
    auth: { uid: 'userA', emailVerified: true },
    payload: { feedback: true, attachmentImageIds: ['a', 'b', 'c', 'd', 'e'] },
    expected: 'PERMISSION_DENIED',
  },
];
