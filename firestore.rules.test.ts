/**
 * CSM Memory lane Firestore Security Rules Verification Specification
 * Covers all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated collection read',
    path: '/archiveCollections/col-1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Master Admin email spoof',
    path: '/vaultProfiles/victim-uid',
    operation: 'get',
    auth: { uid: 'attacker', email: 'shaikmukthar125@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user PII profile read',
    path: '/vaultProfiles/victim-uid',
    operation: 'get',
    auth: { uid: 'attacker', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-role escalation on profile create',
    path: '/vaultProfiles/attacker',
    operation: 'create',
    auth: { uid: 'attacker', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      role: 'master_admin',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow field injection on collection create',
    path: '/archiveCollections/col-shadow',
    operation: 'create',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    payload: {
      name: 'Trips',
      slug: 'trips',
      description: 'Valid',
      sortOrder: 1,
      createdBy: 'master',
      ghostAdminFlag: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Oversized document ID poisoning',
    path: `/archiveCollections/${'a'.repeat(160)}`,
    operation: 'create',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized description denial-of-wallet write',
    path: '/archiveMedia/m-oversized',
    operation: 'create',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    payload: {
      title: 'Test',
      description: 'x'.repeat(2500),
      mediaType: 'photo',
      collectionId: 'col-1',
      uploadedBy: 'master',
      eventDate: '2025-05-01',
      isFeatured: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned media referencing non-existent collection',
    path: '/archiveMedia/m-orphan',
    operation: 'create',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    payload: {
      title: 'Orphan',
      description: 'Missing parent',
      mediaType: 'photo',
      collectionId: 'non-existent-collection',
      uploadedBy: 'master',
      eventDate: '2025-05-01',
      isFeatured: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Identity spoofing on media uploadedBy',
    path: '/archiveMedia/m-spoof',
    operation: 'create',
    auth: { uid: 'media-1', email: 'media@example.com', email_verified: true },
    payload: {
      title: 'Spoofed',
      description: 'Spoofed author',
      mediaType: 'photo',
      collectionId: 'col-1',
      uploadedBy: 'other-user-uid',
      eventDate: '2025-05-01',
      isFeatured: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Forged historical timestamp on audit log',
    path: '/archiveAuditLogs/log-forged',
    operation: 'create',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    payload: {
      actorUid: 'master',
      actorLabel: 'Master Admin',
      action: 'FORGED',
      details: 'Fake date',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Audit log mutation attempt',
    path: '/archiveAuditLogs/log-1',
    operation: 'update',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    payload: { details: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit log deletion attempt',
    path: '/archiveAuditLogs/log-1',
    operation: 'delete',
    auth: { uid: 'master', email: 'shaikmukthar125@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
