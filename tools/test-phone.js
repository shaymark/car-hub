// Unit tests: speed-dial contact storage.
// usage: node tools/test-phone.js
'use strict';
const S = require('../phone/store');

let fail = 0;
function ok(name, cond, extra) {
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (extra ? '  ' + extra : ''));
  if (!cond) fail = 1;
}

console.log('# phone numbers');
ok('keeps leading plus', S.cleanPhone('+972-50-123-4567') === '+972501234567');
ok('strips separators', S.cleanPhone('050-123 4567') === '0501234567');
ok('empty stays empty', S.cleanPhone('   ') === '' && S.cleanPhone(null) === '');
ok('tel href', S.telHref('050-1111111') === 'tel:0501111111');

console.log('# normalize');
ok('garbage is empty', S.normalize('not-json').length === 0 && S.normalize({ a: 1 }).length === 0 && S.normalize(null).length === 0);
ok('drops nameless and short numbers', S.normalize([{ name: '', phone: '0501234567' }, { name: 'א', phone: '12' }, { name: 'דנה', phone: '0501111111' }]).length === 1);
const n = S.normalize('[{"id":"a","name":"  דנה  כהן ","phone":"050-111-2222","emoji":"👩","color":"#0f766e"},{"id":"a","name":"כפול","phone":"0503333333"}]');
ok('trims, cleans phone, drops duplicate id', n.length === 1 && n[0].name === 'דנה כהן' && n[0].phone === '0501112222' && n[0].emoji === '👩' && n[0].color === '#0f766e');
ok('bad color falls back', S.normalize([{ id: 'b', name: 'יוסי', phone: '0521234567', color: 'red' }])[0].color === S.COLORS[0]);

console.log('# upsert / remove');
let list = [];
let r = S.upsert(list, { name: '', phone: '0501234567' });
ok('name required', r.ok === false && r.error === 'name');
r = S.upsert(list, { name: 'נועה', phone: '12' });
ok('phone required', r.ok === false && r.error === 'phone');
r = S.upsert(list, { name: 'נועה', phone: '054-000-1122', emoji: '⭐', color: '#b45309' });
ok('add contact', r.ok === true && r.list.length === 1 && r.list[0].phone === '0540001122' && r.contact.id);
list = r.list;
const id = r.contact.id;
r = S.upsert(list, { id: id, name: 'נועה לוי', phone: '+972540001122', emoji: '', color: '#1d4ed8' });
ok('edit keeps id and updates fields', r.ok && r.list.length === 1 && r.list[0].id === id && r.list[0].name === 'נועה לוי' && r.list[0].phone === '+972540001122');
list = r.list;
r = S.upsert(list, { name: 'אבי', phone: '0527654321' });
ok('second contact appended', r.ok && r.list.length === 2 && r.list[0].id === id);
list = r.list;
list = S.remove(list, id);
ok('delete by id', list.length === 1 && list[0].name === 'אבי');
ok('delete missing id is a no-op', S.remove(list, 'nope').length === 1);
ok('round trip json', S.normalize(JSON.stringify(list))[0].phone === '0527654321');

if (fail) { console.log('FAILED'); process.exit(1); }
console.log('ALL PASSED');
