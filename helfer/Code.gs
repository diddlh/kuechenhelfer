// Küchenhelfer: schickt Erinnerungen und liest Rezepte aus Links. Läuft kostenlos in deinem Google-Konto.
// Einrichtung: siehe ANLEITUNG.md. Der Dienstschlüssel liegt nur in den Skripteigenschaften, nie hier im Code.
// Wochentag (1 = Montag) und Stunde, zu der erinnert wird. Nur wer noch fehlt, bekommt etwas.
const ZEITEN = { 3: [17], 4: [17], 5: [9, 13, 16, 17] };
const ABSCHLUSS = { tag: 5, stunde: 18 }; // Freitag 18 Uhr: Zusammenfassung für die Köchin oder den Koch

// Einmal ausführen: prüft den Schlüssel, startet den Zeitplan und schickt eine Probe an alle Handys.
function einrichten() {
  ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'stuendlich') ScriptApp.deleteTrigger(t); });
  const h = haushalt();
  ScriptApp.newTrigger('stuendlich').timeBased().everyHours(1).create();
  const n = senden(h, liste(h, 'devices'), 'Erinnerungen sind eingeschaltet', 'So meldet sich der Küchenhelfer, wenn dein Eintrag fehlt.', '');
  console.log('Fertig. Probe an ' + n + ' Handy(s) geschickt.');
}

function stuendlich() {
  const jetzt = new Date(), tz = 'Europe/Vienna', tag = +Utilities.formatDate(jetzt, tz, 'u'), stunde = +Utilities.formatDate(jetzt, tz, 'H');
  const schluss = tag === ABSCHLUSS.tag && stunde === ABSCHLUSS.stunde;
  if (!schluss && !(ZEITEN[tag] || []).includes(stunde)) return;
  const P = PropertiesService.getScriptProperties(), marke = Utilities.formatDate(jetzt, tz, 'yyyy-MM-dd-HH');
  if (P.getProperty('ZULETZT') === marke) return;
  const montag = Utilities.formatDate(new Date(jetzt.getTime() + (8 - tag) * 864e5), tz, 'yyyy-MM-dd');
  const h = haushalt(), leute = liste(h, 'people'), da = liste(h, 'checks').map(c => c.id), geraete = liste(h, 'devices');
  const fehlt = leute.filter(p => !da.includes(montag + '_' + p.id));
  if (schluss) {
    const s = liste(h, 'settings').find(x => x.id === 'haushalt') || {}, koch = s.cook || (leute[0] || {}).id;
    const text = fehlt.length ? fehlt.map(p => p.name).join(' und ') + (fehlt.length === 1 ? ' fehlt und ist' : ' fehlen und sind') + ' nicht eingeplant.' : 'Alle haben eingetragen.';
    senden(h, geraete.filter(g => g.pid === koch), 'Die nächste Woche kann geplant werden', text, 'plan');
  } else fehlt.forEach(p => senden(h, geraete.filter(g => g.pid === p.id), p.name + ', wann isst du nächste Woche mit?',
    tag === 5 ? 'Um 18 Uhr ist Schluss. Ohne Häkchen kein Teller.' : 'Dauert 10 Sekunden. Zeit ist bis Freitag 18 Uhr.', 'check'));
  P.setProperty('ZULETZT', marke);
}

function senden(h, geraete, titel, text, art) {
  let n = 0;
  geraete.forEach(g => {
    const r = api('https://fcm.googleapis.com/v1/projects/' + schluessel().project_id + '/messages:send', 'post',
      { message: { token: g.token, data: { titel: titel, text: text, art: art }, webpush: { headers: { Urgency: 'high', TTL: '10800' } } } });
    if (r.code === 200) n++;
    else if (r.code === 404 || /UNREGISTERED/.test(r.text)) api(basis() + '/' + h + '/devices/' + g.id, 'delete'); // Handy gibt es nicht mehr
    else console.warn('Senden fehlgeschlagen: ' + r.code + ' ' + r.text.slice(0, 300));
  });
  return n;
}

// ---------- Datenbank ----------
const basis = () => 'https://firestore.googleapis.com/v1/projects/' + schluessel().project_id + '/databases/(default)/documents';
function haushalt() { const r = api(basis() + '/meta/haushalt', 'get'); if (r.code !== 200) throw new Error('Kein Haushalt gefunden (' + r.code + '). Zuerst in der App anmelden.'); return 'households/' + wert(JSON.parse(r.text).fields.hid); }
function liste(h, art) {
  const out = []; let seite = '';
  do {
    const r = api(basis() + '/' + h + '/' + art + '?pageSize=300' + (seite ? '&pageToken=' + encodeURIComponent(seite) : ''), 'get');
    if (r.code !== 200) throw new Error(art + ' nicht lesbar: ' + r.code);
    const j = JSON.parse(r.text); (j.documents || []).forEach(d => { const o = { id: d.name.split('/').pop() }; Object.keys(d.fields || {}).forEach(k => o[k] = wert(d.fields[k])); out.push(o); }); seite = j.nextPageToken;
  } while (seite);
  return out;
}
const wert = f => f.stringValue !== undefined ? f.stringValue : f.integerValue !== undefined ? +f.integerValue : f.booleanValue;
function schluessel() { const s = PropertiesService.getScriptProperties().getProperty('SCHLUESSEL'); if (!s) throw new Error('Die Skripteigenschaft SCHLUESSEL fehlt.'); return JSON.parse(s); }
let zugang = '';
function token() {
  if (zugang) return zugang;
  const k = schluessel(), t = Math.floor(Date.now() / 1000), b = o => Utilities.base64EncodeWebSafe(typeof o === 'string' ? o : JSON.stringify(o)).replace(/=+$/, '');
  const roh = b({ alg: 'RS256', typ: 'JWT' }) + '.' + b({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3000 });
  const jwt = roh + '.' + Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(roh, k.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Der Dienstschlüssel wird nicht angenommen.');
  return zugang = JSON.parse(r.getContentText()).access_token;
}
function api(url, method, body) {
  const o = { method: method, headers: { Authorization: 'Bearer ' + token() }, muteHttpExceptions: true };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  const r = UrlFetchApp.fetch(url, o); return { code: r.getResponseCode(), text: r.getContentText() };
}

// ---------- Rezepte aus Links ----------
// Nur wer den geheimen Haushaltscode kennt, bekommt eine Antwort.
function doPost(e) {
  let a; try { const q = JSON.parse(e.postData.contents); a = haushalt() === 'households/' + q.hid ? rezept(String(q.url)) : { fehler: 'zugang' }; } catch (x) { console.warn(x); a = { fehler: 'lesen' }; }
  return ContentService.createTextOutput(JSON.stringify(a)).setMimeType(ContentService.MimeType.JSON);
}
function rezept(url) {
  if (!/^https?:\/\//i.test(url)) return { fehler: 'lesen' };
  const insta = url.match(/instagram\.com\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/i); let a;
  if (insta) {
    a = ausSeite(laden(url));
    const x = laden('https://www.instagram.com/' + insta[1] + '/' + insta[2] + '/embed/captioned/'), m = x.match(/class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments/i);
    if (m) a.text = klar(m[1].replace(/<a class="CaptionUsername[\s\S]*?<\/a>/i, '').replace(/<br\s*\/?>/gi, '\n'));
    if (/^(login|instagram|anmelden)/i.test(a.title || '') || !a.text) a.title = '';
  } else {
    const html = laden(url); a = ausSeite(html);
    // Pinterest zeigt meist nur ein Bild. Das Rezept steht auf der verlinkten Seite.
    if (!a.ingredients && /pinterest\.|pin\.it/i.test(url + html.slice(0, 3000))) {
      const q = meta(html, 'og:see_also') || meta(html, 'pinterestapp:source') || ((html.match(/"link":\s*"(https?:[^"]+)"/) || [])[1] || '').replace(/\\u002F|\\\//g, '/');
      if (/^https?:\/\//.test(q) && !/pinterest\./.test(q)) { const b = ausSeite(laden(q)); if (b.ingredients || !a.title) { b.image = b.image || a.image; b.link = q; a = b; } }
    }
  }
  a.link = a.link || url.replace(/[?&](igsh|igshid|utm_[a-z]+)=[^&]*/g, '');
  if (a.image) { a.foto = bild(a.image); delete a.image; }
  return a;
}
function laden(url) { try { const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'Accept-Language': 'de' } }); return r.getResponseCode() < 400 ? r.getContentText() : ''; } catch (x) { return ''; } }
function bild(url) { try { const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), b = r.getBlob(), d = b.getBytes(); return r.getResponseCode() === 200 && /^image\/(jpe?g|png|webp)/.test(b.getContentType()) && d.length < 4e6 ? 'data:' + b.getContentType().split(';')[0] + ';base64,' + Utilities.base64Encode(d) : ''; } catch (x) { return ''; } }
const ZEICHEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–' };
const klar = s => String(s == null ? '' : s).replace(/<br\s*\/?>|<\/(p|li|div)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&(\w+);/g, (m, n) => ZEICHEN[n] || m).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
function meta(html, name) {
  const t = (html.match(/<meta\b[^>]*>/gi) || []).find(t => new RegExp('(?:property|name)=["\']' + name.replace('.', '\\.') + '["\']', 'i').test(t)), m = t && t.match(/content=(?:"([^"]*)"|'([^']*)')/i);
  return m ? klar(m[1] || m[2]) : '';
}
function ausSeite(html) {
  const a = { title: meta(html, 'og:title') || klar((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]), image: meta(html, 'og:image'), text: meta(html, 'og:description') };
  const r = (html.match(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || []).map(s => { try { return finde(JSON.parse(s.replace(/^<script[^>]*>|<\/script>$/gi, ''))); } catch (x) { return null; } }).find(Boolean);
  if (!r) return a;
  const min = s => { const m = String(s || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; };
  const erst = x => Array.isArray(x) ? x[0] : x, img = erst(r.image);
  return { title: klar(r.name) || a.title, image: (img && (img.url || img)) || a.image, text: '',
    ingredients: [].concat(r.recipeIngredient || r.ingredients || []).map(x => klar(x).replace(/\n/g, ' ')).filter(Boolean).join('\n'), steps: schritte(r.recipeInstructions).join('\n'),
    minutes: min(r.totalTime) || min(r.prepTime) + min(r.cookTime) || null, servings: +((String(erst(r.recipeYield) || '').match(/\d+/) || [])[0]) || null };
}
function finde(o) {
  if (!o || typeof o !== 'object') return null;
  if ([].concat(o['@type'] || []).includes('Recipe')) return o;
  for (const x of Array.isArray(o) ? o : [].concat(o['@graph'] || [], o.mainEntity || [])) { const r = finde(x); if (r) return r; }
  return null;
}
const schritte = x => !x ? [] : typeof x === 'string' ? klar(x).split('\n').map(s => s.trim()).filter(Boolean) : Array.isArray(x) ? x.reduce((l, y) => l.concat(schritte(y)), []) : x.itemListElement ? schritte(x.itemListElement) : schritte(x.text || x.name);
