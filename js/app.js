import * as L from './logic.js';
import { localStore, cloud, newId } from './store.js';
import { firebaseConfig, pushKey, helferUrl, erinnerungen, testphase } from './config.js';
import { BASICS, RECIPES, TASTES } from './seed.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ls = { get(k) { try { return localStorage.getItem('kh-' + k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem('kh-' + k) : localStorage.setItem('kh-' + k, v); } catch { /* ohne Speicher weiter */ } } };
const COLORS = ['#4a6a7c', '#8a5d6b', '#5f7357', '#8b6634', '#6a5f86', '#7c4f42', '#3f7573', '#a04f4a', '#4f5f9a', '#5d5f63'];
const CNAME = ['Blaugrau', 'Beere', 'Salbei', 'Ocker', 'Lavendel', 'Ton', 'Petrol', 'Ziegel', 'Blau', 'Graphit'];
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MN = { f: 'Früh', m: 'Mittag', a: 'Abend' }, MS = ['f', 'm', 'a'];
const today = () => L.iso(new Date());
const fmt = (d, o = { day: 'numeric', month: 'long' }) => L.toDate(d).toLocaleDateString('de-AT', o);
const shortDate = d => `${+d.slice(8)}.${+d.slice(5, 7)}.`;
const dayCls = d => L.holiday(d) ? 'holi' : L.weekday(d) > 4 ? 'we' : '';
const dayTag = d => `<span class="dt ${dayCls(d)}"><b>${DAYS[L.weekday(d)].slice(0, 2)}</b><small>${shortDate(d)}</small></span>`;
const dayName = d => DAYS[L.weekday(d)];
const weekName = m => `${L.toDate(m).getDate()}.${m.slice(0, 7) === L.addDays(m, 6).slice(0, 7) ? '' : ' ' + fmt(m, { month: 'long' })} bis ${fmt(L.addDays(m, 6))}`;

let store = null, backend = null, user = null, tab = '', recQ = '', recCat = '', swapCat = 'top', recMeal = '', drag = null, slow = false, planWeek = null, checkWeek = null;
const ui = {};               // Zustand des offenen Fensters
let draft = null;            // Häkchen, die noch nicht gespeichert sind
const D = () => store.data;
const rows = c => Object.entries(D()[c]).map(([id, o]) => ({ ...o, id }));
const people = () => rows('people').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const person = id => D().people[id] && { ...D().people[id], id };
const recipe = id => D().recipes[id] && { ...D().recipes[id], id };
const me = () => { const id = ls.get('ich'); return D().people[id] ? id : null; };
const settings = () => ({ maxMinutes: 40, meals: ['f', 'm', 'a'], ...D().settings.haushalt });
const mainCook = () => { const c = settings().cook; return D().people[c] ? c : people()[0]?.id; };
const isCook = () => (ls.get('ansicht') || (me() === mainCook() ? 'koch' : 'esser')) === 'koch';
const name = id => id === me() ? 'Du' : D().people[id]?.name || 'Jemand';
const color = p => COLORS.includes(p.color) ? p.color : COLORS[(p.order ?? 0) % COLORS.length];
const adminId = () => { const a = settings().admin; return D().people[a] ? a : people()[0]?.id; };
// Am gemeinsamen Haushalt hängt der Admin zusätzlich am Google-Konto: Nur den Namen zu wechseln reicht nicht.
const isAdmin = () => me() === adminId() && (store.kind !== 'cloud' || !settings().adminUid || settings().adminUid === user?.uid);
const myStars = rid => D().ratings[`${rid}_${me()}`]?.stars;
const wishes = () => rows('wishes').filter(w => L.openWish(w, D().plan, today()));
const inCat = r => !recCat || (recCat === 'lieb' ? myStars(r.id) === 5 : L.catOf(r) === recCat);
const liebChip = list => { const n = list.filter(r => myStars(r.id) === 5).length; return n ? [['lieb', '★ Lieblinge', n]] : []; };
const thisWeek = () => L.mondayOf(today());
const nextWeek = () => L.addDays(thisWeek(), 7);

// ---------- Mahlzeiten ----------
const inList = (d, m) => L.eaters(people(), d, m, D().checks);
const guests = id => D().presence[id]?.guests || 0;
const table = (d, m) => L.sharing(inList(d, m), D().plan[L.slotId(d, m)]); // wer aus dem gemeinsamen Topf isst
const cook = (d, m) => L.cookOf(D().plan[L.slotId(d, m)], mainCook(), inList(d, m));
const needCook = (d, m) => m !== 'f' && inList(d, m).length > 0 && !cook(d, m);
const cookText = (d, m) => { const c = cook(d, m); return c === 'self' ? 'Jeder für sich' : !c ? `${esc(D().people[mainCook()]?.name)} ist nicht da. Wer kocht?` : c === me() ? 'Du kochst' : `${esc(D().people[c]?.name || 'Jemand')} kocht`; };
const dish = (d, m) => { const e = D().plan[L.slotId(d, m)]; return e?.cook === 'self' ? null : e?.recipeId ? recipe(e.recipeId) : null; };
const planned = id => { const k = Object.keys(D().plan).filter(k => D().plan[k].recipeId === id && D().plan[k].cook !== 'self' && k.slice(0, 10) >= today()).sort()[0]; return k ? `Steht am ${dayName(k.slice(0, 10))} auf dem Plan` : 'Für die Planung vorgemerkt'; };
const dishName = (d, m) => { const e = D().plan[L.slotId(d, m)]; return e?.cook === 'self' ? 'Jeder für sich' : dish(d, m)?.title || e?.text || ''; };
const ratings = () => Object.fromEntries(Object.entries(D().ratings).map(([k, v]) => [k, v.stars]));
const avg = rid => { const s = people().map(p => D().ratings[`${rid}_${p.id}`]?.stars).filter(Boolean); return s.length ? s.reduce((a, b) => a + b) / s.length : 0; };
function forMe(r, d, m) { // "mit Tofu" nur, wenn es mich betrifft
  const c = L.analyze(r, table(d, m), d).conflicts.filter(c => c.who.some(p => p.id === me()) && c.state === 'ok');
  const w = c.map(x => x.to ? `mit ${x.to.replace(/ \(.*\)/, '')}` : `ohne ${L.baseName(x.ing.n)}`); return w.length ? 'Für dich ' + w.slice(0, 2).join(', ') : '';
}

// ---------- Bausteine ----------
const I = {
  woche: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>', lust: '<path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z"/>',
  kamera: '<path d="M4 8h4l1.500-2.500h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.300"/>', bild: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2.500-2.500L20 17"/>',
  einkauf: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>', rezepte: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  fb: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.500 3.500V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M8 9.500h8M8 12.500h5"/>', back: '<path d="M14.500 6l-6 6 6 6"/>',
  ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M7 7l10 10M17 7L7 17"/>', minus: '<path d="M5 12h14"/>', edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/><path d="M14 7l3 3"/>',
  star: '<path d="M12 2.500l2.900 6.300 6.800.700-5.100 4.600 1.500 6.800L12 17.300 5.900 20.900l1.500-6.800L2.300 9.500l6.800-.700z"/>',
};
I.plan = I.woche;
const svg = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const btn = (a, t, cls = '', d = '') => `<button type="button" class="btn ${cls}" data-a="${a}" ${d}>${t}</button>`;
const av = (p, s = 22) => p ? `<span class="av" style="--c:${color(p)};--s:${s}px" title="${esc(p.name)}">${esc((p.name || '?')[0].toUpperCase())}</span>` : '';
const FOOD = [
  [/suppe|eintopf/, '<circle cx="50" cy="50" r="31" fill="#c98a4b"/><path d="M34 47q8-12 18-3t15-3" stroke="#f0dfc4" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="#5f7050"><circle cx="42" cy="62" r="2.500"/><circle cx="51" cy="65" r="2.500"/><circle cx="58" cy="59" r="2.500"/></g>'],
  [/spaghetti|nudel|pasta|bolognese|penne|lasagne/, '<circle cx="50" cy="50" r="31" fill="#e2c98f"/><path d="M26 46q12-14 24-2t24 0M27 57q12-12 23 0t22 2M36 31q10 8 27 2M37 70q12-8 27-1" stroke="#cbaa66" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M36 44q14-12 27 2 4 14-13 17-18-2-14-19z" fill="#93503f"/><path d="M48 46q7-5 9 2-5 5-9-2z" fill="#6c7f5b"/>'],
  [/curry|reis|risotto/, '<circle cx="50" cy="50" r="31" fill="#c9a25e"/><path d="M50 19a31 31 0 0 1 0 62q-12-30 0-62z" fill="#efe9dc"/><g fill="#f2e6cb"><rect x="28" y="36" width="11" height="10" rx="2"/><rect x="33" y="55" width="11" height="10" rx="2"/></g><path d="M26 52q7-5 11 1" stroke="#8c4f3c" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M40 29q6 3 4 9" stroke="#6c7f5b" stroke-width="4" fill="none" stroke-linecap="round"/>'],
  [/porridge|joghurt|müsli|brei/, '<circle cx="50" cy="50" r="31" fill="#ece1cd"/><g fill="#5d5f83"><circle cx="40" cy="42" r="5"/><circle cx="51" cy="37" r="5"/><circle cx="46" cy="50" r="5"/></g><g fill="#a9524a"><circle cx="61" cy="48" r="5"/><circle cx="58" cy="60" r="5"/></g><path d="M32 62q10 7 18 5" stroke="#c9a36a" stroke-width="4" fill="none" stroke-linecap="round"/>'],
  [/paprika|tomate|faschiert|auflauf/, '<circle cx="50" cy="50" r="31" fill="#b9614a"/><path d="M33 44q4-12 15-7 7 5 3 17-5 10-13 6-8-5-5-16zM54 52q5-10 14-4 6 7 0 15-7 7-13 1-4-5-1-12z" fill="#8f3f30"/><g fill="#e6d3ad"><ellipse cx="42" cy="46" rx="6" ry="7"/><ellipse cx="62" cy="56" rx="5" ry="6"/></g>'],
  [/./, '<circle cx="50" cy="50" r="31" fill="#dfd6b4"/><g fill="#eadfae"><circle cx="38" cy="42" r="9"/><circle cx="62" cy="57" r="9"/></g><g fill="#9fae82"><circle cx="57" cy="38" r="8"/><circle cx="43" cy="61" r="8"/></g><g fill="#c9d3ad"><circle cx="57" cy="38" r="5"/><circle cx="43" cy="61" r="5"/></g><rect x="47" y="46" width="8" height="8" rx="2" fill="#8d6a4a"/>'],
];
let pid = 0;
const plate = (r, s = 56) => { const t = (r?.title || '').toLowerCase(), id = 'p' + pid++, ph = r?.thumb?.startsWith('data:image/');
  return `<svg class="plate" style="--s:${s}px" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="var(--bo)"/><circle cx="50" cy="48.500" r="46" fill="var(--rim)"/>${ph ? `<clipPath id="${id}"><circle cx="50" cy="49" r="38"/></clipPath><image href="${esc(r.thumb)}" x="12" y="11" width="76" height="76" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>` : `<circle cx="50" cy="50" r="34" fill="var(--bo)"/>${r ? FOOD.find(([x]) => x.test(t || '-'))[1] : ''}`}</svg>`; };
const starTxt = n => n ? `★ ${n.toFixed(1).replace('.', ',')}` : '';
const stars = (id, v) => `<div class="stars">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="${i <= v ? 'on' : ''}" data-a="rate" data-id="${id}" data-v="${i}" aria-label="${i} von 5 Sternen">${svg('star')}</button>`).join('')}</div>`;
const fitText = (r, ps, d) => { // kurz, nur wenn es etwas zu sagen gibt
  if (noIng(r)) return '<span class="tag warn">Zutaten fehlen noch</span>';
  const a = L.analyze(r, ps, d), no = a.conflicts.filter(c => c.state !== 'ok');
  if (no.length) return `<span class="tag warn">${a.status === 'nein' ? 'Nicht für' : 'Bitte klären für'} ${esc([...new Set(no.flatMap(c => c.who.map(p => p.name)))].join(', '))}</span>`;
  return a.conflicts.length ? 'mit Anpassung für ' + esc([...new Set(a.conflicts.flatMap(c => c.who.map(p => p.name)))].join(', ')) : '';
};

// Kategorien als Leiste: nur was es wirklich gibt, mit Anzahl
const noIng = r => !String(r.ingredients || '').trim();
function catBar(list, cur, act, extra = []) {
  const n = {}; list.forEach(r => { const k = L.catOf(r); n[k] = (n[k] || 0) + 1; });
  return `<div class="cats">${[...extra, ['', 'Alle', list.length], ...L.CATS.filter(([k]) => n[k]).map(([k, t]) => [k, t, n[k]])].map(([k, t, c]) => `<button type="button" data-a="${act}" data-v="${k}" aria-pressed="${k === cur}">${t}${c ? ` <small>${c}</small>` : ''}</button>`).join('')}</div>`;
}
let toastT;
const toastEl = $('#toast');
// Ein offenes Fenster liegt über allem. Hinweise müssen deshalb hinein, sonst sieht und trifft man sie nicht.
// Nur „neue Version“ wartet dahinter, bis das Fenster zu ist.
function placeToast() { const host = toastEl.dataset.wartet ? document.body : rueck.open ? rueck : sheet.open ? sheet : document.body; if (toastEl.parentNode !== host) host.append(toastEl); }
function toast(text, label, fn, wartet = '') {
  const t = toastEl; t.dataset.wartet = wartet; placeToast(); t.innerHTML = '<span></span>'; t.firstChild.textContent = text;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.className = ''; fn(); }; t.append(b); }
  t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => t.className = '', label ? 7000 : 3500);
}

// ---------- Seiten ----------
const views = {
  woche() {
    const t = today(), y = L.addDays(t, -1), ym = ['a', 'm'].find(m => dish(y, m) && table(y, m).some(p => p.id === me()) && !D().ratings[`${dish(y, m).id}_${me()}`]);
    const m0 = ['a', 'm', 'f'].find(m => isMine(t, m)) || 'a';
    let wk = L.mondayOf(t);
    return `${pushCard()}<section class="card" style="padding-block:8px">${MS.map(m => { const mi = isMine(t, m), rr = dish(t, m); return `<button type="button" class="meal" data-a="day" data-d="${t}"><small>${MN[m]}</small>${mi && m === m0 ? plate(rr, 72) : ''}<span class="grow">${mi ? `<b>${esc(dishName(t, m) || 'Noch offen')}</b>${m === 'f' && !D().plan[L.slotId(t, m)]?.cook ? '' : `<small class="by">${av(person(cook(t, m)), 20)}${cookText(t, m)}</small>`}${rr && forMe(rr, t, m) ? `<small>${esc(forMe(rr, t, m))}</small>` : ''}` : '<span class="dim">Nicht dabei</span>'}</span></button>`; }).join('')}</section>
      ${ym ? `<section class="card" style="padding-block:12px 6px"><span>Wie war gestern <b>${esc(dish(y, ym).title)}</b>?</span>${stars(dish(y, ym).id, 0)}</section>` : ''}
      ${L.range(L.addDays(t, 1), 6).map(d => {
        const ck = D().checks[L.checkId(L.mondayOf(d), me())], hot = needCook(d, 'a'), nm = dishName(d, 'a');
        const sep = L.mondayOf(d) !== wk ? '<h3 class="sep">Nächste Woche</h3>' : ''; wk = L.mondayOf(d); return sep + `<button type="button" class="day ${hot ? 'hot' : ''}" data-a="${ck ? 'day' : 'check'}" data-d="${d}" data-w="${wk}">${dayTag(d)}<span class="mid"><b>${ck ? esc(nm || (inList(d, 'a').length ? 'Noch offen' : 'Abends niemand da')) : 'Noch nicht eingetragen'}</b><small>${!ck ? 'Antippen und eintragen' : inList(d, 'a').length && nm !== 'Jeder für sich' ? av(person(cook(d, 'a'))) + cookText(d, 'a') : ''}</small></span>${ck ? dots(d) : ''}</button>`;
      }).join('')}<div style="margin-top:12px">${btn('check', 'Meine Häkchen ändern', 'alt wide', `data-w="${thisWeek()}"`)}</div>`;
  },
  lust() {
    const open = rows('shopping').filter(x => !x.done && x.src === 'hand').sort((a, b) => b.at - a.at).slice(0, 5), w = wishes();
    const all = rows('recipes'), list = all.filter(inCat).sort((a, b) => avg(b.id) - avg(a.id) || a.title.localeCompare(b.title, 'de'));
    return `<section class="card"><h2 style="margin-bottom:10px">Fehlt etwas im Haus?</h2><form class="add" data-s="shopAdd"><input id="shopq" autocomplete="off" placeholder="z. B. Hafermilch" aria-label="Was fehlt?" style="border:0"><button class="btn" aria-label="Auf die Einkaufsliste">${svg('plus')}</button></form>${open.length ? `<div class="chips">${open.map(x => `<span class="chip">${av(person(x.by), 20)}${esc(x.n)}</span>`).join('')}</div>` : ''}</section>
      <h2 style="margin:24px 0 2px">Worauf hast du Lust?</h2><small>Herz antippen: Der Wunsch wird beim nächsten Planen bevorzugt, wenn das Gericht für alle passt.</small>${all.length ? catBar(all, recCat, 'cat', liebChip(all)) : ''}
      ${list.map(r => { const on = w.some(x => x.recipeId === r.id && x.by === me()), no = D().ratings[`${r.id}_${me()}`]?.stars === 1;
        return `<div class="item">${plate(r)}<button type="button" class="mid" data-a="rec" data-id="${r.id}"><b>${esc(r.title)}</b>${on ? `<small>${planned(r.id)}</small>` : ''}</button><button type="button" class="rd no" data-a="dislike" data-id="${r.id}" aria-pressed="${no}" aria-label="${esc(r.title)}: mag ich nicht">${svg('x')}</button><button type="button" class="rd" data-a="wish" data-id="${r.id}" aria-pressed="${on}" aria-label="${esc(r.title)}: hab ich Lust drauf">${svg('lust')}</button></div>`; }).join('') || '<p class="dim">Sobald Rezepte eingetragen sind, kannst du hier wählen.</p>'}
      <form class="add" data-s="wishAdd" style="margin-top:16px"><input id="wishq" autocomplete="off" placeholder="Etwas anderes, z. B. Lasagne" aria-label="Anderer Wunsch"><button class="btn" aria-label="Wünschen">${svg('plus')}</button></form><small>Wünsche ohne Rezept sieht, wer plant. Von selbst eingeplant werden sie nicht.</small>
      <div class="chips">${w.filter(x => x.text).map(x => `<button type="button" class="chip" style="border:0;background:var(--card);min-height:44px" data-a="wishDel" data-id="${x.id}" aria-label="Wunsch ${esc(x.text)} entfernen">${av(person(x.by), 20)}${esc(x.text)}${svg('x')}</button>`).join('')}</div>`;
  },
  plan() {
    const w = planWeek ??= L.weekday(today()) >= 4 ? nextWeek() : thisWeek(), miss = people().filter(p => !D().checks[L.checkId(w, p.id)]), all = people().length;
    const late = rows('checks').filter(c => c.id.startsWith(w) && c.late && !c.seen && c.id.slice(11) !== me()).map(c => D().people[c.id.slice(11)]?.name).filter(Boolean), closed = new Date() > L.deadline(w);
    const ds = L.range(w, 7).filter(d => d >= today()), open = openSlots(w).length;
    return `${pushCard()}<div class="seg">${[[thisWeek(), 'Diese Woche'], [nextWeek(), 'Nächste Woche']].map(([k, t]) => `<button type="button" data-a="planWeek" data-w="${k}" aria-pressed="${w === k}">${t}</button>`).join('')}</div>
      <section class="card mine">${(c => go('check', 'Wann esse ich mit?', `data-w="${w}"`, c ? (k => k ? `${k} ${k === 1 ? 'Mahlzeit' : 'Mahlzeiten'} angehakt, hier ändern` : 'Diese Woche nicht dabei, hier ändern') (Object.values(c.on || {}).filter(Boolean).length) : 'Noch nicht eingetragen'))(D().checks[L.checkId(w, me())])}</section>
      ${miss.length ? `<section class="card row"><span class="grow"><b>${all - miss.length} von ${all} haben eingetragen</b><br>${esc(miss.map(p => p.name).join(' und '))} ${miss.length === 1 ? 'fehlt' : 'fehlen'} noch${closed ? ' und ' + (miss.length === 1 ? 'ist' : 'sind') + ' nicht eingeplant' : ', Schluss ist Freitag 18 Uhr'}</span><span class="avs">${miss.map(p => av(p, 40)).join('')}</span></section>` : ''}
      ${late.length ? `<section class="card row"><span class="grow">Nach Schluss geändert: <b>${esc(late.join(', '))}</b></span>${btn('seen', 'Gesehen', 'txt', `data-w="${w}"`)}</section>` : ''}
      ${(t => t.length ? `<p class="dim" style="margin:0 0 10px">Gewünscht, noch ohne Rezept: ${esc(t.map(x => `${x.text} (${name(x.by)})`).join(', '))}</p>` : '')(wishes().filter(x => x.text))}
      ${!rows('recipes').length ? `<div class="empty">${plate({ title: 'curry' })}<h2>Zuerst ein paar Rezepte</h2><p>Daraus schlägt die App die Woche vor.</p><div class="row" style="justify-content:center">${btn('recNew', 'Rezept eintragen')}${isCook() ? btn('samples', 'Beispiele laden', 'alt') : ''}</div></div>` : ds.map(d => {
        const hot = needCook(d, 'a'), r = dish(d, 'a'), ps = inList(d, 'a'), l = dishName(d, 'm'), pre = Object.entries(D().plan).find(([k, e]) => e.cookOn === d && k.slice(0, 10) !== d && e.recipeId && recipe(e.recipeId));
        const sub = [L.holiday(d), hot || cook(d, 'a') !== mainCook() && cook(d, 'a') !== 'self' && ps.length ? cookText(d, 'a') : '', r ? fitText(r, table(d, 'a'), d) : '', inList(d, 'm').length ? `Mittag: ${esc(l || 'offen')}` : '', pre ? `Vorkochen: ${esc(recipe(pre[1].recipeId).title)}` : ''].filter(Boolean);
        return `<button type="button" class="day ${hot ? 'hot' : ''}" data-a="day" data-d="${d}">${dayTag(d)}<span class="mid"><b>${ps.length ? esc(dishName(d, 'a') || 'Noch offen') : 'Abends niemand da'}</b>${sub.map(s => `<small>${s}</small>`).join('')}</span><span class="avs">${ps.map(p => av(p, 24)).join('')}</span></button>`; }).join('')
        + `<div class="stick">${open ? btn('fill', `${open} ${open === 1 ? 'Mahlzeit' : 'Mahlzeiten'} vorschlagen`, 'wide') : btn('shopPlan', 'Einkaufsliste erstellen', 'wide')}</div>${Object.keys(D().plan).some(k => ds.includes(k.slice(0, 10))) ? `<div style="text-align:center">${btn('redo', 'Woche neu mischen', 'txt')}</div>` : ''}`}`;
  },
  einkauf() {
    const all = rows('shopping'), open = all.filter(x => !x.done), done = all.filter(x => x.done).sort((a, b) => b.done - a.done).slice(0, 12);
    const line = x => `<div class="chk shop ${x.done ? 'done' : ''}"><label><input type="checkbox" data-c="shop" data-id="${x.id}" ${x.done ? 'checked' : ''} aria-label="${esc(x.n)} gekauft"><span class="mid">${esc(x.n)}${x.note ? `<br><small>${esc(x.note)}</small>` : ''}</span>${x.src === 'hand' ? av(person(x.by)) : ''}<span class="dim">${x.q != null ? esc(L.fmtQty(x.q, x.u)) : ''}</span></label><button type="button" class="edit" data-a="shopEdit" data-id="${x.id}" aria-label="${esc(x.n)} bearbeiten">${svg('edit')}</button></div>`;
    return `<form class="add" data-s="shopAdd"><input id="shopq" autocomplete="off" placeholder="Etwas hinzufügen" aria-label="Artikel hinzufügen"><button class="btn" aria-label="Hinzufügen">${svg('plus')}</button></form>
      ${open.length ? L.DEPTS.map((t, i) => { const l = open.filter(x => (x.dept ?? 9) === i).sort((a, b) => a.n.localeCompare(b.n, 'de')); return l.length ? `<h3 class="dim">${t}</h3>${l.map(line).join('')}` : ''; }).join('') : `<div class="empty"><h2>Alles eingekauft</h2><p>Die Zutaten für die Woche kommen aus dem Plan.</p></div>`}
      <div style="margin-top:16px">${btn('shopPlan', 'Zutaten aus dem Plan holen', 'alt wide')}</div>
      ${done.length ? `<h3 class="dim">Im Wagen</h3>${done.map(line).join('')}${btn('shopClear', 'Gekauftes entfernen', 'txt')}` : ''}`;
  },
  rezepte() {
    const q = recQ.toLowerCase(), total = rows('recipes').length, all = rows('recipes').filter(r => !recMeal || r.meals?.includes(recMeal)), list = all.filter(r => q ? (r.title + ' ' + r.ingredients).toLowerCase().includes(q) : inCat(r)).sort((a, b) => a.title.localeCompare(b.title, 'de'));
    return `<div class="add"><input id="recq" type="search" data-i="recq" placeholder="Name oder Zutat" aria-label="Rezepte suchen" value="${esc(recQ)}"><button type="button" class="btn" data-a="recNew" aria-label="Neues Rezept">${svg('plus')}</button></div>${total ? `<div class="catrow"><div class="mf" role="group" aria-label="Mahlzeit">${MS.map(m => `<button type="button" data-a="recMeal" data-v="${m}" aria-pressed="${recMeal === m}" aria-label="Nur ${MN[m]}">${m.toUpperCase()}</button>`).join('')}</div>${all.length && !q ? catBar(all, recCat, 'cat', liebChip(all)) : ''}</div>` : ''}<div style="margin-top:14px">
      ${list.map(r => { const n = wishes().filter(w => w.recipeId === r.id).length, f = L.analyze(r, people(), today()).status; return `<button type="button" class="item" style="width:100%;border-width:1px 0 0;background:none;text-align:left" data-a="rec" data-id="${r.id}">${plate(r)}<span class="mid"><b>${esc(r.title)}</b><small>${[r.minutes ? r.minutes + ' Min.' : '', starTxt(avg(r.id)), n ? `${n} ${n === 1 ? 'Wunsch' : 'Wünsche'}` : ''].filter(Boolean).join(', ')}</small>${f === 'offen' || f === 'nein' ? '<br>' + fitText(r, people(), today()) : ''}</span><span class="mk" role="img" aria-label="Passt zu ${esc(MS.filter(m => r.meals?.includes(m)).map(m => MN[m]).join(', '))}">${MS.map(m => `<i class="${r.meals?.includes(m) ? 'on' : ''}"></i>`).join('')}</span></button>`; }).join('')
      || (total ? '<p class="empty">Dazu gibt es kein Rezept.</p>' : `<div class="empty">${plate({ title: 'pasta' })}<h2>Euer Kochbuch ist noch leer</h2><p>Trag das erste Rezept ein oder probier es mit zehn Beispielen.</p><div class="row" style="justify-content:center">${btn('recNew', 'Rezept eintragen')}${isCook() ? btn('samples', 'Beispiele laden', 'alt') : ''}</div></div>`)}</div>`;
  },
  einstellungen() {
    const p = person(me()), pf = Object.values(p.prefs || {}).filter(v => v?.v), fav = rows('recipes').filter(r => myStars(r.id) === 5).length, n = rows('feedback').filter(f => !f.done).length, hell = ls.get('hell') || '';
    return `<section class="card row">${av(p, 52)}<div class="grow"><h2>${esc(p.name)}</h2><small>${p.rules?.length ? esc(p.rules.filter(r => !r.to || r.to >= today()).map(r => L.ruleLabel(r)).join(', ')) : 'isst alles'}</small></div>${btn('who', 'Wechseln', 'txt')}</section>
      <h3>Mein Geschmack</h3>${go('tab', 'Das mag ich, das nicht', 'data-v="geschmack"', `${pf.filter(v => v.v > 0).length} mag ich, ${pf.filter(v => v.v < 0).length} mag ich nicht`)}${go('tab', 'Meine Lieblingsrezepte', 'data-v="lieblinge"', fav ? `${fav} ausgewählt` : 'Noch keine ausgewählt')}${go('rules', 'Was ich nicht vertrage')}
      <h3>Meine App</h3>${go('check', 'Meine Häkchen', `data-w="${nextWeek()}"`, 'bis vier Wochen voraus')}${go('pushInfo', 'Erinnerungen')}
      <div class="line"><span>Startansicht</span>${seg('ansicht', [['esser', 'Esser'], ['koch', 'Koch']], isCook() ? 'koch' : 'esser')}</div><div class="line"><span>Anzeige</span>${seg('hell', [['', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']], hell)}</div>
      ${isCook() ? `<h3>Küche</h3>${go('family', 'Unverträglichkeiten der Familie')}${go('basics', 'Basiszutaten')}${go('planSet', 'Planung')}` : ''}
      ${isAdmin() ? `<h3>Admin</h3>${go('tab', 'Admin-Bereich', 'data-v="admin"', n ? `${n} ${n === 1 ? 'Rückmeldung' : 'Rückmeldungen'} offen` : 'Feedback, Personen, Farben')}` : ''}
      ${store.kind === 'cloud' ? `<div style="text-align:center;margin-top:16px">${btn('signOut', 'Abmelden', 'txt')}</div>` : ''}`;
  },
  geschmack() {
    const mine = person(me()).prefs || {}, m = new Map(), q = tasteQ.toLowerCase().trim();
    for (const n of [...TASTES, ...rows('recipes').flatMap(r => L.parseLines(r.ingredients).map(x => L.baseName(x.n)))]) { const k = L.keyOf(n); if (!k || /^wasser|brühe/i.test(n)) continue; if (!m.has(k) && L.deptOf(n) !== 6) m.set(k, n); }
    for (const [k, v] of Object.entries(mine)) if (v?.v) m.set(k, v.n || m.get(k));
    const all = [...m].map(([k, n]) => ({ k, n: n[0].toUpperCase() + n.slice(1), v: mine[k]?.v || 0 })).sort((a, b) => a.n.localeCompare(b.n, 'de')), hit = all.filter(x => !q || x.n.toLowerCase().includes(q)), cnt = v => all.filter(x => x.v === v).length;
    const chip = x => `<button type="button" class="${x.v > 0 ? 'ja' : x.v < 0 ? 'nein' : ''}" data-a="taste" data-k="${esc(x.k)}" data-n="${esc(x.n)}" aria-label="${esc(x.n)}${x.v > 0 ? ', mag ich' : x.v < 0 ? ', mag ich nicht' : ''}">${x.v ? svg(x.v > 0 ? 'ok' : 'x') : ''}${esc(x.n)}</button>`;
    return `<div class="stickt">${seg('tasteMode', [['1', `Mag ich (${cnt(1)})`], ['-1', `Mag ich nicht (${cnt(-1)})`]], String(tasteMode))}<form class="add" data-s="tasteAdd"><input id="tq" type="search" data-i="tq" autocomplete="off" placeholder="Zutat suchen oder dazuschreiben" aria-label="Zutat suchen" value="${esc(tasteQ)}"><button class="btn" aria-label="Dazu">${svg('plus')}</button></form></div>
      <p class="dim">Tippe alles an, was du ${tasteMode > 0 ? '<b>magst</b>' : '<b>nicht magst</b>'}. Nochmal tippen nimmt es zurück.</p>
      ${hit.length ? L.DEPTS.map((t, i) => { const l = hit.filter(x => L.deptOf(x.n) === i); return l.length ? `<h3 class="dim">${t}</h3><div class="bas">${l.map(chip).join('')}</div>` : ''; }).join('') : `<p>Gibt es noch nicht. Tippe auf +, dann gilt: <b>${esc(tasteQ)}</b> ${tasteMode > 0 ? 'mag ich' : 'mag ich nicht'}.</p>`}`;
  },
  lieblinge() {
    const all = rows('recipes').sort((a, b) => a.title.localeCompare(b.title, 'de')), list = all.filter(inCat);
    return all.length ? `<p class="dim" style="margin-top:0">Tippe auf den Stern. Lieblinge werden öfter vorgeschlagen.</p>${catBar(all, recCat, 'cat', liebChip(all))}${list.map(r => `<div class="item">${plate(r)}<button type="button" class="mid" data-a="rec" data-id="${r.id}"><b>${esc(r.title)}</b></button><button type="button" class="rd fav" data-a="fav" data-id="${r.id}" aria-pressed="${myStars(r.id) === 5}" aria-label="${esc(r.title)} ist ein Liebling">${svg('star')}</button></div>`).join('') || '<p class="dim">Hier ist nichts ausgewählt.</p>'}` : `<div class="empty"><p>Noch keine Rezepte da.</p>${btn('recNew', 'Rezept eintragen')}</div>`;
  },
  admin() {
    const n = rows('feedback').filter(f => !f.done).length, f = settings().farbe || 'ton';
    return `${go('tab', 'Feedback der Familie', 'data-v="rueckmeldungen"', n ? `${n} offen` : 'Nichts offen')}
      <h3>Personen</h3>${people().map(p => `<button type="button" class="go" data-a="person" data-id="${p.id}">${av(p, 40)}<span><b>${esc(p.name)}</b><small>${[p.id === adminId() ? 'Admin' : '', p.id === mainCook() ? 'kocht meistens' : ''].filter(Boolean).join(', ')}</small></span></button>`).join('')}<div style="margin-top:12px">${btn('personNew', 'Person hinzufügen', 'alt wide')}</div>
      <h3>Farbe der App, für alle</h3><div class="farben">${[['ton', 'Ton'], ['nordsee', 'Nordsee'], ['graphit', 'Graphit']].map(([k, t]) => `<button type="button" data-a="farbe" data-v="${k}" aria-pressed="${f === k}"><i class="f-${k}"></i>${t}</button>`).join('')}</div>
      <h3>Verwaltung</h3>${go('planSet', 'Planung')}${go('basics', 'Basiszutaten')}${store.kind === 'cloud' ? go('invite', 'Familie einladen') : ''}${go('backup', 'Daten sichern', '', 'Kopiert alles als Text')}${people().length > 1 ? go('adminGive', 'Admin weitergeben') : ''}`;
  },
  rueckmeldungen() {
    const all = rows('feedback'), open = all.filter(f => !f.done), list = (fbKind === 'done' ? all.filter(f => f.done) : open.filter(f => !fbKind || f.kind === fbKind)).sort((a, b) => b.at - a.at), pages = groupFb(list);
    return `<div class="cats" style="margin-top:0">${[['', 'Alle offenen', open.length], ...KIND.map(k => [k, k, open.filter(f => f.kind === k).length]).filter(x => x[2]), ['done', 'Erledigt', all.length - open.length]].map(([k, t, c]) => `<button type="button" data-a="fbFilter" data-v="${k}" aria-pressed="${k === fbKind}">${t} <small>${c}</small></button>`).join('')}</div>
      ${open.length && fbKind !== 'done' ? `<section class="card"><b>${open.length} ${open.length === 1 ? 'Rückmeldung' : 'Rückmeldungen'} von ${new Set(open.map(f => f.by)).size} ${new Set(open.map(f => f.by)).size === 1 ? 'Person' : 'Personen'}</b><p>${esc(fbShort(open))}</p>${btn('fbCopy', 'Zusammenfassung kopieren', 'wide')}</section>` : ''}
      ${pages.map(([pg, l]) => `<h3>${esc(pg)} <small>${l.length}</small></h3><ul class="list">${l.map(f => `<li>${av(person(f.by), 28)}<span class="t">${esc(f.text)}<br><small>${esc([f.kind, new Date(f.at).toLocaleDateString('de-AT', { day: 'numeric', month: 'numeric' })].filter(Boolean).join(', '))}</small></span>${btn('fbDone', f.done ? 'Wieder öffnen' : 'Erledigt', 'txt', `data-id="${f.id}"`)}</li>`).join('')}</ul>`).join('') || '<div class="empty"><h2>Nichts offen</h2><p>Der Feedback-Knopf oben ist für alle da.</p></div>'}`;
  },
};
let tasteMode = 1, tasteQ = '', fbKind = '';
const seg = (a, l, cur) => `<div class="seg">${l.map(([k, t]) => `<button type="button" data-a="${a}" data-v="${k}" aria-pressed="${k === cur}">${t}</button>`).join('')}</div>`;
const groupFb = l => { const g = {}; l.forEach(f => (g[(f.page || 'Allgemein').replace(/^Fenster /, '')] ||= []).push(f)); return Object.entries(g).sort((a, b) => b[1].length - a[1].length); };
// Kurzfassung: was kommt am häufigsten vor, und wo?
const fbShort = l => { const k = KIND.map(k => [k, l.filter(f => f.kind === k).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), g = groupFb(l); return `${k.map(([t, n]) => `${n}× ${t}`).join(', ')}. Am meisten zu „${g[0][0]}“.`; };
const isMine = (d, m) => L.isIn(D().checks, me(), d, m);
const dots = d => `<span class="fma">${MS.map(m => `<i class="${isMine(d, m) ? 'on' : ''}" title="${MN[m]}">${MN[m][0]}</i>`).join('')}</span>`;
const openSlots = w => L.range(w, 7).filter(d => d >= today()).flatMap(d => settings().meals.map(m => [d, m])).filter(([d, m]) => { const e = D().plan[L.slotId(d, m)]; return table(d, m).length && !needCook(d, m) && !e?.recipeId && !e?.text; });

// ---------- Wochen-Check ----------
let quick = false; // kommt aus dem Knopf „Wie letzte Woche“ im Hinweis
const fromLast = w => Object.fromEntries(Object.entries(L.lastCheck(D().checks, me(), w)?.on || {}).filter(([k, v]) => v && L.addDays(w, +k[0]) >= today()));
function checkView(w, gate) {
  if (draft?.w !== w) { const c = D().checks[L.checkId(w, me())]; draft = { w, on: { ...c?.on }, saved: !!c, dirty: false }; if (quick && !c) { draft.on = fromLast(w); draft.dirty = true; } quick = false; }
  const n = Object.values(draft.on).filter(Boolean).length, prev = L.lastCheck(D().checks, me(), w), open = i => L.addDays(w, i) >= today();
  return `<div class="check">${gate ? '' : `<div class="weeks">${L.openWeeks(new Date()).map(k => `<button type="button" data-a="check" data-w="${k}" aria-pressed="${k === w}">${D().checks[L.checkId(k, me())] ? svg('ok') : ''}${k === thisWeek() ? 'Diese' : 'ab ' + shortDate(k)}</button>`).join('')}</div>`}
    <div class="grid" id="grid"><span class="dim tip">Wischen für mehrere</span>${MS.map(m => { const ks = DAYS.map((_, i) => i).filter(open), all = ks.length && ks.every(i => draft.on[i + m]); return `<button type="button" class="col" data-a="tickCol" data-m="${m}" aria-pressed="${!!all}" aria-label="${MN[m]} an allen Tagen">${MN[m]}</button>`; }).join('')}
    ${DAYS.map((t, i) => { const d = L.addDays(w, i), c = `${dayCls(d)} ${open(i) ? '' : 'past'}`; return `<span class="dl ${c}"><span><b>${t.slice(0, 2)}</b> ${shortDate(d)}</span>${L.holiday(d) ? `<small>${L.holiday(d)}</small>` : ''}</span>${MS.map(m => `<button type="button" class="cell ${c}" data-a="tick" data-k="${i}${m}" aria-pressed="${!!draft.on[i + m]}" aria-label="${t} ${shortDate(d)} ${MN[m]}" ${open(i) ? '' : 'disabled'}><i>${svg('ok')}</i></button>`).join('')}`; }).join('')}</div>
    <div class="row two-b">${prev ? btn('asLast', 'Wie letzte Woche', 'alt grow') : ''}${btn('away', 'Ganze Woche weg', 'alt grow')}</div>
    ${btn('checkSave', saveText(n), 'wide', n || draft.saved && draft.dirty ? '' : 'disabled')}</div>`;
}
const saveText = n => n ? `Fertig, ${n} ${n === 1 ? 'Mahlzeit' : 'Mahlzeiten'}` : draft.saved && draft.dirty ? 'Speichern: nirgends dabei' : 'Tippe an, wann du mitisst';
// Gibt es Häkchen, die noch nicht gespeichert sind? Hin und zurück getippt zählt nicht.
const unsaved = () => { if (!draft) return false; const k = o => Object.keys(o || {}).filter(x => o[x]).sort().join(); return k(draft.on) !== k(D().checks[L.checkId(draft.w, me())]?.on); };
const leaveCheck = fn => checkWeek && unsaved() ? sure(() => { draft = null; fn(); }) : fn();
// Wischen: Der erste Punkt bestimmt, ob an- oder abgehakt wird. Währenddessen wird nicht neu gezeichnet.
let painted = 0;
const cellAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#grid .cell:not(:disabled)');
function dab(c) { if (!c || drag.seen.has(c)) return; drag.seen.add(c); draft.on[c.dataset.k] = drag.on; draft.dirty = true; c.setAttribute('aria-pressed', drag.on); }
document.addEventListener('pointerdown', e => { const c = e.button === 0 && e.target.closest?.('#grid .cell:not(:disabled)'); if (!c || drag) return; drag = { on: !draft.on[c.dataset.k], id: e.pointerId, seen: new Set(), x: e.clientX, y: e.clientY }; dab(c); });
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; const n = Math.max(1, Math.ceil(Math.hypot(e.clientX - drag.x, e.clientY - drag.y) / 12)); // schnelles Wischen überspringt nichts
  for (let i = 1; i <= n; i++) dab(cellAt({ clientX: drag.x + (e.clientX - drag.x) * i / n, clientY: drag.y + (e.clientY - drag.y) * i / n })); drag.x = e.clientX; drag.y = e.clientY;
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, e => { if (drag && e.pointerId === drag.id) { drag = null; painted = Date.now(); setTimeout(render); } });
// Nach Schluss: nächste Woche ab Freitag 18 Uhr, diese Woche bei jeder Änderung
const isLate = w => w === thisWeek() ? !!D().checks[L.checkId(w, me())] : new Date() > L.deadline(w);
function saveCheck(on) {
  const w = draft.w; store.set('checks', L.checkId(w, me()), { on, at: Date.now(), late: isLate(w), seen: false, part: today() > w && (D().checks[L.checkId(w, me())]?.part ?? !D().checks[L.checkId(w, me())]) });
  draft = null; const nx = L.openWeeks(new Date()).find(k => k > w && !D().checks[L.checkId(k, me())]), still = L.gateWeek(new Date(), me(), D().checks);
  const back = checkWeek; checkWeek = null; if (back && history.state?.check) history.back(); if (!still && !back) { location.hash = home(); tab = home(); }
  toast(still ? 'Gespeichert. Jetzt noch die nächste Woche.' : 'Danke, ist eingetragen.', !still && nx ? 'Gleich weiter' : '', () => A.check({ w: nx })); render();
}

// ---------- Fenster ----------
const sheet = $('#sheet');
function open(title, html, cls = '') {
  sheet.className = cls; ui.dirty = false; document.body.append(toastEl, bubble);
  sheet.innerHTML = `<div class="in"><div class="hd">${ui.up ? `<button type="button" class="x" data-a="close" aria-label="Zurück">${svg('back')}</button>` : ''}<h2 id="sheet-t">${esc(title)}</h2>${testphase || ui.form || cls || !store || !me() ? '' : `<button type="button" class="x" data-a="feedback" aria-label="Feedback zu diesem Fenster">${svg('fb')}</button>`}${ui.up ? '' : `<button type="button" class="x" data-a="close" aria-label="Schließen">${svg('x')}</button>`}</div>${html}</div>`;
  if (!sheet.open) { sheet.showModal(); } placeToast(); placeBubble(); sheet.scrollTop = 0;
}
const close = () => sheet.open && sheet.close();
// Fenster, die aus einem anderen heraus aufgehen, führen auch dorthin zurück, mit derselben Stelle auf der Seite.
const parent = () => { if (!sheet.open || !ui.view) return null; const v = ui.view, u = ui.up, y = sheet.scrollTop; return () => { show(v, u); sheet.scrollTop = y; }; };
const leave = () => { const f = ui.up; if (!f) return close(); ui.wake?.release?.().catch(() => {}); ui.wake = null; f(); };
sheet.addEventListener('click', e => { if (e.target === sheet && !ui.form) close(); });
// Ungespeichertes geht nicht still verloren. Ein neues Rezept bleibt ohnehin als Entwurf stehen.
const GUARD = ['rec', 'person', 'swapedit', 'shop'];
const touched = () => { if (GUARD.includes(ui.form)) ui.dirty = true; };
for (const t of ['input', 'change']) sheet.addEventListener(t, touched);
sheet.addEventListener('cancel', e => { if (e.target !== sheet || (!ui.dirty && !ui.up)) return; e.preventDefault(); if (ui.dirty) sure(leave); else leave(); });
// Feedback liegt als eigenes Fenster obenauf. Was darunter offen ist, bleibt unberührt.
const rueck = $('#rueck'), bubble = $('#fbf');
rueck.addEventListener('close', () => { ui.fbText = $('#fbq')?.value || ''; placeToast(); rueck.innerHTML = ''; });
rueck.addEventListener('click', e => { if (e.target === rueck) rueck.close(); });
bubble.innerHTML = svg('fb') + '<span>Feedback</span>';
// Der schwebende Knopf lässt sich verschieben und rastet links oder rechts ein.
function placeBubble() {
  const host = sheet.open ? sheet : document.body; if (bubble.parentNode !== host) host.append(bubble);
  bubble.hidden = !testphase || !store || (store.kind === 'cloud' && !store.ready) || !me() || !!$('main .check');
  const p = JSON.parse(ls.get('fbpos') || '{"l":true,"y":0.76}'), free = sheet.open ? sheet.getBoundingClientRect().top : 0;
  // Über kleinen Fenstern ist Platz, dort verdeckt er nichts
  bubble.style.top = free >= 84 ? free - 76 + 'px' : `clamp(76px, ${p.y * 100}dvh, calc(100dvh - 150px))`; bubble.style.left = p.l ? '12px' : 'auto'; bubble.style.right = p.l ? 'auto' : '12px';
}
let bd = null;
bubble.addEventListener('pointerdown', e => { const r = bubble.getBoundingClientRect(); bd = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false }; bubble.setPointerCapture(e.pointerId); });
bubble.addEventListener('pointermove', e => {
  if (!bd || (!bd.on && Math.hypot(e.clientX - bd.x, e.clientY - bd.y) < 8)) return;
  bd.on = true; bubble.style.right = 'auto'; bubble.style.left = e.clientX - bd.dx + 'px'; bubble.style.top = e.clientY - bd.dy + 'px';
});
for (const t of ['pointerup', 'pointercancel']) bubble.addEventListener(t, e => {
  if (bd?.on) { ls.set('fbpos', JSON.stringify({ l: e.clientX < innerWidth / 2, y: Math.max(0, Math.min(1, (e.clientY - bd.dy) / innerHeight)) })); placeBubble(); bubble.dataset.moved = 1; setTimeout(() => delete bubble.dataset.moved, 50); }
  bd = null;
});
bubble.addEventListener('click', e => { if (bubble.dataset.moved) e.stopPropagation(); });
const frage = $('#frage');
function sure(fn) {
  frage.innerHTML = `<div class="in"><div class="hd"><h2 id="frage-t">Änderungen verwerfen?</h2></div><p>Du hast noch nicht gespeichert.</p><div class="row acts"><button type="button" class="btn grow" autofocus>Weiter bearbeiten</button><button type="button" class="btn alt">Verwerfen</button></div></div>`;
  const [stay, drop] = frage.querySelectorAll('button'); stay.onclick = () => frage.close(); drop.onclick = () => { frage.close(); fn(); };
  if (!frage.open) frage.showModal();
}
sheet.addEventListener('close', () => { placeToast(); placeBubble(); sheet.innerHTML = ''; ui.form = null; ui.view = null; ui.up = null; ui.wake?.release?.().catch(() => {}); ui.wake = null; render(); });
// Nicht neu zeichnen, wenn jemand gerade tippt: nur reine Anzeigefenster auffrischen.
const refresh = () => { if (sheet.open && ui.view && !ui.form) { const y = sheet.scrollTop; ui.view(); sheet.scrollTop = y; } };
const show = (fn, up = parent()) => { ui.up = up; ui.form = null; ui.view = fn; fn(); };
const form = (id, title, html) => { ui.up = parent(); ui.view = null; ui.form = id; open(title, html); };
function ask(text, label, fn) { ui.up = parent(); ui.view = null; ui.form = null; ui.yes = fn; open(text, `<div class="row acts">${btn('yes', label)}${btn('close', 'Abbrechen', 'alt')}</div>`); }


// Ein Tag mit allen drei Mahlzeiten. Hier entscheidet sich auch, wer kocht.
function daySheet(d) {
  const k = isCook(); ui.day = d;
  open(`${d === today() ? 'Heute' : dayName(d)}, ${fmt(d)}`, (L.holiday(d) ? `<p class="dim" style="margin-top:0">${L.holiday(d)}</p>` : '') + MS.map(m => {
    const id = L.slotId(d, m), ps = inList(d, m), r = dish(d, m), e = D().plan[id] || {}, c = cook(d, m), mine = isMine(d, m), hot = needCook(d, m), g = guests(id);
    const o = (v, t, on) => `<button type="button" class="opt" data-a="cookSet" data-id="${id}" data-v="${v}" aria-pressed="${on}"><span><b>${t}</b></span>${on ? svg('ok') : ''}</button>`;
    const can = c !== 'self' && (k || c === me() || (hot && mine)), nm = dishName(d, m), on = ps.length || g;
    return `<section class="card mealc" ${hot ? 'style="background:var(--warm);color:var(--wi)"' : ''}><div class="row"><h3 class="grow">${MN[m]}${on ? '' : k ? `<br>${btn('more', 'Gäste eintragen', 'txt', `data-id="${id}"`)}` : '<small>Niemand eingetragen</small>'}</h3><button type="button" class="sw" role="switch" data-a="mine" data-d="${d}" data-m="${m}" aria-checked="${mine}" aria-label="${MN[m]}: Ich esse mit">Ich esse mit<i></i></button></div>
      ${on ? `${r ? `<button type="button" class="dish" data-a="rec" data-id="${r.id}" data-slot="${id}">${plate(r, 76)}<span><b>${esc(r.title)}</b><small>${k ? fitText(r, table(d, m), d) : esc(forMe(r, d, m))}</small></span></button>` : nm ? `<div class="dish"><b>${esc(nm)}</b></div>` : can ? `<button type="button" class="dish none" data-a="swapList" data-id="${id}">${svg('plus')}<b>Gericht aussuchen</b></button>` : '<div class="dish none"><b>Noch kein Gericht</b></div>'}
      <div class="row" style="margin-top:12px"><span class="by grow">${hot ? `<b>${cookText(d, m)}</b>` : m === 'f' && !e.cook ? '' : av(person(c)) + cookText(d, m)}</span><span class="avs">${ps.map(p => av(p, 26)).join('')}${g ? `<span class="tag" style="margin:0">+${g}</span>` : ''}</span></div>
      ${Object.entries(e.self || {}).filter(([p, v]) => v && ps.some(x => x.id === p)).map(([p]) => `<small>${esc(name(p))} ${p === me() ? 'kochst' : 'kocht'} nur für sich${p === me() ? ' selbst' : ''}</small><br>`).join('').replace('für sich selbst', 'für dich')}
      ${mine && m !== 'f' && (hot || ui.who === id) ? o('ich', 'Ich koche für alle', c === me()) + o('solo', 'Ich koche nur für mich', !!e.self?.[me()]) + o('self', 'Jeder macht sich selbst etwas', c === 'self') : ''}
      <div class="row" style="margin-top:8px">${can && nm ? btn('swapList', 'Austauschen', 'txt', `data-id="${id}"`) : ''}${mine && m !== 'f' && !hot && ui.who !== id ? btn('whoCooks', 'Wer kocht?', 'txt', `data-id="${id}"`) : ''}${k ? btn('more', 'Mehr', 'txt', `data-id="${id}"`) : ''}</div>` : ''}</section>`;
  }).join(''));
}
function moreSheet(id) {
  const [d, m] = id.split('_'), e = D().plan[id] || {}, g = guests(id);
  open(`${dayName(d)}, ${MN[m]}`, `<div class="row"><b class="grow">Gäste</b><button type="button" class="x" data-a="guest" data-id="${id}" data-v="-1" aria-label="Ein Gast weniger">${svg('minus')}</button><b>${g}</b><button type="button" class="x" data-a="guest" data-id="${id}" data-v="1" aria-label="Ein Gast mehr">${svg('plus')}</button></div>
    ${e.recipeId ? `<label class="f">Vorkochen am (leer: frisch am Tag)<input type="date" id="cookon" data-c="cookon" data-id="${id}" min="${today()}" max="${d}" value="${esc(e.cookOn)}"></label><label class="chk" style="margin-top:8px"><input type="checkbox" data-c="lock" data-id="${id}" ${e.locked ? 'checked' : ''}><span>Beim Neumischen behalten</span></label>` : ''}
    <label class="f">Wer kocht?<select id="whocooks" data-c="whocooks" data-id="${id}"><option value="">Wie immer</option>${people().map(p => `<option value="${p.id}" ${e.cook === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="self" ${e.cook === 'self' ? 'selected' : ''}>Jeder für sich</option></select></label>
    <div class="row acts">${btn('day', 'Zurück zum Tag', 'grow', `data-d="${d}"`)}${e.recipeId || e.text ? btn('slotClear', 'Leeren', 'alt', `data-id="${id}"`) : ''}</div>`);
}
function scored(d, m) {
  const uses = {}; for (const [id, e] of Object.entries(D().plan)) if (e.recipeId && id !== L.slotId(d, m)) (uses[e.recipeId] ||= []).push(id.split('_')[0]);
  const ctx = { persons: table(d, m), date: d, meal: m, ratings: ratings(), wishes: new Set(wishes().map(w => w.recipeId)), uses, maxMinutes: needCook(d, m) || cook(d, m) !== mainCook() ? 30 : settings().maxMinutes };
  return rows('recipes').map(r => ({ r, s: L.score(r, ctx) })).sort((a, b) => b.s - a.s || a.r.title.localeCompare(b.r.title, 'de'));
}
function swapSheet(id) {
  const [d, m] = id.split('_'), w = wishes(), list = scored(d, m); swapCat = 'top';
  const fit = list.filter(({ r }) => r.meals?.includes(m) && !noIng(r) && !['nein', 'offen'].includes(L.analyze(r, table(d, m), d).status)).slice(0, 5).map(x => x.r.id);
  form('swap', `${dayName(d)}, ${MN[m]}`, `<form class="add" data-s="slotText" data-id="${id}"><input id="slott" autocomplete="off" placeholder="Suchen oder eintragen, z. B. Reste" data-i="filter" aria-label="Rezept suchen oder freien Text eintragen"><button class="btn" aria-label="So eintragen">${svg('ok')}</button></form>${list.length ? catBar(list.map(x => x.r), 'top', 'swapCat', [['top', 'Passt gut', 0]]) : '<p class="dim">Noch keine Rezepte. Schreib einfach hinein, was es gibt.</p>'}<div id="opts">${list.map(({ r }) => { const who = w.filter(x => x.recipeId === r.id).map(x => D().people[x.by]?.name).filter(Boolean); return `<button type="button" class="item" style="width:100%;border-width:1px 0 0;background:none;text-align:left" data-a="slotSet" data-id="${id}" data-r="${r.id}" data-cat="${L.catOf(r)}" data-top="${fit.includes(r.id) ? 1 : ''}" data-t="${esc((r.title + ' ' + r.ingredients).toLowerCase())}">${plate(r)}<span class="mid"><b>${esc(r.title)}</b><small>${[r.minutes ? r.minutes + ' Min.' : '', who.length ? 'Wunsch von ' + esc(who.join(', ')) : '', fitText(r, table(d, m), d)].filter(Boolean).join(', ')}</small></span></button>`; }).join('')}</div>`);
  swapFilter();
}
function swapFilter() { // Beim Suchen zählt die Kategorie nicht
  const q = $('#slott').value.toLowerCase().trim();
  document.querySelectorAll('#opts [data-t]').forEach(b => { b.hidden = q ? !b.dataset.t.includes(q) : swapCat === 'top' ? !b.dataset.top : !!swapCat && b.dataset.cat !== swapCat; });
  document.querySelectorAll('[data-a=swapCat]').forEach(b => b.setAttribute('aria-pressed', !q && b.dataset.v === swapCat));
}

// Portionen im offenen Rezept: selbst gewählt, sonst so viele, wie mitessen
const portions = r => ui.portions ?? (ui.slot ? Math.max(1, table(...ui.slot.split('_')).length + guests(ui.slot)) : r.servings || 4);
const qty = (r, x) => x.q === null ? '' : esc(L.fmtQty(x.q * portions(r) / (r.servings || 4), x.u));
function recSheet(id, slot) {
  const r = recipe(id); if (!r) return close();
  const [d, m] = slot ? slot.split('_') : [today()], ps = slot ? table(d, m) : people();
  const n = portions(r), a = L.analyze(r, ps, d), my = person(me());
  const tri = x => `<span class="tri">${[[1, 'Mag ich'], [0, 'Geht so'], [-1, 'Gar nicht']].map(([v, t]) => `<button type="button" data-a="pref" data-k="${esc(x.key)}" data-n="${esc(x.n)}" data-v="${v}" aria-pressed="${my?.prefs?.[x.key]?.v === v}">${t}</button>`).join('')}</span>`;
  const link = /^https?:\/\//i.test(r.link || '') ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">Zum Original</a>` : '';
  open(r.title, `<div id="hero"></div><p class="dim" style="margin-top:0">${[r.minutes ? esc(r.minutes) + ' Minuten' : '', starTxt(avg(id)), link].filter(Boolean).join(', ')}</p>
    ${btn('cook', 'Jetzt kochen', 'wide', `data-id="${id}"`)}
    <div class="row pair">${btn('recPhoto', r.hasPhoto || r.thumb ? 'Foto ändern' : 'Foto hinzufügen', 'alt', `data-id="${id}"`)}${btn('recEdit', 'Bearbeiten', 'alt', `data-id="${id}"`)}</div>
    <div class="row" style="margin-top:22px"><h2 class="grow">Zutaten</h2><button type="button" class="x" data-a="por" data-v="-1" aria-label="Weniger Portionen">${svg('minus')}</button><b>${n}</b><button type="button" class="x" data-a="por" data-v="1" aria-label="Mehr Portionen">${svg('plus')}</button></div>
    ${noIng(r) ? '<p class="dim">Noch keine Zutaten eingetragen. Deshalb wird das Rezept nicht von selbst vorgeschlagen.</p>' : ''}<ul class="list">${L.parseLines(r.ingredients).map((x, i) => { const c = a.conflicts.find(q => q.i === i), g = a.fine.find(q => q.i === i), y = { key: L.keyOf(x.n), n: L.baseName(x.n) };
      return `<li><span class="q">${qty(r, x)}</span><span class="t">${esc(x.n)}</span>${ui.prefs ? tri(y) : ''}${c ? `<button type="button" class="sub ${c.state !== 'ok' ? 'open' : ''}" data-a="swapEdit" data-id="${id}" data-k="${esc(c.key)}" data-n="${esc(y.n)}">${swapText(c)}</button>` : ''}${g ? `<button type="button" class="sub" data-a="swapEdit" data-id="${id}" data-k="${esc(g.key)}" data-n="${esc(y.n)}">Für ${esc(g.who.map(p => p.name).join(' und '))} ist das ok</button>` : ''}</li>`; }).join('')}</ul>
    ${btn('prefs', ui.prefs ? 'Fertig bewertet' : 'Zutaten bewerten', 'txt')}
    <h2 style="margin-top:20px">Zubereitung</h2>${steps(r).length ? `<ol>${steps(r).map(s => `<li><span>${esc(s)}</span></li>`).join('')}</ol>` : '<p class="dim">Noch keine Anleitung eingetragen.</p>'}
    <h2 style="margin-top:22px">Wie schmeckt es dir?</h2>${stars(id, D().ratings[`${id}_${me()}`]?.stars || 0)}
    <small>${people().filter(p => p.id !== me() && D().ratings[`${id}_${p.id}`]?.stars).map(p => `${esc(p.name)} ${D().ratings[`${id}_${p.id}`].stars} ★`).join(', ')}</small>
    <small>Fünf Sterne heißt Lieblingsrezept.</small>`);
  if (r.hasPhoto) { const put = u => { const h = $('#hero'); if (h && u?.startsWith('data:image/')) { const im = new Image(); im.className = 'hero'; im.alt = ''; im.src = u; h.replaceChildren(im); } }; if (ui.photoId === id) put(ui.photo); else store.photo(id).then(u => { if (!u) return; ui.photoId = id; ui.photo = u; put(u); }); }
}
const steps = r => String(r.steps || '').split('\n').map(s => s.replace(/^\s*(\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
function swapText(c) {
  const who = c.who.map(p => p.name).join(' und ');
  if (c.state === 'nein') return `${esc(who)}: geht nicht ohne. Rezept wird nicht vorgeschlagen.`;
  if (c.state === 'offen') return `${esc(who)}: ${esc(c.labels.join(', '))}. Wie wollt ihr das lösen?`;
  const t = c.to ? `${c.to} statt ${L.baseName(c.ing.n)}` : `${L.baseName(c.ing.n)} weglassen`;
  return `${c.mode === 'alle' ? 'Für alle' : `Für ${esc(who)}`}: ${esc(t)}${c.hint ? ` (${esc(c.hint)})` : ''}`;
}
function swapEdit(id, key, n) {
  const r = recipe(id), a = L.analyze(r, people(), today()), c = a.conflicts.find(x => x.key === key), g = a.fine.find(x => x.key === key), own = r.swaps?.[key];
  const has = (x, p) => !!x?.who.some(q => q.id === p.id), who = people().filter(p => has(c, p) || has(g, p)), cur = own?.mode || (!c || c.state === 'offen' ? '' : c.mode), all = !c;
  form('swapedit', `${n} anpassen`, `<p>${esc(who.map(p => p.name).join(' und '))}: ${esc([...new Set([...(c?.labels || []), ...(g?.labels || [])])].join(', '))}</p><form data-s="swapSave" data-id="${id}" data-k="${esc(key)}" data-n="${esc(n)}">
    ${who.map(p => `<label class="chk"><input type="checkbox" name="ok" value="${p.id}" data-c="swapOk" ${has(g, p) ? 'checked' : ''}><span>Ist ok für ${esc(p.name)}<br><small>So wenig, dass nichts geändert werden muss</small></span></label>`).join('')}
    <fieldset id="swaprest" style="border:0;padding:0;margin:14px 0" ${all ? 'disabled hidden' : ''}><label class="f">Ersetzen durch (leer heißt weglassen)<input id="sto" name="to" value="${esc(own?.mode ? own.to : c?.to)}"></label>
    ${[['alle', 'Für alle im Topf so kochen'], ['getrennt', 'Nur für die betroffene Portion'], ['nein', 'Geht nicht, Rezept dann nicht vorschlagen']].map(([v, t]) => `<label class="chk"><input type="radio" name="mode" value="${v}" required ${cur === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
    <div class="row" style="margin-top:14px"><button class="btn grow">Speichern</button>${own ? btn('swapReset', 'Automatisch', 'alt', `data-id="${id}" data-k="${esc(key)}"`) : ''}</div></form>`);
}
function recForm(id, pre = {}) {
  const r = id ? recipe(id) : { meals: ['a'], servings: 4, ...JSON.parse(ls.get('entwurf') || '{}'), ...pre };
  form(id ? 'rec' : 'recneu', id ? 'Rezept bearbeiten' : 'Neues Rezept', `${id ? '' : `<section class="card"><label class="f" style="margin:0">Link oder kopierter Text<textarea id="imp" rows="3" placeholder="Aus Instagram, Pinterest oder einer Webseite" style="min-height:80px"></textarea></label><div class="row" style="margin-top:8px">${btn('impPaste', 'Einfügen', 'grow')}${btn('impGo', 'Übernehmen', 'alt', 'style="background:var(--bg)"')}</div>${canRead() ? `<div class="row pair">${[['impc', `${svg('kamera')}Kamera`, 'capture="environment"'], ['impf', `${svg('bild')}Screenshots`, 'multiple']].map(([k, t, x]) => `<label class="btn alt pic">${t}<input type="file" id="${k}" accept="image/*" ${x} data-c="${k}" class="vh" aria-label="${k === 'impc' ? 'Rezept mit der Kamera fotografieren und lesen' : 'Screenshots lesen'}"></label>`).join('')}</div>` : ''}<p id="impmsg" class="dim" role="status" style="margin-bottom:0">${canRead() ? 'Fotografiere ein Rezept aus einem Kochbuch oder einer Zeitschrift, oder teile es aus einer anderen App.' : 'Oder in der anderen App auf Teilen tippen und Küchenhelfer wählen.'}</p></section>`}<form data-s="recSave" data-id="${id || ''}" id="recform">
    <label class="f">Name<input id="rt" name="title" required value="${esc(r.title)}"></label>
    <label class="f">Foto<input type="file" id="rp" accept="image/*" data-c="photo" style="display:block"></label><div id="prev">${r.thumb ? plate(r, 90) : ''}</div>
    <div class="row"><label class="f grow">Dauer in Minuten<input id="rm" name="minutes" type="number" inputmode="numeric" min="1" max="999" value="${esc(r.minutes)}"></label><label class="f grow">Portionen<input id="rs" name="servings" type="number" inputmode="numeric" min="1" max="30" required value="${esc(r.servings)}"></label></div>
    <label class="f">Kategorie<select id="rk" name="cat"><option value="">Automatisch${r.title ? ': ' + L.CATS.find(c => c[0] === L.catOf({ ...r, cat: '' }))[1] : ''}</option>${L.CATS.map(([k, t]) => `<option value="${k}" ${r.cat === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <fieldset style="border:0;padding:0;margin:14px 0 0"><legend style="font-weight:600">Passt zu</legend><div class="row">${MS.map(k => [k, MN[k]]).map(([k, t]) => `<label class="chk grow"><input type="checkbox" name="meals" value="${k}" ${r.meals?.includes(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>
    <label class="f">Zutaten, eine pro Zeile<textarea id="ri" name="ingredients" rows="8" placeholder="400 g Spaghetti&#10;2 EL Olivenöl&#10;Salz">${esc(r.ingredients)}</textarea></label>
    <label class="f">Anleitung, ein Schritt pro Zeile<textarea id="ra" name="steps" rows="7">${esc(r.steps)}</textarea></label>
    <label class="f">Link zum Original<input id="rl" name="link" type="url" inputmode="url" placeholder="https://" value="${esc(r.link)}"></label>
    <div class="row acts"><button class="btn grow">Rezept speichern</button>${id ? btn('recDel', 'Löschen', 'txt', `data-id="${id}"`) : ''}</div></form>`);
  ui.newPhoto = null; ui.shots = []; ui.auto = {};
}
// Link, Text oder Screenshots übernehmen. Ausgefüllte Felder bleiben stehen.
const canRead = () => store.kind === 'cloud' && !!helferUrl;
async function importText(text, files = [], cam = false) {
  const msg = (t, k = '') => { const m = $('#impmsg'); if (m) { m.textContent = t; m.className = k || 'dim'; m.scrollIntoView({ block: 'nearest' }); } }, set = (i, v) => { const el = $(i); if (el && v && !el.value.trim()) { el.value = v; ui.auto[i] = el.value; } };
  const put = x => { set('#rt', x.title); set('#rm', x.minutes); set('#ri', x.ingredients); set('#ra', x.steps); set('#rl', x.link); if (x.servings) $('#rs').value = x.servings; $('#recform').dispatchEvent(new Event('input', { bubbles: true })); };
  const a = L.readRecipe(text), insta = /instagram\.com/i.test(text), need = () => $('#ri') && !$('#ri').value.trim(), smart = canRead() && (files.length || a.link || text.length > 60);
  if (!a.link && !a.title && !files.length) return msg('Hier steht noch nichts zum Übernehmen.');
  // Anderer Link, anderes Rezept: Reste eines alten Entwurfs nicht vermischen
  if (a.link && $('#rl').value.trim() && $('#rl').value.trim() !== a.link) { for (const i of ['#rt', '#rm', '#ri', '#ra', '#rl']) $(i).value = ''; ui.newPhoto = null; $('#prev').innerHTML = ''; }
  if (!smart || a.ingredients) { put(a); if (!need() && !files.length) return msg('Übernommen. Bitte kurz durchsehen.'); } else put({ link: a.link });
  const hint = cam ? 'Auf dem Foto war kein Rezept zu erkennen. Geh näher heran, mit gutem Licht und ohne Schatten.' : files.length ? 'Auf den Bildern war kein Rezept zu erkennen. Die Zutatenliste muss gut lesbar sein.' : canRead() ? (insta ? 'Instagram gibt den Text nicht her. Mach Screenshots vom Text mit den Zutaten und tippe auf „Screenshots“.' : 'Auf der Seite war kein Rezept zu finden. Mach Screenshots davon und tippe auf „Screenshots“.') : a.link ? 'Der Link ist gespeichert. Kopiere ' + (insta ? 'in Instagram den Beitragstext' : 'die Zutaten von der Seite') + ' und füge ihn hier auch ein.' : 'Zutaten waren nicht zu erkennen. Bitte unten eintragen.';
  if (!smart) return msg(hint);
  const box = $('#imp'), here = () => $('#imp') === box && sheet.open, stop = new AbortController(), ready = busy(cam ? 'Ich lese dein Foto' : files.length ? 'Ich lese deine Screenshots' : 'Ich lese das Rezept', () => stop.abort());
  msg(''); // here: Wurde das Fenster inzwischen geschlossen, darf nichts in ein anderes Formular laufen
  try {
    const bilder = []; for (const f of files.slice(0, 4)) bilder.push(await shrink(f, 1600, 1400000));
    const x = await (await fetch(helferUrl, { method: 'POST', body: JSON.stringify({ hid: ls.get('haushalt'), ausweis: await backend.ausweis(), url: a.link, text: text.length > 60 ? text : '', bilder }), signal: AbortSignal.any([stop.signal, AbortSignal.timeout(90000)]) })).json(); if (!here()) return; if (x.fehler) throw new Error(x.fehler);
    const t = x.ingredients ? {} : L.readRecipe(x.text); if (x.link && $('#rl').value === a.link) $('#rl').value = x.link;
    put({ title: x.title || t.title || a.title, minutes: x.minutes || t.minutes, servings: x.servings || t.servings, ingredients: x.ingredients || t.ingredients, steps: x.steps || t.steps });
    if (x.foto && !ui.newPhoto) { const f = await (await fetch(x.foto, { signal: stop.signal })).blob(), p = { full: await shrink(f, 1200, 700000), thumb: await shrink(f, 280, 30000) }; if (here()) { ui.newPhoto = p; $('#prev').innerHTML = plate(p, 90); } }
    if (here()) msg(need() ? hint : 'Ausgefüllt. Bitte kurz durchsehen, vor allem die Mengen.' + (cam && ui.shots.length < 4 ? ' Geht das Rezept auf einer anderen Seite weiter? Dann mach einfach noch ein Foto.' : ''), need() ? 'note warn' : 'note');
  } catch { if (!here()) return; put(a); msg(stop.signal.aborted ? 'Abgebrochen. Was schon da ist, bleibt stehen.' : need() ? 'Das Lesen hat gerade nicht geklappt. Versuch es gleich noch einmal. ' + (a.link ? 'Der Link bleibt gespeichert.' : '') : 'Übernommen. Bitte kurz durchsehen.', 'note warn'); } finally { ready(); }
}
// Großer Arbeitskreis über dem ganzen Bildschirm. Gibt die Funktion zum Beenden zurück.
function busy(title, onStop) {
  const el = document.createElement('div'), t0 = Date.now(), rest = [...sheet.children]; el.className = 'busy'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="ring"><i></i>${svg('rezepte')}</div><h2>${title}</h2><p id="busyt">Bitte kurz warten</p><div class="bar"><i></i></div><button type="button" class="btn alt">Abbrechen</button>`;
  el.querySelector('button').onclick = onStop; rest.forEach(x => { x.inert = true; }); sheet.append(el); el.querySelector('button').focus({ preventScroll: true });
  const iv = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); el.querySelector('#busyt').textContent = s < 8 ? 'Bitte kurz warten' : s < 30 ? 'Zutaten und Schritte werden herausgesucht' : 'Dauert heute etwas länger, ich bin noch dran'; }, 1000);
  return () => { clearInterval(iv); el.remove(); rest.forEach(x => { x.inert = false; }); };
}
async function shrink(file, max, limit) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try { await im.decode(); } finally { URL.revokeObjectURL(u); }
  for (let s = max, q = .8; ; s *= .8, q -= .05) {
    const f = Math.min(1, s / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, im.width * f); c.height = Math.max(1, im.height * f);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', Math.max(q, .4)); if (url.length < limit || s < 120) return url;
  }
}
function cookSheet(id) {
  const r = recipe(id), st = steps(r), i = ui.step = Math.max(0, Math.min(ui.step, st.length - 1)), ings = L.parseLines(r.ingredients), now = L.stepNeeds(st, i, ings);
  const [d, m] = ui.slot ? ui.slot.split('_') : [today()], a = L.analyze(r, ui.slot ? table(d, m) : people(), d), all = ui.allIng || !now.length;
  const list = l => `<ul class="list">${l.map(k => { const c = a.conflicts.find(x => x.i === k); return `<li><span class="q">${qty(r, ings[k])}</span><span class="t">${esc(ings[k].n)}${c ? `<br><small>${swapText(c)}</small>` : ''}</span></li>`; }).join('')}</ul>`;
  open(r.title, `<p class="dim" style="margin:0">Schritt ${i + 1} von ${st.length}, für ${portions(r)} ${portions(r) === 1 ? 'Portion' : 'Portionen'}</p><div class="step">${esc(st[i])}</div>
    ${now.length ? `<section class="card need"><h3>Dafür brauchst du</h3>${list(now)}</section>` : ''}
    ${ings.length && now.length < ings.length ? `${now.length ? btn('allIng', ui.allIng ? 'Alle Zutaten ausblenden' : 'Alle Zutaten zeigen', 'txt') : '<h3>Alle Zutaten</h3>'}${all ? list(ings.map((_, k) => k)) : ''}` : ''}
    <div class="row stick">${btn('step', 'Zurück', 'alt grow', `data-v="-1" ${i ? '' : 'disabled'}`)}${i < st.length - 1 ? btn('step', 'Weiter', 'grow', 'data-v="1"') : btn('close', 'Fertig', 'grow')}</div>`, 'cook');
}
const RCH = k => `<option value="${k}">${k === 'wort' ? 'andere Zutat …' : L.RULES[k].label}</option>`;
// Eigene Unverträglichkeiten kann jeder ändern, Namen, Farbe und Entfernen nur der Admin.
function personForm(id, back = '') {
  const p = id ? person(id) : { name: '', rules: [], order: people().length }, adm = isAdmin(); ui.rules = structuredClone(p.rules || []); ui.back = back;
  const taken = people().filter(x => x.id !== id).map(color), cur = id ? color(p) : COLORS.find(c => !taken.includes(c)) || color(p);
  form('person', id ? p.name : 'Neue Person', `<form data-s="personSave" data-id="${id || ''}">${adm ? `<label class="f" style="margin-top:0">Name<input id="pn" name="name" required value="${esc(p.name)}"></label><fieldset><legend>Farbe</legend><div class="pcol">${COLORS.map((c, i) => `<label style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === cur ? 'checked' : ''} aria-label="${CNAME[i]}${taken.includes(c) ? ', schon vergeben' : ''}"><i>${svg('ok')}</i></label>`).join('')}</div></fieldset>` : ''}
    <h3>Was geht nicht?</h3><div id="rules"></div><div class="row"><select id="radd" class="grow" style="width:auto" aria-label="Einschränkung auswählen">${[...Object.keys(L.RULES), 'wort'].map(RCH).join('')}</select>${btn('ruleAdd', 'Dazu', 'alt')}</div>
    <label class="f">Geht trotzdem<input id="pok" name="ok" value="${esc(p.ok)}" placeholder="z. B. Ananas, Kiwi"></label><small>Die App erkennt Zutaten am Namen. Das ersetzt keinen ärztlichen Rat.</small>
    <div class="row acts"><button class="btn grow">Speichern</button>${adm && id && id !== adminId() ? btn('personDel', 'Entfernen', 'txt', `data-id="${id}"`) : ''}</div></form>`);
  drawRules();
}
function readRules() { document.querySelectorAll('#rules [data-r]').forEach(e => { ui.rules[e.dataset.r][e.dataset.f] = e.value; }); }
function drawRules() {
  $('#rules').innerHTML = ui.rules.map((r, i) => `<div class="card" style="padding:10px 16px 14px;margin-bottom:10px"><div class="row"><b class="grow">${r.id === 'wort' ? 'Keine Zutat' : esc(L.ruleLabel(r))}</b>${btn('ruleDel', 'Entfernen', 'txt', `data-i="${i}"`)}</div>${r.id === 'wort' ? `<input id="rw${i}" data-r="${i}" data-f="word" value="${esc(r.word)}" aria-label="Zutat" placeholder="z. B. Sellerie">` : ''}
    <details ${r.from || r.to ? 'open' : ''}><summary class="dim" style="padding:8px 0">Nur für einen Zeitraum</summary><div class="row"><label class="grow"><small>von</small><input type="date" id="rf${i}" data-r="${i}" data-f="from" value="${esc(r.from)}"></label><label class="grow"><small>bis</small><input type="date" id="rto${i}" data-r="${i}" data-f="to" value="${esc(r.to)}"></label></div></details></div>`).join('') || '<p class="dim">Isst alles.</p>';
}
const period = r => r.from || r.to ? ` (${r.from ? 'ab ' + fmt(r.from, { day: 'numeric', month: 'numeric' }) : ''}${r.from && r.to ? ' ' : ''}${r.to ? 'bis ' + fmt(r.to, { day: 'numeric', month: 'numeric' }) : ''})` : '';
const go = (a, t, d = '', sub = '') => `<button type="button" class="go" data-a="${a}" ${d}><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
function familySheet() {
  open('Unverträglichkeiten', people().map(p => { const rs = (p.rules || []).filter(r => !r.to || r.to >= today()); return `<button type="button" class="go" data-a="person" data-id="${p.id}" data-back="family">${av(p, 40)}<span style="padding:10px 0"><b>${esc(p.name)}</b><br><small>${[p.id === mainCook() ? 'kocht meistens' : '', rs.length ? esc(rs.map(r => L.ruleLabel(r) + period(r)).join(', ')) : 'isst alles'].filter(Boolean).join(', ')}</small></span></button>`; }).join(''));
}
// ---------- Erinnerungen ----------
const canPush = () => store.kind === 'cloud' && pushKey && erinnerungen && 'Notification' in window && 'serviceWorker' in navigator;
const pushOn = () => canPush() && Notification.permission === 'granted' && ls.get('push');
const pushCard = () => canPush() && !pushOn() && Notification.permission !== 'denied' && ls.get('pushSpaeter') !== thisWeek() ? `<section class="card"><b>Soll ich dich an die Häkchen erinnern?</b><p>Nur, wenn dein Eintrag für die nächste Woche fehlt.</p><div class="row">${btn('pushAsk', 'Ja, erinnern', 'grow')}${btn('pushLater', 'Später', 'txt')}</div></section>` : '';
async function pushSave() { const t = await backend.pushToken(pushKey), id = L.hash(t), old = ls.get('push'); if (old && old !== id) store.del('devices', old); const d = D().devices[id]; if (d?.pid !== me() || d?.token !== t) store.set('devices', id, { pid: me(), token: t, at: Date.now() }); ls.set('push', id); }
function pushSheet() {
  const st = store.kind !== 'cloud' ? 'In der Vorschau gibt es keine Erinnerungen. Sie kommen mit der gemeinsamen Datenbank.' : !pushKey || !erinnerungen ? 'Der Erinnerungsdienst ist noch nicht eingerichtet. Siehe Anleitung, Schritt 5.' : !canPush() ? 'Dieser Browser kann keine Hinweise anzeigen. Öffne die App in Chrome.' : Notification.permission === 'denied' ? 'Hinweise sind am Handy gesperrt. Lange auf das App-Symbol tippen, dann App-Info und Benachrichtigungen erlauben.' : pushOn() ? 'Auf diesem Handy eingeschaltet.' : 'Auf diesem Handy noch aus.';
  open('Erinnerungen', `<p class="card">${st}</p>${canPush() && Notification.permission !== 'denied' ? pushOn() ? btn('pushOff', 'Ausschalten', 'alt wide') : btn('pushAsk', 'Einschalten', 'wide') : ''}
    <h3>Nur wer noch fehlt, bekommt einen Hinweis</h3><ul class="list"><li><span class="q">Mi, Do</span><span class="t">gegen 17 Uhr</span></li><li><span class="q">Freitag</span><span class="t">gegen 9, 13, 16 und 17 Uhr</span></li><li><span class="q">Fr, 18 Uhr</span><span class="t">Wer kocht, erfährt, wer fehlt</span></li></ul>`);
}
function planSet() {
  const s = settings();
  open('Planung', `<label class="f">Wer kocht meistens?<select data-c="maincook" id="maincook">${people().map(p => `<option value="${p.id}" ${p.id === mainCook() ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
    <label class="f">Höchstens so lange an Werktagen<select id="maxm" data-c="maxm">${[20, 30, 40, 60, 0].map(n => `<option value="${n}" ${n === s.maxMinutes ? 'selected' : ''}>${n ? n + ' Minuten' : 'Egal'}</option>`).join('')}</select></label>
    <fieldset><legend>Gerichte vorschlagen für</legend>${MS.map(k => `<label class="chk"><input type="checkbox" data-c="pm" value="${k}" ${s.meals.includes(k) ? 'checked' : ''}><span>${MN[k]}</span></label>`).join('')}</fieldset>`);
}
const KIND = ['Gefällt mir', 'Verwirrend', 'Fehler', 'Wunsch'];
function fbSheet(where) {
  const l = rows('feedback').filter(f => f.by === me()).sort((a, b) => !!a.done - !!b.done || b.at - a.at); if (where) ui.fbPage = where;
  rueck.innerHTML = `<div class="in"><div class="hd"><h2 id="rueck-t">Dein Feedback</h2><button type="button" class="x" data-a="fbClose" aria-label="Schließen">${svg('x')}</button></div><form data-s="fbAdd"><p class="dim" style="margin-top:0">Zu: ${esc(ui.fbPage || 'App')}</p><div class="tri">${KIND.map((k, i) => `<button type="button" data-a="fbKind" data-v="${k}" aria-pressed="${i === 1}">${k}</button>`).join('')}</div><textarea id="fbq" aria-label="Dein Feedback" placeholder="Ein Satz reicht." required style="margin-top:10px">${esc(ui.fbText)}</textarea><button class="btn wide" style="margin-top:8px">Absenden</button></form>
    ${l.length ? `<h3>Von dir</h3><ul class="list">${l.slice(0, 8).map(f => `<li><span class="t">${esc(f.text)}<br><small>${esc([f.kind, f.page].filter(Boolean).join(', '))}</small></span>${f.done ? '<span class="tag ok">Erledigt</span>' : ''}</li>`).join('')}</ul>` : ''}</div>`;
  if (!rueck.open) rueck.showModal(); placeToast(); rueck.scrollTop = 0;
}
function basicsSheet() {
  const b = rows('basics').sort((x, y) => x.name.localeCompare(y.name, 'de'));
  open('Basiszutaten', `<p class="dim">Haken heißt: ist zu Hause. Was ihr abwählt, landet auf der Einkaufsliste.</p>${b.length ? b.map(x => `<div class="row"><label class="chk grow"><input type="checkbox" data-c="basic" data-id="${x.id}" ${x.have ? 'checked' : ''}><span>${esc(x.name)}</span></label>${btn('basicDel', 'Entfernen', 'txt', `data-id="${x.id}"`)}</div>`).join('') : btn('basicSeed', 'Übliche Basiszutaten laden', 'wide')}
    <form class="add" data-s="basicAdd" style="margin-top:14px"><input id="bq" placeholder="Weitere Basiszutat" aria-label="Weitere Basiszutat"><button class="btn" aria-label="Dazu">${svg('plus')}</button></form>`);
}
// Schritt 1 vor der Wochenliste: freiwillig kurz durchsehen, was zu Hause ausgeht
function basicsFirst() {
  const b = rows('basics').sort((x, y) => x.name.localeCompare(y.name, 'de')), out = b.filter(x => !x.have).length;
  open('Was ist ausgegangen?', `<p class="dim" style="margin-top:0">Schritt 1 von 2, freiwillig. Antippen, was fehlt. Es kommt gleich auf die Liste.</p>${b.length ? `<div class="bas">${b.map(x => `<button type="button" data-a="basT" data-id="${x.id}" aria-pressed="${!x.have}">${x.have ? '' : svg('einkauf')}${esc(x.name)}</button>`).join('')}</div>` : btn('basicSeed', 'Übliche Basiszutaten laden', 'alt wide')}
    <div class="stick">${btn('shopWeekGo', out ? `Weiter, ${out} ${out === 1 ? 'fehlt' : 'fehlen'}` : 'Nichts fehlt, weiter', 'wide')}</div>`);
}
function setBasic(id, have) {
  const b = D().basics[id], on = rows('shopping').find(x => !x.done && L.keyOf(x.n) === L.keyOf(b.name)); store.merge('basics', id, { have });
  if (!have && !on) { addShop({ n: b.name, q: null, u: '' }, 'basis'); return true; }
  if (have && on?.src === 'basis') store.del('shopping', on.id);
}
function shopPlanSheet() {
  const w = ui.shopWeek ??= planWeek || (L.weekday(today()) >= 4 ? nextWeek() : thisWeek()), ds = L.range(w, 7).filter(d => d >= today());
  const slots = Object.entries(D().plan).filter(([id, e]) => ds.includes(id.slice(0, 10)) && e.recipeId && e.cook !== 'self' && recipe(e.recipeId)), fresh = slots.filter(([, e]) => !e.shopped);
  const list = ui.shopList = L.planNeeds({ slots: fresh.map(([id, e]) => ({ id, recipeId: e.recipeId })), recipes: Object.fromEntries(rows('recipes').map(r => [r.id, r])), who: table, guests });
  ui.shopSlots = fresh.map(([id]) => id); const have = new Set(rows('basics').filter(b => b.have).map(b => L.keyOf(b.name)));
  const miss = people().filter(p => !D().checks[L.checkId(w, p.id)]).map(p => p.name);
  form('shopplan', 'Zutaten für die Woche', `<p class="dim" style="margin-top:0">Schritt 2 von 2</p><div class="seg">${[[thisWeek(), 'Diese Woche'], [nextWeek(), 'Nächste Woche']].map(([k, t]) => `<button type="button" data-a="shopWeek" data-w="${k}" aria-pressed="${w === k}">${t}</button>`).join('')}</div>${miss.length ? `<p class="card">${esc(miss.join(' und '))} ${miss.length === 1 ? 'hat' : 'haben'} nichts eingetragen und ${miss.length === 1 ? 'ist' : 'sind'} nicht eingerechnet.</p>` : ''}
    ${list.length ? `<p class="dim">Was ihr als Basiszutat zu Hause habt, ist schon abgewählt.</p><form data-s="shopPlanSave">${L.DEPTS.map((dn, di) => { const l = list.map((x, i) => ({ ...x, i })).filter(x => L.deptOf(x.n) === di); return l.length ? `<h3 class="dim">${dn}</h3>${l.map(x => `<label class="chk"><input type="checkbox" name="i" value="${x.i}" ${have.has(x.key) ? '' : 'checked'}><span>${esc(x.n)}</span><span class="dim" style="flex:none">${esc(L.fmtQty(x.q, x.u))}</span></label>`).join('')}` : ''; }).join('')}<div class="stick"><button class="btn wide">Auf die Einkaufsliste</button></div></form>` : `<p>${slots.length ? 'Alles aus diesem Plan steht schon auf der Liste.' : 'Für diese Woche ist noch nichts geplant.'}</p>`}`);
}
function addShop(item, src) {
  const same = rows('shopping').find(x => !x.done && L.keyOf(x.n) === L.keyOf(item.n) && ((x.q == null && item.q == null) || (x.q != null && item.q != null && x.u === item.u)));
  if (same) { if (item.q != null) store.merge('shopping', same.id, { q: same.q + item.q }); return; }
  const bare = item.q != null && rows('shopping').find(x => !x.done && x.src === 'basis' && x.q == null && L.keyOf(x.n) === L.keyOf(item.n));
  if (bare) return store.merge('shopping', bare.id, { q: item.q, u: item.u || '', src });
  store.set('shopping', newId(), { n: item.n, q: item.q ?? null, u: item.u || '', note: '', dept: L.deptOf(item.n), by: me(), at: Date.now(), done: 0, src });
}
const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok); } catch { form('copy', 'Zum Kopieren markieren', `<textarea rows="10" readonly>${esc(t)}</textarea>`); } };
const inviteUrl = () => `${location.origin}${location.pathname}?einladung=${ls.get('haushalt')}`;
function whoAmI() { ui.view = whoAmI; ui.form = null; open('Wer bist du?', people().map(p => `<button type="button" class="go" data-a="iam" data-id="${p.id}">${av(p, 40)}<span><b>${esc(p.name)}</b></span></button>`).join('')); }
const home = () => isCook() ? 'plan' : 'woche';
const nav = t => { close(); location.hash = t; };

// ---------- Aktionen ----------
const A = {
  close: () => ui.dirty ? sure(leave) : leave(), yes() { const f = ui.yes; close(); f(); }, tab: d => { if (checkWeek) return leaveCheck(() => { if (history.state?.check) return history.back(); checkWeek = null; draft = null; render(); }); draft = null; if (location.hash === '#' + d.v) { tab = d.v; render(); } else location.hash = d.v; }, who: whoAmI, menu: () => nav('einstellungen'), family: () => show(familySheet), planSet: () => show(planSet), feedback: () => fbSheet(sheet.open ? 'Fenster ' + $('#sheet-t').textContent + (sheet.classList.contains('cook') ? ', beim Kochen' : '') : $('#top h1').textContent), fbClose: () => rueck.close(), fbKind: (d, el) => document.querySelectorAll('[data-a=fbKind]').forEach(b => b.setAttribute('aria-pressed', b === el)),
  iam: d => { ls.set('ich', d.id); if (pushOn()) pushSave().catch(() => {}); ls.set('ansicht', null); draft = null; checkWeek = null; close(); tab = home(); location.hash = tab; render(); },
  ansicht: d => { ls.set('ansicht', d.v); tab = home(); nav(tab); render(); },
  check: d => leaveCheck(() => { close(); $('#toast').className = ''; if (!checkWeek && !history.state?.check) history.pushState({ check: 1 }, ''); checkWeek = d.w; draft = null; render(); $('#main').scrollTop = 0; }),
  tick: d => { if (Date.now() - painted < 500) return; draft.on[d.k] = !draft.on[d.k]; draft.dirty = true; render(); },
  tickCol: d => { const ks = DAYS.map((_, i) => i).filter(i => L.addDays(draft.w, i) >= today()), on = !ks.every(i => draft.on[i + d.m]); ks.forEach(i => draft.on[i + d.m] = on); draft.dirty = true; render(); },
  cat: d => { recCat = d.v; render(); }, recMeal: d => { recMeal = recMeal === d.v ? '' : d.v; if (!rows('recipes').some(r => inCat(r) && (!recMeal || r.meals?.includes(recMeal)))) recCat = ''; render(); }, swapCat: d => { swapCat = d.v; swapFilter(); },
  asLast: () => { draft.on = fromLast(draft.w); draft.dirty = true; render(); },
  checkSave: () => saveCheck(Object.fromEntries(Object.entries(draft.on).filter(([, v]) => v))), away: () => ask('Die ganze Woche nicht dabei?', 'Ja, bin weg', () => saveCheck({})),
  mine: d => { const w = L.mondayOf(d.d), id = L.checkId(w, me()), c = D().checks[id]; store.merge('checks', id, { on: { [L.weekday(d.d) + d.m]: !isMine(d.d, d.m) }, at: Date.now(), ...(w === thisWeek() || new Date() > L.deadline(w) ? { late: true, seen: false } : c ? {} : { late: false }) }); },
  day: d => { ui.who = null; show(() => daySheet(d.d), null); }, whoCooks: d => { ui.who = d.id; refresh(); }, more: d => show(() => moreSheet(d.id)),
  cookSet: d => { const e = D().plan[d.id] || {}, my = me(), self = { [my]: d.v === 'solo' ? !e.self?.[my] : false };
    store.merge('plan', d.id, { self, ...(d.v === 'solo' ? {} : { cook: d.v === 'ich' ? (e.cook === my ? null : my) : e.cook === 'self' ? null : 'self' }) }); ui.who = d.id; },
  pushInfo: () => show(pushSheet), pushLater: () => { ls.set('pushSpaeter', thisWeek()); render(); },
  pushAsk: async () => { try { if (await Notification.requestPermission() !== 'granted') toast('Hinweise sind nicht erlaubt worden.'); else { await pushSave(); toast('Erinnerungen sind eingeschaltet.'); } } catch { toast('Einschalten hat nicht geklappt. Prüfe die Verbindung und versuch es noch einmal.'); } render(); refresh(); },
  pushOff: () => { store.del('devices', ls.get('push')); ls.set('push', null); ls.set('pushSpaeter', thisWeek()); refresh(); },
  planWeek: d => { planWeek = d.w; render(); }, seen: d => rows('checks').filter(c => c.id.startsWith(d.w) && c.late).forEach(c => store.merge('checks', c.id, { seen: true })),
  fill: () => fill(false), redo: () => ask('Diese Woche neu mischen? Selbst Ausgesuchtes und schon Eingekauftes bleibt.', 'Neu mischen', () => fill(true)),
  guest: d => store.merge('presence', d.id, { guests: Math.max(0, Math.min(12, guests(d.id) + +d.v)) }),
  swapList: d => swapSheet(d.id),
  slotSet: d => { const old = D().plan[d.id]; store.set('plan', d.id, { ...keepCook(d.id), recipeId: d.r, locked: true }); changed(old); A.day({ d: d.id.slice(0, 10) }); },
  slotClear: d => { const old = D().plan[d.id]; store.set('plan', d.id, keepCook(d.id)); A.day({ d: d.id.slice(0, 10) }); if (old.shopped) changed(old); else toast('Mahlzeit geleert.', 'Rückgängig', () => store.set('plan', d.id, old)); },
  rec: d => { ui.portions = null; ui.prefs = false; ui.rec = d.id; ui.slot = d.slot; show(() => recSheet(d.id, d.slot)); },
  por: d => { const r = recipe(ui.rec), base = portions(r); ui.portions = Math.max(1, base + +d.v); refresh(); },
  prefs: () => { ui.prefs = !ui.prefs; refresh(); },
  pref: d => { const cur = D().people[me()].prefs?.[d.k]?.v, v = cur === +d.v ? null : +d.v; store.merge('people', me(), { prefs: { [d.k]: { v, n: d.n } } }); },
  rate: d => { const id = `${d.id}_${me()}`; if (D().ratings[id]?.stars === +d.v) store.del('ratings', id); else store.set('ratings', id, { stars: +d.v }); },
  dislike: d => { const id = `${d.id}_${me()}`; if (D().ratings[id]?.stars === 1) store.del('ratings', id); else { store.set('ratings', id, { stars: 1 }); rows('wishes').filter(w => w.recipeId === d.id && w.by === me()).forEach(w => store.del('wishes', w.id)); } },
  wish: d => { const on = wishes().some(x => x.recipeId === d.id && x.by === me()); rows('wishes').filter(x => x.recipeId === d.id && x.by === me()).forEach(x => store.del('wishes', x.id)); if (on) return; store.set('wishes', newId(), { recipeId: d.id, by: me(), at: Date.now() }); if (D().ratings[`${d.id}_${me()}`]?.stars === 1) store.del('ratings', `${d.id}_${me()}`); },
  wishDel: d => store.del('wishes', d.id),
  recNew: () => recForm(), impGo: () => importText($('#imp').value),
  impPaste: async () => { try { const t = await navigator.clipboard.readText(); if (!t.trim()) throw 0; $('#imp').value = t; importText(t); } catch { $('#imp').focus(); $('#impmsg').textContent = 'Lange in das Feld tippen und „Einfügen“ wählen, danach „Übernehmen“.'; } },
  recEdit: d => recForm(d.id),
  recPhoto: d => { // eigenes Feld, damit ein Abgleich im Hintergrund die Auswahl nicht wegräumt
    const el = document.createElement('input'); el.type = 'file'; el.accept = 'image/*';
    el.onchange = async () => { const f = el.files[0]; if (!f) return; try { const full = await shrink(f, 1200, 700000), thumb = await shrink(f, 280, 30000); store.setPhoto(d.id, full); ui.photoId = null; store.merge('recipes', d.id, { thumb, hasPhoto: true }); ui.photoId = d.id; ui.photo = full; refresh(); toast('Foto gespeichert.'); } catch { toast('Dieses Bild lässt sich nicht öffnen. Versuch ein JPG oder einen Screenshot.'); } };
    el.click();
  },
  recDel: d => ask('Rezept endgültig löschen?', 'Löschen', () => {
    for (const [id, e] of Object.entries({ ...D().plan })) if (e.recipeId === d.id) store.set('plan', id, keepCook(id));
    for (const w of rows('wishes')) if (w.recipeId === d.id) store.del('wishes', w.id);
    for (const p of people()) if (D().ratings[`${d.id}_${p.id}`]) store.del('ratings', `${d.id}_${p.id}`);
    if (recipe(d.id).hasPhoto) store.setPhoto(d.id, null); store.del('recipes', d.id); toast('Rezept gelöscht.');
  }),
  samples: () => { RECIPES.forEach(r => store.set('recipes', newId(), { ...r, at: Date.now() })); toast('Zehn Beispielrezepte geladen.'); },
  cook: async d => { if (!steps(recipe(d.id)).length) return toast('Dieses Rezept hat noch keine Anleitung.'); ui.step = 0; ui.allIng = false; show(() => cookSheet(d.id)); try { ui.wake = await navigator.wakeLock?.request('screen'); } catch { /* Display darf ausgehen */ } },
  step: d => { ui.step += +d.v; refresh(); sheet.scrollTop = 0; }, allIng: () => { ui.allIng = !ui.allIng; refresh(); },
  swapEdit: d => swapEdit(d.id, d.k, d.n), swapReset: d => { store.merge('recipes', d.id, { swaps: { [d.k]: null } }); leave(); },
  rules: () => personForm(me()), hell: d => { ls.set('hell', d.v || null); render(); }, farbe: d => store.merge('settings', 'haushalt', { farbe: d.v }),
  tasteMode: d => { tasteMode = +d.v; render(); }, taste: d => setTaste(d.k, d.n),
  fav: d => { const id = `${d.id}_${me()}`; if (D().ratings[id]?.stars === 5) store.del('ratings', id); else store.set('ratings', id, { stars: 5 }); },
  fbFilter: d => { fbKind = d.v; render(); },
  adminGive: () => { ui.view = null; ui.form = null; open('Wer soll Admin sein?', people().filter(p => p.id !== me()).map(p => `<button type="button" class="go" data-a="adminTo" data-id="${p.id}">${av(p, 40)}<span><b>${esc(p.name)}</b></span></button>`).join('') + '<p class="dim">Danach hast du keinen Zugriff mehr auf den Admin-Bereich.</p>'); },
  adminTo: d => ask(`${name(d.id)} zum Admin machen?`, 'Ja, weitergeben', () => { store.merge('settings', 'haushalt', { admin: d.id, adminUid: null }); nav('einstellungen'); }),
  person: d => personForm(d.id, d.back), personNew: () => personForm(),
  personDel: d => ask(`${name(d.id)} wirklich entfernen? Auch Sterne und Wünsche dieser Person werden gelöscht.`, 'Entfernen', () => {
    for (const id of Object.keys({ ...D().ratings })) if (id.endsWith('_' + d.id)) store.del('ratings', id);
    for (const w of rows('wishes')) if (w.by === d.id) store.del('wishes', w.id); store.del('people', d.id);
  }),
  ruleAdd: () => { readRules(); ui.rules.push({ id: $('#radd').value, from: '', to: '', word: '' }); drawRules(); touched(); }, ruleDel: d => { readRules(); ui.rules.splice(+d.i, 1); drawRules(); touched(); },
  shopEdit: d => { const x = D().shopping[d.id]; form('shop', x.n, `<form data-s="shopSave" data-id="${d.id}"><label class="f">Artikel mit Menge<input id="sn" name="n" required value="${esc([x.q != null ? L.fmtQty(x.q, x.u) : '', x.n].filter(Boolean).join(' '))}"></label><label class="f">Notiz<input id="sz" name="note" value="${esc(x.note)}" placeholder="z. B. die große Packung"></label><label class="f">Abteilung<select id="sd" name="dept">${L.DEPTS.map((t, i) => `<option value="${i}" ${i === x.dept ? 'selected' : ''}>${t}</option>`).join('')}</select></label><p class="dim">Eingetragen von ${esc(name(x.by))}</p><div class="row acts"><button class="btn grow">Speichern</button>${btn('shopDel', 'Löschen', 'txt', `data-id="${d.id}"`)}</div></form>`); },
  shopDel: d => { store.del('shopping', d.id); close(); }, shopClear: () => {
    const old = Object.entries(D().shopping).filter(([, x]) => x.done); old.forEach(([id]) => store.del('shopping', id));
    toast(`${old.length} Artikel entfernt.`, 'Rückgängig', () => old.forEach(([id, x]) => store.set('shopping', id, x)));
  },
  shopPlan: () => { ui.shopWeek = null; show(basicsFirst); }, shopWeekGo: () => shopPlanSheet(), basT: d => setBasic(d.id, !D().basics[d.id].have), shopWeek: d => { ui.shopWeek = d.w; shopPlanSheet(); }, basics: () => show(basicsSheet),
  basicSeed: () => BASICS.forEach(n => store.set('basics', newId(), { name: n, have: true })), basicDel: d => store.del('basics', d.id),
  fbDone: d => { store.merge('feedback', d.id, { done: !D().feedback[d.id].done }); },
  fbCopy: () => { const l = rows('feedback').filter(f => !f.done); copy(`Feedback zum Küchenhelfer, ${fmt(today())}\n${fbShort(l)}\n${groupFb(l).map(([pg, x]) => `\n${pg}\n${x.map(f => `- ${f.kind ? f.kind + ': ' : ''}${f.text} (${D().people[f.by]?.name || 'Jemand'})`).join('\n')}`).join('\n')}`, 'Zusammenfassung kopiert.'); },
  backup: () => copy(JSON.stringify(D(), (k, v) => k === 'thumb' ? undefined : v), 'Daten kopiert.'),
  invite: async () => { const url = inviteUrl(); if (navigator.share) { try { await navigator.share({ title: 'Küchenhelfer', text: 'Komm in unsere Küche:', url }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(url, 'Einladungslink kopiert. Gib ihn nur der Familie.'); },
  signOut: async () => { if (ls.get('push')) { store.del('devices', ls.get('push')); ls.set('push', null); } store.close?.(); store = null; checkNet(); ls.set('haushalt', null); await backend.signOut(); },
  signIn: async () => { try { await backend.signIn(); } catch (e) { if (!/popup-closed|cancelled/.test(e.code)) toast('Anmelden hat nicht geklappt: ' + e.code); } },
  setupCook: (d, el) => { document.querySelectorAll('[data-a=setupCook]').forEach(b => b.setAttribute('aria-pressed', b === el)); },
  chip: (d, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true'),
  setupBack: () => { ui.names = null; render(); },
  reload: () => { navigator.serviceWorker.getRegistration().then(r => r?.waiting?.postMessage('neu')); },
};
function setTaste(k, n) { const cur = person(me()).prefs?.[k]?.v; store.merge('people', me(), { prefs: { [k]: { v: cur === tasteMode ? null : tasteMode, n } } }); }
const keepCook = id => { const e = D().plan[id] || {}; return { ...(e.cook ? { cook: e.cook } : {}), ...(e.self ? { self: e.self } : {}) }; };
function changed(old) { if (old?.shopped) toast('Die Zutaten vom alten Gericht stehen noch auf der Einkaufsliste.', 'Zur Liste', () => nav('einkauf')); }
function fill(replace) {
  const ds = L.range(planWeek, 7).filter(d => d >= today());
  const r = L.fillPlan({ dates: ds, meals: settings().meals, who: (d, m) => needCook(d, m) ? [] : table(d, m), guests: id => { const [d, m] = id.split('_'); return needCook(d, m) ? 0 : guests(id); }, recipes: rows('recipes').filter(r => !noIng(r)), plan: D().plan, ratings: ratings(), wishes: wishes().map(w => w.recipeId).filter(Boolean), maxMinutes: settings().maxMinutes, replace });
  r.entries.forEach(e => store.set('plan', e.id, { ...keepCook(e.id), ...(e.recipeId ? { recipeId: e.recipeId } : {}) }));
  toast(r.empty.length ? `${r.empty.length} ${r.empty.length === 1 ? 'Mahlzeit bleibt' : 'Mahlzeiten bleiben'} offen. Dafür fehlt ein Rezept, das für alle passt.` : 'Die Woche steht. Antippen zum Austauschen.');
}

// ---------- Formulare ----------
const S = {
  recSave(f, d) {
    const meals = f.getAll('meals'), id = d.id || newId(), old = d.id ? D().recipes[d.id] : { swaps: {}, by: me(), at: Date.now() };
    if (!meals.length) return toast('Wähle mindestens eine Mahlzeit, zu der das Rezept passt.');
    if (!f.get('ingredients').trim() && !f.get('link').trim()) return toast('Trag Zutaten oder einen Link ein.');
    const r = { ...old, title: f.get('title').trim(), minutes: +f.get('minutes') || null, servings: +f.get('servings') || 4, meals, cat: f.get('cat'), ingredients: f.get('ingredients').trim(), steps: f.get('steps').trim(), link: f.get('link').trim(), sample: false };
    if (ui.newPhoto) { r.thumb = ui.newPhoto.thumb; r.hasPhoto = true; store.setPhoto(id, ui.newPhoto.full); ui.photoId = null; }
    store.set('recipes', id, r); if (!d.id) ls.set('entwurf', null);
    if (d.id && ui.up) leave(); else A.rec({ id }); toast('Rezept gespeichert.');
  },
  swapSave(f, d) { store.merge('recipes', d.id, { swaps: { [d.k]: { to: (f.get('to') || '').trim(), mode: f.get('mode'), ok: Object.fromEntries(people().map(p => [p.id, f.getAll('ok').includes(p.id) ? L.okRules(d.n, p, today()) : null])) } } }); leave(); },
  personSave(f, d) {
    readRules(); const rules = ui.rules.filter(r => r.id !== 'wort' || r.word?.trim()), o = { ...(f.has('name') ? { name: f.get('name').trim(), color: f.get('color') } : {}), ok: f.get('ok').trim(), rules };
    if (rules.some(r => r.from && r.to && r.to < r.from)) return toast('Das Ende liegt vor dem Anfang. Bitte den Zeitraum prüfen.');
    if (d.id) store.merge('people', d.id, o); else store.set('people', newId(), { ...o, prefs: {}, order: Math.max(-1, ...people().map(p => p.order ?? 0)) + 1 });
    if (ui.back === 'family') A.family(); else close(); toast('Gespeichert.');
  },
  tasteAdd() { const n = L.baseName(tasteQ); if (!n) return; const k = L.keyOf(n); if (person(me()).prefs?.[k]?.v !== tasteMode) setTaste(k, n); tasteQ = ''; $('#tq').value = ''; render(); },
  shopAdd() { const i = $('#shopq'), v = i.value.trim(); if (!v) return; const x = L.parseLine(v), [m] = L.merge([x]); i.value = ''; addShop({ ...m, n: x.n }, 'hand'); i.focus(); },
  shopSave(f, d) { const x = L.parseLine(f.get('n')), [m] = L.merge([x]); store.merge('shopping', d.id, { n: x.n, q: m.q, u: m.u, note: f.get('note').trim(), dept: +f.get('dept') }); close(); },
  shopPlanSave(f) { const pick = f.getAll('i').map(i => ui.shopList[i]); pick.forEach(x => addShop(x, 'plan')); ui.shopSlots.forEach(id => store.merge('plan', id, { shopped: true })); close(); toast(`${pick.length} Zutaten auf der Einkaufsliste.`); },
  basicAdd() { const v = $('#bq').value.trim(); if (v) { store.set('basics', newId(), { name: v, have: true }); $('#bq').value = ''; } },
  wishAdd() { const v = $('#wishq').value.trim(); if (!v) return; $('#wishq').value = ''; store.set('wishes', newId(), { text: v, by: me(), at: Date.now() }); },
  fbAdd() { const v = $('#fbq').value.trim(); if (!v) return; store.set('feedback', newId(), { text: v, kind: $('[data-a=fbKind][aria-pressed=true]')?.dataset.v || '', page: ui.fbPage || '', by: me(), at: Date.now(), done: false }); ui.fbText = ''; toast('Danke, ist gespeichert.'); document.body.append(toastEl); fbSheet(); },
  slotText(f, d) { const v = $('#slott').value.trim(); if (!v) return; const old = D().plan[d.id]; store.set('plan', d.id, { ...keepCook(d.id), text: v }); changed(old); A.day({ d: d.id.slice(0, 10) }); },
  setup1(f, d, el) {
    const l = [...el.querySelectorAll('.setup')].map(r => ({ n: r.querySelector('input').value.trim(), cook: r.querySelector('button').getAttribute('aria-pressed') === 'true' })).filter(x => x.n);
    if (!l.length) return toast('Trag mindestens einen Namen ein.'); if (!l.some(x => x.cook)) return toast('Tippe noch an, wer meistens kocht.'); ui.names = l; render(); $('#main').scrollTop = 0;
  },
  setup2(f, d, el) {
    const l = ui.names; ui.names = null; let c;
    l.forEach((x, i) => { const id = newId(); if (!i) ls.set('ich', id); if (x.cook) c = id; store.set('people', id, { name: x.n, order: i, prefs: {}, ok: '', rules: [...el.querySelectorAll(`[data-p="${i}"][aria-pressed=true]`)].map(b => ({ id: b.dataset.v, from: '', to: '' })) }); });
    store.merge('settings', 'haushalt', { cook: c, admin: me(), adminUid: user?.uid || null }); tab = home(); location.hash = tab; render();
  },
};
const C = {
  swapOk: () => { const all = [...document.querySelectorAll('[data-c=swapOk]')].every(x => x.checked), f = $('#swaprest'); f.hidden = f.disabled = all; },
  maxm: el => store.merge('settings', 'haushalt', { maxMinutes: +el.value }), pm: () => store.merge('settings', 'haushalt', { meals: [...document.querySelectorAll('[data-c=pm]:checked')].map(x => x.value) }),
  cookon: el => { const d = el.dataset.id.split('_')[0]; if (!el.value || el.value <= d) store.merge('plan', el.dataset.id, { cookOn: el.value && el.value < d ? el.value : null }); else toast('Vorkochen geht nur vor dem Essen.'); },
  lock: el => store.merge('plan', el.dataset.id, { locked: el.checked }), maincook: el => store.merge('settings', 'haushalt', { cook: el.value }), whocooks: el => store.merge('plan', el.dataset.id, { cook: el.value || null }),
  shop: el => { const id = el.dataset.id, x = D().shopping[id], done = el.checked ? Date.now() : 0; store.merge('shopping', id, { done }); if (!done) return; const b = rows('basics').find(b => L.keyOf(b.name) === L.keyOf(x.n) && !b.have); if (b) store.merge('basics', b.id, { have: true }); toast(`${x.n} ist im Wagen.`, 'Rückgängig', () => { store.merge('shopping', id, { done: 0 }); if (b) store.merge('basics', b.id, { have: false }); }); },
  impc: el => { // Mehrere Seiten: alle Fotos gemeinsam neu lesen. Was von Hand geändert wurde, bleibt.
    const f = el.files[0]; el.value = ''; if (!f) return;
    if (ui.shots.length) for (const [i, v] of Object.entries(ui.auto)) if ($(i)?.value === v) $(i).value = '';
    ui.auto = {}; ui.shots = [...ui.shots, f].slice(-4); importText($('#imp').value, ui.shots, true);
  },
  impf: el => { const f = [...el.files]; el.value = ''; if (f.length) importText($('#imp').value, f); },
  basic: el => { if (setBasic(el.dataset.id, el.checked)) toast(`${D().basics[el.dataset.id].name} steht auf der Einkaufsliste.`); },
  photo: async el => { const f = el.files[0]; if (!f) return; try { const p = { full: await shrink(f, 1200, 700000), thumb: await shrink(f, 280, 30000) }; if (!sheet.open) return; ui.newPhoto = p; $('#prev').innerHTML = plate(p, 90); } catch { toast('Dieses Bild lässt sich nicht öffnen. Versuch ein JPG oder einen Screenshot.'); } },
};
const IN = {
  recq: el => { recQ = el.value; render(); },
  filter: () => swapFilter(), tq: el => { tasteQ = el.value; render(); },
};
document.addEventListener('click', e => { const el = e.target.closest('[data-a]'); if (el && !el.disabled) A[el.dataset.a]?.(el.dataset, el); });
document.addEventListener('change', e => C[e.target.dataset?.c]?.(e.target));
document.addEventListener('input', e => {
  IN[e.target.dataset?.i]?.(e.target);
  if (ui.form === 'recneu') { const f = new FormData($('#recform')); ls.set('entwurf', JSON.stringify({ ...Object.fromEntries(['title', 'minutes', 'servings', 'cat', 'ingredients', 'steps', 'link'].map(k => [k, f.get(k)])), meals: f.getAll('meals') })); }
});
document.addEventListener('submit', e => { e.preventDefault(); const el = e.target; S[el.dataset.s]?.(new FormData(el), el.dataset, el); });

// ---------- Rahmen ----------
const TABS = { esser: [['woche', 'Woche'], ['lust', 'Lust auf'], ['rezepte', 'Rezepte']], koch: [['plan', 'Plan'], ['einkauf', 'Einkauf'], ['rezepte', 'Rezepte']] };
const TITLE = { woche: 'Heute', lust: 'Lust auf …', plan: 'Kochplan', einkauf: 'Einkauf', rezepte: 'Rezepte', einstellungen: 'Einstellungen', geschmack: 'Mein Geschmack', lieblinge: 'Lieblingsrezepte', admin: 'Admin', rueckmeldungen: 'Feedback' };
const SUB = { einstellungen: '', geschmack: 'einstellungen', lieblinge: 'einstellungen', admin: 'einstellungen', rueckmeldungen: 'admin' }; // Unterseite und wohin „Zurück“ führt
let lastTab, lastHtml = '', shell = '';
function paint(html, key = tab) {
  const m = $('#main'); if (html === lastHtml && lastTab === key) return;
  // Eingaben überstehen das Neuzeichnen, auch wenn gerade jemand anderes etwas ändert.
  const same = lastTab === key, y = m.scrollTop, a = document.activeElement, keep = {}, bars = [...m.querySelectorAll('.cats,.weeks')].map(b => b.scrollLeft);
  if (same) m.querySelectorAll('input:not([type=checkbox]),textarea').forEach(x => { if (x.id) keep[x.id] = x.value; });
  const f = m.contains(a) && a.id ? [a.id, a.selectionStart, a.selectionEnd] : null;
  m.innerHTML = html; lastHtml = html; lastTab = key;
  for (const [id, v] of Object.entries(keep)) { const x = document.getElementById(id); if (x && x.type !== 'date') x.value = v; }
  if (f && same) { const x = document.getElementById(f[0]); x?.focus({ preventScroll: true }); try { x?.setSelectionRange(f[1], f[2]); } catch { /* Feld ohne Cursor */ } }
  m.scrollTop = same ? y : 0;
  // Leisten bleiben, wo sie waren. Die Auswahl ist immer zu sehen.
  m.querySelectorAll('.cats,.weeks').forEach((b, i) => {
    if (same) b.scrollLeft = bars[i] || 0;
    const s = b.querySelector('[aria-pressed=true]')?.getBoundingClientRect(), r = b.getBoundingClientRect(); if (!s) return;
    if (s.right > r.right - 20) b.scrollLeft += s.right - r.right + 20; else if (s.left < r.left + 20) b.scrollLeft += s.left - r.left - 20;
  });
}
function frame(title, sub = '', mode = '') {
  const p = mode && person(me()), fb = p && (!testphase || mode === 'gate' || mode === 'check') ? `<button type="button" class="fbb" data-a="feedback">${svg('fb')}<span>Feedback</span></button>` : '';
  const h = `${mode === 'check' || mode === 'sub' ? `<button type="button" class="x" data-a="tab" data-v="${mode === 'sub' ? SUB[tab] || home() : tab}" aria-label="Zurück">${svg('back')}</button>` : ''}<div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${fb}${p && mode !== 'check' && mode !== 'sub' ? `<button type="button" class="av" style="--c:${color(p)}" data-a="${mode === 'gate' ? 'who' : 'menu'}" aria-label="${esc(p.name)}, Menü">${esc(p.name[0].toUpperCase())}</button>` : ''}`;
  const n = mode === 'app' || mode === 'sub' ? TABS[isCook() ? 'koch' : 'esser'].map(([k, t]) => `<button type="button" data-a="tab" data-v="${k}" ${k === tab ? 'aria-current="page"' : ''}><span>${svg(k)}</span>${t}</button>`).join('') : '';
  if (shell === h + n) return; shell = h + n; $('#top').innerHTML = h; $('#nav').innerHTML = n; $('#nav').style.display = n ? '' : 'none';
}
function setup() {
  if (!ui.names) { frame('Wer isst bei euch?', 'Und wer kocht meistens?'); return paint(`<form data-s="setup1">${[0, 1, 2, 3, 4].map(i => `<div class="setup add" style="margin-bottom:10px"><input id="su${i}" placeholder="${i ? 'Person ' + (i + 1) : 'Dein Name'}" aria-label="${i ? 'Person ' + (i + 1) : 'Dein Name'}"><button type="button" class="opt" style="width:auto;min-height:50px;margin:0;border-radius:14px" data-a="setupCook" aria-pressed="false">kocht</button></div>`).join('')}<button class="btn wide" style="margin-top:10px">Weiter</button></form>`, 'setup1'); }
  frame('Was geht nicht?', 'Später jederzeit änderbar'); paint(`<form data-s="setup2">${ui.names.map((x, i) => `<section class="card"><h2>${esc(x.n)}</h2><div class="tri" style="margin-top:10px">${['vegan', 'vegetarisch', 'fructose', 'zwiebel', 'knoblauch', 'laktose', 'gluten', 'nuesse'].map(k => `<button type="button" data-a="chip" data-p="${i}" data-v="${k}" aria-pressed="false">${L.RULES[k].label}</button>`).join('')}</div></section>`).join('')}<div class="row"><button class="btn grow">Los geht’s</button>${btn('setupBack', 'Zurück', 'alt')}</div></form>`, 'setup2');
}
function paintTheme() { // Farbwelt für alle, hell oder dunkel nur für dieses Gerät
  const f = D().settings.haushalt?.farbe || (store.ready === false ? ls.get('farbe') : '') || 'ton', h = ls.get('hell') || '', e = document.documentElement.dataset; if (e.farbe === f && (e.theme || '') === h) return;
  ls.set('farbe', f); e.farbe = f; if (h) e.theme = h; else delete e.theme;
  const c = getComputedStyle(document.body).backgroundColor; document.querySelectorAll('meta[name=theme-color]').forEach(m => m.content = c);
}
function render() {
  if (!store || drag) return;
  paintTheme(); queueMicrotask(placeBubble);
  if (store.kind === 'cloud' && !store.ready) { frame('Küchenhelfer'); return paint(`<p class="wait">${slow ? 'Keine Verbindung. Sobald Netz da ist, geht es weiter.' : 'Eure Daten werden geladen …'}</p>`, 'wait'); }
  if (!people().length) return setup();
  if (!me()) { frame('Küchenhelfer'); paint('', 'who'); if (!sheet.open) whoAmI(); return; }
  const g = L.gateWeek(new Date(), me(), D().checks); // Erst eintragen, dann geht die App auf
  if (g) { checkWeek = null; frame('Wann isst du mit?', `Woche ${weekName(g)}`, 'gate'); return paint(checkView(g, true), 'gate' + g); }
  if (checkWeek) { frame('Meine Häkchen', `Woche ${weekName(checkWeek)}`, 'check'); return paint(checkView(checkWeek), 'check' + checkWeek); }
  if ((tab === 'admin' || tab === 'rueckmeldungen') && !isAdmin()) tab = 'einstellungen';
  if (isAdmin() && store.kind === 'cloud' && !settings().adminUid && user) store.merge('settings', 'haushalt', { adminUid: user.uid });
  if (!(tab in SUB) && !TABS[isCook() ? 'koch' : 'esser'].some(([k]) => k === tab)) tab = home();
  frame(TITLE[tab], tab === 'woche' ? `${dayName(today())}, ${fmt(today())}` : tab === 'plan' ? weekName(planWeek ??= L.weekday(today()) >= 4 ? nextWeek() : thisWeek()) : '', tab in SUB ? 'sub' : 'app'); paint(views[tab]()); setTimeout(takeShare);
}
// Ohne Netz bleibt alles benutzbar, Firebase reicht Änderungen nach. Schwacher Empfang zählt erst nach ein paar Sekunden.
let off = false, offT = 0;
function checkNet() {
  const gone = store?.kind === 'cloud' && store.ready && (!navigator.onLine || !store.online);
  const set = v => { clearTimeout(offT); offT = 0; if (off !== v) { off = v; $('#netz').textContent = v ? 'Offline. Änderungen werden später abgeglichen.' : ''; } };
  if (!gone) set(false); else if (!navigator.onLine) set(true); else if (!off && !offT) offT = setTimeout(() => set(true), 8000);
}
for (const t of ['online', 'offline']) addEventListener(t, checkNet);
let queued;
const onChange = () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; checkNet(); render(); refresh(); }); };
function route() { const h = location.hash.slice(1); if (TITLE[h]) { tab = h; checkWeek = null; const o = isCook() ? 'esser' : 'koch'; if (!(h in SUB) && store && people().length && me() && !TABS[isCook() ? 'koch' : 'esser'].some(([k]) => k === h)) ls.set('ansicht', o); } $('#toast').className = ''; render(); }
addEventListener('hashchange', route);
// „Zurück“ am Handy schließt die Häkchen und führt dorthin, wo man herkam.
addEventListener('popstate', () => {
  if (!checkWeek || history.state?.check) return;
  if (unsaved()) { history.pushState({ check: 1 }, ''); return sure(() => { draft = null; history.back(); }); }
  checkWeek = null; draft = null; render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); navigator.serviceWorker?.getRegistration?.().then(r => r?.update()).catch(() => {}); } });

const Q = new URLSearchParams(location.search);
async function shared() { // „Teilen“ aus Instagram, Pinterest, Galerie oder dem Browser. sw.js legt den Inhalt ab.
  const all = ['titel', 'text', 'link'].map(k => Q.get(k) || '').filter(Boolean);
  if (all.length) ls.set('geteilt', all.join('\n'));
  if (Q.get('geteilt')) { const r = await (await caches.open('geteilt')).match('text'); ls.set('geteilt', (await r?.text()) || ' '); }
  if (all.length || Q.get('geteilt')) history.replaceState(null, '', location.pathname + location.hash);
  render();
}
// Geteiltes wartet, bis die App freigeschaltet ist.
async function takeShare() {
  const t = ls.get('geteilt'); if (!t || sheet.open) return; ls.set('geteilt', null); ls.set('entwurf', null);
  const files = []; try { const c = await caches.open('geteilt'); for (const k of await c.keys()) { if (k.url.includes('bild')) files.push(await (await c.match(k)).blob()); await c.delete(k); } } catch { /* nichts abgelegt */ }
  recForm(); $('#imp').value = t.trim(); if (files.length && !canRead()) return toast('Screenshots kann die App noch nicht lesen.'); importText(t.trim(), files);
}
function login(text = '') {
  frame('Küchenhelfer'); paint(`<div class="empty">${plate({ title: 'curry' })}<h2>Gemeinsam planen, einkaufen, kochen</h2><p>${text || 'Melde dich mit deinem Google-Konto an, damit alle dieselben Listen sehen.'}</p>${btn('signIn', 'Mit Google anmelden')}</div>`, 'login' + text);
}
async function start() {
  if (Q.get('wie') === 'letzte') { quick = true; history.replaceState(null, '', location.pathname); }
  tab = TITLE[location.hash.slice(1)] ? location.hash.slice(1) : '';
  const test = ['localhost', '127.0.0.1'].includes(location.hostname) && Q.get('emulator');
  const config = test ? { projectId: 'demo-kueche', apiKey: 'x', authDomain: 'localhost' } : window.__demo ? null : firebaseConfig;
  if (!config) { store = localStore(onChange, toast); window.__demo?.(store, newId, ls, RECIPES, BASICS); render(); shared(); return; }
  const code = Q.get('einladung'); if (code && /^[a-z2-7]{20}$/.test(code)) { ls.set('einladung', code); history.replaceState(null, '', location.pathname); }
  backend = await cloud(config, test); if (test) window.__testSignIn = backend.testSignIn;
  backend.onUser(async u => {
    user = u; if (!u) return login();
    try {
      const invite = ls.get('einladung'); let hid = ls.get('haushalt');
      if (!hid) hid = await backend.household(u.uid);
      if (!hid && invite) { await backend.join(u.uid, invite); hid = invite; }
      if (!hid) { try { hid = await backend.create(u.uid); } catch (e) { if (e.code === 'permission-denied') return login('Für dieses Konto gibt es noch keinen Zugang. Öffne den Einladungslink, den du aus der Familie bekommen hast.'); throw e; } }
      ls.set('haushalt', hid); ls.set('einladung', null);
      store = backend.open(hid, onChange, toast); slow = false; setTimeout(() => { slow = true; if (store && !store.ready) render(); }, 10000); render();
      const w = setInterval(() => { if (store?.ready) { clearInterval(w); shared(); if (pushOn() && me()) pushSave().catch(() => {}); } }, 200);
    } catch (e) { login('Das hat nicht geklappt (' + esc(e.code || e.message) + '). Prüfe die Verbindung und versuch es noch einmal.'); }
  });
}
if ('serviceWorker' in navigator && !window.__demo && !Q.get('emulator')) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const tell = () => reg.waiting && navigator.serviceWorker.controller && toastUpdate();
    tell(); reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', tell));
  }).catch(() => {});
}
function toastUpdate() { toast('Es gibt eine neue Version.', 'Jetzt laden', A.reload, '1'); clearTimeout(toastT); }
start().catch(e => { $('#main').innerHTML = '<p class="wait">Die App konnte nicht starten. Lade die Seite neu.</p>'; console.error(e); });
