#!/usr/bin/env node
// בדיקות יחידה לרשימת המורשים ולחילוץ אימייל מ-id_token (בלי סודות ובלי רשת).
const assert = require('assert');
const { parseAllowed, isAllowed, emailFromIdToken } = require('../api/yt-allow');

function jwt(payload) {
  const h = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return h + '.' + p + '.sig';
}

assert.deepStrictEqual(parseAllowed(''), []);
assert.deepStrictEqual(parseAllowed('   '), []);
assert.deepStrictEqual(parseAllowed('shaymark@gmail.com'), ['shaymark@gmail.com']);
assert.deepStrictEqual(parseAllowed(' ShayMark@Gmail.com , friend@example.com; other@x.com '),
  ['shaymark@gmail.com', 'friend@example.com', 'other@x.com']);
assert.deepStrictEqual(parseAllowed('a@b.com\nc@d.com'), ['a@b.com', 'c@d.com']);

assert.strictEqual(isAllowed('shaymark@gmail.com', 'shaymark@gmail.com'), true);
assert.strictEqual(isAllowed('ShayMark@Gmail.COM', 'shaymark@gmail.com'), true);
assert.strictEqual(isAllowed(' friend@ex.com ', 'a@b.com,friend@ex.com'), true);
assert.strictEqual(isAllowed('nobody@x.com', 'shaymark@gmail.com'), false);
assert.strictEqual(isAllowed('shaymark@gmail.com', ''), false); // רשימה ריקה = חסום לכולם
assert.strictEqual(isAllowed('', 'shaymark@gmail.com'), false);
assert.strictEqual(isAllowed(null, 'shaymark@gmail.com'), false);
assert.strictEqual(isAllowed('shaymark@gmail.com', []), false);

assert.strictEqual(emailFromIdToken(jwt({ email: 'shaymark@gmail.com', email_verified: true })), 'shaymark@gmail.com');
assert.strictEqual(emailFromIdToken(jwt({ email: 'shaymark@gmail.com' })), 'shaymark@gmail.com');
assert.strictEqual(emailFromIdToken(jwt({ email: 'x@y.com', email_verified: false })), '');
assert.strictEqual(emailFromIdToken(jwt({ email_verified: true })), '');
assert.strictEqual(emailFromIdToken('not-a-jwt'), '');
assert.strictEqual(emailFromIdToken(''), '');
assert.strictEqual(emailFromIdToken(null), '');

console.log('ok  —  allowlist / id_token checks passed');

// סימולציית החלטת poll: טוקן מדומה + רשימה
function decide(idToken, list) {
  const email = emailFromIdToken(idToken);
  return isAllowed(email, list) ? 'done' : 'not_allowed';
}
assert.strictEqual(decide(jwt({ email: 'shaymark@gmail.com', email_verified: true }), 'shaymark@gmail.com'), 'done');
assert.strictEqual(decide(jwt({ email: 'friend@example.com', email_verified: true }), 'shaymark@gmail.com'), 'not_allowed');
assert.strictEqual(decide(jwt({ email: 'shaymark@gmail.com', email_verified: false }), 'shaymark@gmail.com'), 'not_allowed');
assert.strictEqual(decide(jwt({ email: 'shaymark@gmail.com' }), ''), 'not_allowed');
assert.strictEqual(decide('broken', 'shaymark@gmail.com'), 'not_allowed');
console.log('ok  —  poll allow/deny decisions passed');
