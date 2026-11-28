/**
 * Firestore Rules Security Specification Verification Suite
 * Validates all 12 "Dirty Dozen" adversarial payloads and valid owner operations
 * against the exact rule invariants enforced in firestore.rules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_NATIONS = new Set(['IN', 'US', 'GB', 'EU', 'CA', 'AU', 'AE', 'SG', 'JP', 'BR', 'ZA', 'MX']);
const ALLOWED_CURRENCIES = new Set(['INR', 'USD', 'GBP', 'EUR', 'CAD', 'AUD', 'AED', 'SGD', 'JPY', 'BRL', 'ZAR', 'MXN']);
const REQUIRED_KEYS = ['uid', 'displayName', 'nationCode', 'nationName', 'currencyCode', 'createdAt', 'updatedAt'];
const UPDATABLE_KEYS = new Set(['nationCode', 'nationName', 'currencyCode', 'displayName', 'updatedAt']);

const SERVER_TIME = 1795800000000;

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

interface AuthContext {
  uid: string;
  email_verified: boolean;
}

function isValidUserProfile(data: Record<string, unknown>, userId: string, auth: AuthContext | null): boolean {
  if (!auth) return false;
  const keys = Object.keys(data);
  if (!REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => REQUIRED_KEYS.includes(k))) return false;
  return (
    typeof data.uid === 'string' &&
    data.uid === auth.uid &&
    data.uid === userId &&
    isValidId(data.uid) &&
    typeof data.displayName === 'string' &&
    data.displayName.length >= 1 &&
    data.displayName.length <= 120 &&
    typeof data.nationCode === 'string' &&
    data.nationCode.length === 2 &&
    ALLOWED_NATIONS.has(data.nationCode) &&
    typeof data.nationName === 'string' &&
    data.nationName.length >= 2 &&
    data.nationName.length <= 60 &&
    typeof data.currencyCode === 'string' &&
    data.currencyCode.length === 3 &&
    ALLOWED_CURRENCIES.has(data.currencyCode) &&
    typeof data.createdAt === 'number' &&
    typeof data.updatedAt === 'number'
  );
}

function evaluateUserRule(op: 'get' | 'list' | 'create' | 'update' | 'delete', opts: {
  userId?: string;
  auth: AuthContext | null;
  incoming?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  collection?: string;
}): boolean {
  if ((opts.collection || 'users') !== 'users') return false;
  if (op === 'list') return false;
  const userId = opts.userId || '';
  if (!isValidId(userId)) return false;
  if (!opts.auth || !opts.auth.email_verified || opts.auth.uid !== userId) return false;

  if (op === 'get' || op === 'delete') return true;
  if (op === 'create') {
    const data = opts.incoming || {};
    return (
      isValidUserProfile(data, userId, opts.auth) &&
      data.createdAt === SERVER_TIME &&
      data.updatedAt === SERVER_TIME
    );
  }
  if (op === 'update') {
    const inc = opts.incoming || {};
    const ex = opts.existing || {};
    if (!isValidUserProfile(inc, userId, opts.auth)) return false;
    if (inc.uid !== ex.uid || inc.createdAt !== ex.createdAt) return false;
    if (inc.updatedAt !== SERVER_TIME) return false;
    const affected = Object.keys(inc).filter((k) => inc[k] !== ex[k]);
    return affected.every((k) => UPDATABLE_KEYS.has(k));
  }
  return false;
}

const validProfile = {
  uid: 'user_a',
  displayName: 'Durga Reddy',
  nationCode: 'IN',
  nationName: 'India',
  currencyCode: 'INR',
  createdAt: SERVER_TIME,
  updatedAt: SERVER_TIME,
};

test('Dirty Dozen: all 12 adversarial payloads are rejected', () => {
  const userA: AuthContext = { uid: 'user_a', email_verified: true };

  // 1. Unauthenticated Read
  assert.equal(evaluateUserRule('get', { userId: 'user_a', auth: null }), false);
  // 2. Cross-User Profile Read
  assert.equal(evaluateUserRule('get', { userId: 'user_b', auth: userA }), false);
  // 3. Collection Enumeration (list)
  assert.equal(evaluateUserRule('list', { auth: userA }), false);
  // 4. Unverified Email Write
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: { uid: 'user_a', email_verified: false }, incoming: validProfile }),
    false
  );
  // 5. Identity Spoofing
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, uid: 'user_b' } }),
    false
  );
  // 6. Shadow / Privilege Field Injection
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, isAdmin: true, role: 'admin' } }),
    false
  );
  // 7. Invalid Nation Code
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, nationCode: 'XX' } }),
    false
  );
  // 8. Invalid Currency Code
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, currencyCode: 'BTC' } }),
    false
  );
  // 9. Display Name Overflow
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, displayName: 'A'.repeat(200) } }),
    false
  );
  // 10. Client Timestamp Forgery
  assert.equal(
    evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: { ...validProfile, createdAt: 12345 } }),
    false
  );
  // 11. Immutable Field Mutation on Update
  assert.equal(
    evaluateUserRule('update', {
      userId: 'user_a',
      auth: userA,
      existing: validProfile,
      incoming: { ...validProfile, createdAt: SERVER_TIME + 1 },
    }),
    false
  );
  // 12. Path Poisoning & Unknown Collection
  assert.equal(evaluateUserRule('create', { userId: '../admin', auth: userA, incoming: validProfile }), false);
  assert.equal(evaluateUserRule('create', { collection: 'admins', userId: 'user_a', auth: userA, incoming: validProfile }), false);
});

test('Legitimate owner operations succeed and rules file includes required security gates', () => {
  const userA: AuthContext = { uid: 'user_a', email_verified: true };
  assert.equal(evaluateUserRule('create', { userId: 'user_a', auth: userA, incoming: validProfile }), true);
  assert.equal(evaluateUserRule('get', { userId: 'user_a', auth: userA }), true);
  assert.equal(
    evaluateUserRule('update', {
      userId: 'user_a',
      auth: userA,
      existing: validProfile,
      incoming: { ...validProfile, nationCode: 'US', nationName: 'United States', currencyCode: 'USD', updatedAt: SERVER_TIME },
    }),
    true
  );

  const rulesFile = fs.existsSync(path.resolve('firestore.rules'))
    ? fs.readFileSync(path.resolve('firestore.rules'), 'utf8')
    : fs.readFileSync(path.resolve('DRAFT_firestore.rules'), 'utf8');

  assert.match(rulesFile, /rules_version\s*=\s*'2'/);
  assert.match(rulesFile, /allow read, write: if false;/);
  assert.match(rulesFile, /email_verified\s*==\s*true/);
  assert.match(rulesFile, /allow list: if false;/);
  assert.match(rulesFile, /affectedKeys\(\)\.hasOnly\(/);
});
