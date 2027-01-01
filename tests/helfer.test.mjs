import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import { readFileSync } from 'node:fs'; import { generateKeyPairSync, createSign, createVerify } from 'node:crypto';
const code = readFileSync(new URL('../helfer/Code.gs', import.meta.url), 'utf8'), { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const HID = 'a'.repeat(20), AUS = 'gut.er.ausweis', S = s => ({ stringValue: s }), doc = (id, f) => ({ name: 'x/' + id, fields: f });
function run(when, { checks = [], pages = {} } = {}) {
  const sent = [], gone = [], asked = [], props = { SCHLUESSEL: JSON.stringify({ project_id: 'p', client_email: 'a@b', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) }, out = {}; if (pages.ki) props.GEMINI = 'k';
  const col = { people: ['mama', 'papa', 'lea'].map(i => doc(i, { name: S(i) })), checks: checks.map(c => doc(c, {})), settings: [doc('haushalt', { cook: S('mama') })], devices: ['mama', 'papa', 'lea'].map(i => doc('g-' + i, { pid: S(i), token: S('t-' + i) })) };
  const R = (c, t) => ({ getResponseCode: () => c, getContentText: () => t, getBlob: () => ({ getContentType: () => 'image/jpeg', getBytes: () => [1, 2] }) });
  const UrlFetchApp = { fetch(u, o = {}) {
    if (u.includes('/households/' + HID)) return R(o.headers.Authorization === 'Bearer gut.er.ausweis' ? 200 : 403, '{}');
    if (u.includes('generativelanguage')) { asked.push([u, JSON.parse(o.payload)]); return pages.ki && !u.includes('flash-latest') ? R(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: pages.ki }] } }] })) : R(404, 'x'); }
    if (u.includes('oauth2')) { const [h, b, s] = o.payload.assertion.split('.'); assert.ok(createVerify('RSA-SHA256').update(h + '.' + b).verify(publicKey, s, 'base64url')); return R(200, '{"access_token":"z"}'); }
    if (u.includes('fcm')) { const m = JSON.parse(o.payload).message; if (m.token === 't-papa' && pages.papaWeg) return R(404, 'UNREGISTERED'); sent.push(m); return R(200, '{}'); }
    if (u.includes('firestore')) { if (o.method === 'delete') { gone.push(u.split('/').pop()); return R(200, '{}'); } if (u.endsWith('meta/haushalt')) return R(200, JSON.stringify({ fields: { hid: S('geheim') } })); return R(200, JSON.stringify({ documents: col[u.match(/households\/geheim\/(\w+)/)[1]] })); }
    return pages[u] ? R(200, pages[u]) : R(404, '');
  } };
  class D extends Date { constructor(...a) { super(...(a.length ? a : [when])); } static now() { return +new Date(when); } }
  const f = (d, tz, p) => { const g = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value])); return p === 'u' ? String(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(g.weekday) + 1) : p === 'H' ? g.hour : `${g.year}-${g.month}-${g.day}` + (p.endsWith('HH') ? '-' + g.hour : ''); };
  const c = vm.createContext({ Date: D, UrlFetchApp, console: { log() {}, warn(x) { out.warn = x; } }, PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => props[k] = v }) }, ScriptApp: {}, ContentService: { MimeType: {}, createTextOutput: t => ({ setMimeType: () => t }) },
    Utilities: { formatDate: f, base64EncodeWebSafe: x => Buffer.from(x).toString('base64url'), base64Encode: x => Buffer.from(x).toString('base64'), computeRsaSha256Signature: (t, k) => createSign('RSA-SHA256').update(t).sign(k) } });
  vm.runInContext(code, c); return { c, sent, gone, asked, post: o => JSON.parse(c.doPost({ postData: { contents: JSON.stringify(o) } })) };
}
test('Erinnert nur, wer noch fehlt, und nur zur richtigen Zeit', () => {
  let r = run('2027-01-06T16:20:00Z', { checks: ['2027-01-11_mama'] }); r.c.stuendlich(); assert.deepEqual(r.sent.map(m => m.token), ['t-papa', 't-lea']); assert.equal(r.sent[0].data.art, 'check'); r.c.stuendlich(); assert.equal(r.sent.length, 2);
  for (const t of ['2027-01-06T15:20:00Z', '2027-01-05T16:20:00Z', '2027-01-09T16:20:00Z']) { r = run(t); r.c.stuendlich(); assert.equal(r.sent.length, 0, t); }
  r = run('2027-07-09T15:20:00Z'); r.c.stuendlich(); assert.match(r.sent[0].data.text, /18 Uhr ist Schluss/); // Sommerzeit
});
test('Freitag 18 Uhr: Zusammenfassung nur an die Köchin, tote Handys fliegen raus', () => {
  let r = run('2027-01-08T17:05:00Z', { checks: ['2027-01-11_mama', '2027-01-11_lea'] }); r.c.stuendlich(); assert.deepEqual(r.sent.map(m => m.token), ['t-mama']); assert.equal(r.sent[0].data.text, 'papa fehlt und ist nicht eingeplant.');
  r = run('2027-01-07T16:05:00Z', { pages: { papaWeg: 1 } }); r.c.stuendlich(); assert.deepEqual(r.gone, ['g-papa']);
});
test('Rezept aus Webseite, Pinterest und Instagram', () => {
  const ld = '<title>x</title><script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Erd&auml;pfelgulasch","image":["https://b/i.jpg"],"totalTime":"PT1H10M","recipeYield":"4 Portionen","recipeIngredient":["1 kg Erd&auml;pfel","2 Zwiebeln"],"recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Sch&auml;len."}]},{"@type":"HowToStep","text":"Kochen."}]}]}</script>';
  const r = run('2027-01-06T10:00:00Z', { pages: { 'https://koch.at/g': ld, 'https://b/i.jpg': 'x', 'https://pin.it/1': '<meta property="og:site_name" content="Pinterest"><meta property="og:title" content="Pin"><meta property="og:see_also" content="https://koch.at/g"> pinterest.', 'https://www.instagram.com/p/AB1/embed/captioned/': '<div class="Caption"><a class="CaptionUsername" href="#">koch</a><br>Pasta<br>200 g Nudeln<div class="CaptionComments">' } });
  const a = r.post({ hid: HID, ausweis: AUS, url: 'https://koch.at/g' }); assert.equal(a.title, 'Erdäpfelgulasch'); assert.equal(a.minutes, 70); assert.equal(a.servings, 4); assert.equal(a.steps, 'Schälen.\nKochen.'); assert.match(a.foto, /^data:image\/jpeg/);
  const p = r.post({ hid: HID, ausweis: AUS, url: 'https://pin.it/1' }); assert.equal(p.title, 'Erdäpfelgulasch'); assert.equal(p.link, 'https://koch.at/g');
  assert.match(r.post({ hid: HID, ausweis: AUS, url: 'https://www.instagram.com/p/AB1/?igsh=zz' }).text, /^Pasta\n200 g Nudeln$/);
  for (const x of [{ hid: 'falsch', ausweis: AUS }, { hid: HID, ausweis: 'fremd' }, { hid: HID }]) assert.equal(r.post({ ...x, url: 'https://koch.at/g' }).fehler, 'zugang');
});
test('KI liest Screenshots und Seiten ohne Rezeptangaben, erfindet nichts', () => {
  const gut = JSON.stringify({ gefunden: true, title: 'Pasta', minutes: 15, servings: 2, ingredients: ['200 g Nudeln', '1 <b>Zwiebel</b>'], steps: ['Kochen.'] }), bild = 'data:image/jpeg;base64,AAAA';
  let r = run('2027-01-06T10:00:00Z', { pages: { ki: gut } }), a = r.post({ hid: HID, ausweis: AUS, bilder: [bild, 'kaputt'] }); assert.equal(a.ingredients, '200 g Nudeln\n1 Zwiebel'); assert.equal(r.asked.length, 2); assert.equal(r.asked[1][1].contents[0].parts.length, 2);
  r = run('2027-01-06T10:00:00Z', { pages: { ki: gut, 'https://blog.at/x': '<title>Mein Blog</title><script>boese()</script><p>Man nimmt 200 g Nudeln und eine Zwiebel, kocht alles und serviert es heiß.</p>' } }); a = r.post({ hid: HID, ausweis: AUS, url: 'https://blog.at/x' }); assert.equal(a.title, 'Pasta'); assert.equal(a.seite, undefined); assert.doesNotMatch(r.asked[0][1].contents[0].parts[0].text, /boese/);
  r = run('2027-01-06T10:00:00Z', { pages: { ki: '{"gefunden":false}' } }); assert.equal(r.post({ hid: HID, ausweis: AUS, bilder: [bild] }).ingredients, undefined);
  r = run('2027-01-06T10:00:00Z', { pages: { ki: gut } }); r.post({ hid: HID, ausweis: AUS, url: 'https://www.instagram.com/p/GESPERRT/' }); assert.equal(r.asked.length, 0);
  r = run('2027-01-06T10:00:00Z', { pages: { ki: gut } }); assert.equal(r.post({ hid: HID, ausweis: 'fremd', bilder: [bild] }).fehler, 'zugang'); assert.equal(r.asked.length, 0);
});
