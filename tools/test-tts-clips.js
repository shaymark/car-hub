// 2.30: the ElevenLabs prayer recordings (/tts/v1) match exactly what the prayer screens speak.
// node tools/test-tts-clips.js
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');
const H = path.join(__dirname, '..') + '/';
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
function env(withBridge) {
  const calls = [];
  const win = { localStorage: { getItem() { return null; }, setItem() {} }, document: { createElement() { return {}; }, head: { appendChild() {} } } };
  win.window = win;
  if (withBridge) win.AACar = { speak(t, id) { calls.push(['speak', t, id]); }, stop() { calls.push(['stop']); }, playClips(j, id) { calls.push(['clips', JSON.parse(j), id]); } };
  const ctx = vm.createContext(win);
  for (const f of ['tts/v1/clips.js', 'common/speech.js', 'tefila/text.js', 'brachot/data.js']) vm.runInContext(fs.readFileSync(H + f, 'utf8'), ctx);
  return { win, calls };
}
const { win } = env(false), S = win.CarHubSpeech, T = win.CarHubTefila, D = win.CarHubBrachotData, C = win.CarHubTtsClips;
ok(C && C.v === 1 && C.clips.length === 15, 'clips.js has 15 clips');
ok(/elevenlabs\.io/.test(C.credit), 'credit mentions elevenlabs.io');
for (const c of C.clips) {
  ok(c.f === '/tts/v1/' + c.h + '.mp3', 'path ' + c.f);
  ok(crypto.createHash('sha1').update(c.t, 'utf8').digest('hex') === c.h, 'sha1 of text ' + c.h);
  ok(fs.existsSync(H + c.f.slice(1)) && fs.statSync(H + c.f.slice(1)).size > 20000, 'file ' + c.f);
}
const speechOf = b => b.title + '. ' + b.text + (b.answer ? ' ' + b.answer : '');
const texts = [];
for (const wv of [true, false]) for (const ret of [true, false]) texts.push(T.speechText(wv, ret));
for (const b of D.items) texts.push(speechOf(b));
for (const t of texts) { const p = S.clipPlan(S.clean(t)); ok(p && p.length === 1, 'one clip for: ' + t.slice(0, 30)); }
const all = D.items.map(speechOf).join(' ');
const pa = S.clipPlan(S.clean(all)); ok(pa && pa.length === D.items.length, 'brachot-all = ' + D.items.length + ' clips in order');
ok(S.clipPlan(S.clean('שלום עולם')) === null, 'other text has no clip');
ok(S.clipPlan(S.clean(texts[4] + ' עוד מילה')) === null, 'partial match has no clip');
// native bridge: clips go to AACar.playClips; cliperr falls back to AACar.speak of the same text; other text -> speak
const n = env(true), NS = n.win.CarHubSpeech;
ok(NS.speak(texts[0], 'tefila') === true, 'speak returns true');
let last = n.calls[n.calls.length - 1];
ok(last[0] === 'clips' && last[1].length === 1 && last[2] === 'tefila', 'native plays the clip');
n.win.__aaTtsEvent('tefila', 'cliperr');
last = n.calls[n.calls.length - 1];
ok(last[0] === 'speak' && last[1] === NS.clean(texts[0]) && last[2] === 'tefila', 'cliperr -> phone voice, same text');
ok(NS.playing() === 'tefila', 'still playing after fallback');
n.win.__aaTtsEvent('tefila', 'done'); ok(NS.playing() == null, 'done ends');
NS.speak('בדיקה של הקראה רגילה', 'x'); last = n.calls[n.calls.length - 1];
ok(last[0] === 'speak', 'non-prayer text uses phone voice');
const before = n.calls.length; n.win.__aaTtsEvent('other-id', 'cliperr'); ok(n.calls.length === before, 'cliperr for another id is ignored');
// older app without playClips -> speak as before
const o = env(true); delete o.win.AACar.playClips; o.win.CarHubSpeech.speak(texts[0], 'tefila');
ok(o.calls[o.calls.length - 1][0] === 'speak', 'old app: phone voice');
console.log(fail ? fail + ' FAILED' : 'tts clips: all ok'); process.exit(fail ? 1 : 0);
