// Reine Logik ohne Oberfläche: Zutaten, Unverträglichkeiten, Planung, Einkauf.
// Wird von tests/logic.test.mjs geprüft.

// ---------- Datum (immer lokal, nie UTC) ----------
const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const weekday = s => (toDate(s).getDay() + 6) % 7; // 0 = Montag
export const range = (start, n) => Array.from({ length: n }, (_, i) => addDays(start, i));

export const MEALS = [['f', 'Frühstück'], ['m', 'Mittag'], ['a', 'Abend']];
export const slotId = (date, meal) => `${date}_${meal}`;

// ---------- Zutaten lesen ----------
const UNITS = {
  kg: 'kg', kilo: 'kg', g: 'g', gramm: 'g', dag: 'dag', deka: 'dag', mg: 'mg', l: 'l', liter: 'l', ml: 'ml', cl: 'cl', dl: 'dl',
  el: 'EL', esslöffel: 'EL', tl: 'TL', teelöffel: 'TL', prise: 'Prise', prisen: 'Prise', msp: 'Msp.', messerspitze: 'Msp.',
  tasse: 'Tasse', tassen: 'Tasse', becher: 'Becher', dose: 'Dose', dosen: 'Dose', glas: 'Glas', gläser: 'Glas',
  packung: 'Pkg.', packungen: 'Pkg.', pkg: 'Pkg.', pck: 'Pkg.', päckchen: 'Pkg.', pack: 'Pkg.', bund: 'Bund', stück: 'Stk.', stk: 'Stk.', st: 'Stk.',
  scheibe: 'Scheibe', scheiben: 'Scheibe', zehe: 'Zehe', zehen: 'Zehe', handvoll: 'Handvoll', zweig: 'Zweig', zweige: 'Zweig',
  flasche: 'Flasche', flaschen: 'Flasche', würfel: 'Würfel', stange: 'Stange', stangen: 'Stange', blatt: 'Blatt', blätter: 'Blatt', schuss: 'Schuss',
};
const TO_BASE = { kg: ['g', 1000], dag: ['g', 10], l: ['ml', 1000], cl: ['ml', 10], dl: ['ml', 100] };
const FRAC = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };

const num = s => {
  s = s.trim().replace(',', '.');
  let sum = 0;
  for (const part of s.split(/\s+/)) {
    const m = part.match(/^(\d*\.?\d*)([½¼¾⅓⅔⅛])$/);
    if (m) sum += (m[1] ? +m[1] : 0) + FRAC[m[2]];
    else if (part.includes('/')) { const [a, b] = part.split('/'); sum += +b ? a / b : 0; }
    else sum += +part;
  }
  return sum;
};

export function parseLine(line) {
  let s = line.replace(/^[\s•\-–*·]+/, '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(ca\.?|etwa|circa)\s+/i, '');
  let q = null, u = '';
  const N = '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?\\s?[½¼¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔⅛])';
  const m = s.match(new RegExp(`^(${N})(?:\\s?(?:-|–|bis)\\s?(${N}))?\\s*(.*)$`, 'i'));
  if (m && m[3]) { q = num(m[2] || m[1]); s = m[3]; } // bei "2-3" die größere Menge einkaufen
  const w = s.match(/^([a-zäöüß]+)\.?(?=\s|$)\s*(.*)$/i);
  if (q !== null && w && UNITS[w[1].toLowerCase()] && w[2]) { u = UNITS[w[1].toLowerCase()]; s = w[2]; }
  return { q, u, n: s };
}
export const parseLines = text => String(text || '').split('\n').filter(l => l.trim()).map(parseLine);

// "Zwiebeln, gewürfelt" und "1 Zwiebel" sollen dieselbe Zutat sein.
export const baseName = n => n.replace(/\([^)]*\)/g, ' ').split(',')[0].replace(/\s+/g, ' ').trim();
export function keyOf(n) {
  let k = baseName(n).toLowerCase().replace(/^(frische[rsn]?|große[rsn]?|kleine[rsn]?|rote[rsn]?|gehackte[rsn]?|reife[rsn]?)\s+(?=\S)/, '');
  if (k === 'eier') return 'ei';
  return k.replace(/([el])n$/, '$1').replace(/[^a-z0-9äöüß ]/g, '').trim().replace(/ /g, '-') || 'x';
}

export function fmtQty(q, u) {
  if (q === null || q === undefined) return '';
  if (u === 'g' && q >= 1000) { q /= 1000; u = 'kg'; }
  if (u === 'ml' && q >= 1000) { q /= 1000; u = 'l'; }
  let r = q >= 100 ? Math.round(q / 5) * 5 : q >= 10 ? Math.round(q) : Math.round(q * 4) / 4;
  if (u === 'kg' || u === 'l') r = Math.round(q * 100) / 100;
  if (!r) r = .25;
  return `${String(r).replace('.', ',')}${u ? ' ' + u : ''}`;
}

// ---------- Unverträglichkeiten ----------
// rx trifft, not nimmt Ausnahmen aus. to = Ersatzvorschläge, mode: 'alle' = Topf für alle anpassen,
// 'getrennt' = nur die Portion der Person. Ohne to gibt es keinen sicheren Vorschlag.
const PLANT = /vegan|pflanz|soja|hafer|mandel|kokos|tofu/;
const MEAT = [
  { rx: /(hühner|rinder|rinds|fleisch|geflügel|kalbs)(brühe|suppe|fond|bouillon)/, to: ['Gemüsebrühe ohne Zwiebel'], mode: 'alle' },
  { rx: /hackfleisch|faschierte|gehacktes|\bhack\b/, not: PLANT, to: ['veganes Hack'], mode: 'getrennt' },
  { rx: /hähn|huhn|hühn|hendl|pute|truthahn|geflügel/, not: PLANT, to: ['Tofu'], mode: 'getrennt' },
  { rx: /speck|schinken|salami|prosciutto|chorizo|würstchen|würstel|wurst|leberkäs/, not: PLANT, to: ['Räuchertofu'], mode: 'getrennt' },
  { rx: /fleisch|\brind(er|s|\b)|schwein|\blamm|\bkalb|\bente|steak|schnitzel|gulasch|filet/, not: /vegan|pflanz|fleischtomat|soja|fisch|lachs/, to: ['Seitan'], mode: 'getrennt' },
  { rx: /fisch|lachs|forelle|kabeljau|sardelle|sardine|garnele|shrimp|scampi|muschel|tintenfisch/, not: PLANT, to: ['Räuchertofu'], mode: 'getrennt' },
  { rx: /gelatine/, to: ['Agar-Agar'], mode: 'alle' },
];
const MILK = [
  { rx: /butterschmalz|\bghee/, to: ['Rapsöl'], mode: 'alle' },
  { rx: /buttermilch/, to: ['Haferjoghurt'], mode: 'alle' },
  { rx: /butter/, not: /vegan|pflanz|erdnuss|mandel|nussbutter|kakao|butternu|butterbohn|butterschmalz|buttermilch/, to: ['vegane Margarine'], mode: 'alle' },
  { rx: /parmesan|grana|pecorino/, not: /vegan/, to: ['Hefeflocken'], mode: 'getrennt' },
  { rx: /käse|feta|mozzarella|gouda|emmentaler|ricotta|mascarpone|halloumi|cheddar/, not: /vegan|pflanz|leberkäs/, to: ['veganer Käse'], mode: 'getrennt' },
  { rx: /sahne|obers|rahm|crème|creme fra|schmand/, not: PLANT, to: ['Haferobers (Hafersahne)'], mode: 'alle' },
  { rx: /joghurt|topfen|quark|skyr/, not: PLANT, to: ['Sojajoghurt'], mode: 'getrennt' },
  { rx: /milch/, not: /vegan|pflanz|soja|hafer|mandel|kokos|reismilch|nussmilch|buttermilch/, to: ['Hafermilch'], mode: 'alle' },
];
const W = s => new RegExp(`(^|[^a-zäöüß])(${s})(?![a-zäöüß])`);
export const RULES = {
  vegan: { label: 'vegan', list: [...MEAT, ...MILK,
    { rx: W('ei|eier|eigelb|eiweiß|eiklar|eidotter|dotter|spiegelei|spiegeleier|rührei'), not: /ersatz|vegan/, to: ['Ei-Ersatz'], mode: 'getrennt' },
    { rx: /eiernudel|mayonnaise|\bmayo/, not: /vegan/, to: ['vegane Variante'], mode: 'getrennt' },
    { rx: /honig/, not: /honigmelone/, to: ['Ahornsirup', 'Reissirup'], mode: 'alle' },
    { rx: /pesto/, not: /vegan/, to: ['veganes Pesto ohne Knoblauch'], mode: 'getrennt' }] },
  vegetarisch: { label: 'vegetarisch', list: MEAT },
  fructose: { label: 'keine Fructose', list: [
    { rx: /honig|agaven|fructose|fruktose|fruchtzucker|dicksaft|isoglukose|maissirup/, not: /honigmelone/, to: ['Reissirup'], mode: 'alle' },
    { rx: /apfelmus|apfelsaft|apfelsine|(^|[^a-zäöüß])(apfel|äpfel)(?!essig)|birne|mango|kirsche|pflaume|zwetschke|zwetschge|traube|melone|rosine|dattel|feige|trockenobst|trockenfr|marille|aprikose|pfirsich|nektarine|granatapfel|ananas|fruchtsaft|orangensaft|multivitamin|marmelade|konfitüre|smoothie/, not: /erdapfel|erdäpfel|kirschtomat|traubenzucker|traubenkern|birnentomat|dattelt?omat|glühbirne/ },
    { rx: /artischocke|sorbit|xylit|topinambur/ }] },
  zwiebel: { label: 'kein Zwiebel', list: [
    { rx: /frühlingszwiebel|jungzwiebel|lauchzwiebel/, to: ['Schnittlauch'], mode: 'alle' },
    { rx: /zwiebel|schalotte/, not: /ohne zwiebel|frühlingszwiebel|jungzwiebel|lauchzwiebel/, to: ['Fenchel (fein gewürfelt)'], mode: 'alle', f: .5 },
    { rx: /lauch|porree/, not: /knoblauch|schnittlauch|bärlauch|lauchzwiebel/, to: ['Zucchini'], mode: 'alle' },
    { rx: /brühe|bouillon|suppenwürfel|suppenpulver|\bfond\b/, not: /ohne zwiebel/, to: ['Gemüsebrühe ohne Zwiebel'], mode: 'alle', hint: 'enthält fast immer Zwiebel' }] },
  knoblauch: { label: 'kein Knoblauch', list: [
    { rx: /knoblauch|knofel|aioli|tzatziki|zaziki/, not: /ohne knoblauch/, to: ['Schnittlauch'], mode: 'alle' },
    { rx: /pesto/, not: /ohne knoblauch/, to: ['veganes Pesto ohne Knoblauch'], mode: 'getrennt', hint: 'enthält meist Knoblauch' }] },
  laktose: { label: 'keine Laktose', list: MILK.map(r => ({ ...r, not: new RegExp((r.not ? r.not.source + '|' : '') + 'laktosefrei') })) },
  gluten: { label: 'kein Gluten', list: [
    { rx: /mehl/, not: /reismehl|maismehl|mandelmehl|glutenfrei|kichererbsenmehl|buchweizenmehl/, to: ['glutenfreies Mehl'], mode: 'alle' },
    { rx: /nudel|spaghetti|penne|pasta|lasagne|fusilli|makkaroni|tagliatelle/, not: /glutenfrei|reisnudel|glasnudel/, to: ['glutenfreie Nudeln'], mode: 'getrennt' },
    { rx: /brot|brösel|semmel|brötchen|toast|baguette|wrap/, not: /glutenfrei/, to: ['glutenfreies Brot'], mode: 'getrennt' },
    { rx: /haferflocken/, not: /glutenfrei/, to: ['glutenfreie Haferflocken'], mode: 'alle' },
    { rx: /couscous|bulgur|grieß|seitan|gerste|dinkel|weizen/, not: /glutenfrei|weizenstärke|buchweizen/, to: ['Hirse'], mode: 'alle' },
    { rx: /sojasauce|sojasoße/, not: /glutenfrei/, to: ['glutenfreie Sojasauce (Tamari)'], mode: 'alle' }] },
  nuesse: { label: 'keine Nüsse', list: [{ rx: /nüsse|nuss|mandel|cashew|pistazie|pekan/, not: /muskatnuss|butternuss|kokosnuss/, to: [], mode: 'alle' }] },
};
export const ruleLabel = r => r.id === 'wort' ? `kein(e) ${r.word}` : RULES[r.id]?.label || r.id;
export const ruleActive = (r, date) => (!r.from || date >= r.from) && (!r.to || date <= r.to);
const splitWords = s => String(s || '').toLowerCase().split(/[,;\n]/).map(x => x.trim()).filter(Boolean);

// Trifft eine Einschränkung der Person auf diese Zutat?
function hits(name, person, date) {
  const n = baseName(name).toLowerCase();
  if (splitWords(person.ok).some(w => n.includes(w))) return [];
  const out = [];
  for (const r of person.rules || []) {
    if (!ruleActive(r, date)) continue;
    if (r.id === 'wort') {
      const w = String(r.word || '').toLowerCase().trim();
      if (w && !n.includes('ohne ' + w) && (n.includes(w) || keyOf(n) === keyOf(w))) out.push({ rule: r, def: { to: [], mode: 'alle' } });
    } else {
      const def = RULES[r.id]?.list.find(d => d.rx.test(n) && !(d.not && d.not.test(n)));
      if (def) out.push({ rule: r, def });
    }
  }
  return out;
}

// Ergebnis je Zutat: wen betrifft es, womit ersetzen, für alle oder getrennt?
// status: ok | angepasst | offen (noch niemand hat entschieden) | nein
// swaps[Zutat].ok = { Person: 'fructose|…' }: diese Menge verträgt sie trotzdem. Gilt nur für die dabei genannten
// Unverträglichkeiten, damit eine später eingetragene Allergie nicht untergeht. Steht in fine, nicht in conflicts.
export const okKey = r => r.id === 'wort' ? 'wort:' + String(r.word || '').toLowerCase().trim() : r.id;
export function analyze(recipe, persons, date) {
  const conflicts = [], fine = [];
  parseLines(recipe.ingredients).forEach((ing, i) => {
    const who = [], defs = [], good = [], goodDefs = [], key = keyOf(ing.n), own = recipe.swaps?.[key];
    for (const p of persons) {
      const all = hits(ing.n, p, date), okay = String(own?.ok?.[p.id] || '').split('|'), h = all.filter(d => !okay.includes(okKey(d.rule)));
      if (all.length && !h.length) { good.push(p); goodDefs.push(...all); }
      if (h.length) { who.push(p); defs.push(...h); }
    }
    if (good.length) fine.push({ i, ing, key, who: good, labels: [...new Set(goodDefs.map(d => ruleLabel(d.rule)))] });
    if (!who.length) return;
    let swap;
    if (own?.mode) swap = { to: own.to || '', mode: own.mode, state: own.mode === 'nein' ? 'nein' : 'ok' };
    else {
      const to = defs.flatMap(d => d.def.to || []).find(t => who.every(p => !hits(t, p, date).length));
      swap = { to: to || '', f: defs.find(d => d.def.to?.includes(to))?.def.f || 1, mode: defs.some(d => d.def.mode !== 'getrennt') ? 'alle' : 'getrennt', state: to ? 'ok' : 'offen' };
      // Ersatz für alle darf niemand anderem am Tisch schaden
      if (to && swap.mode === 'alle' && persons.some(p => hits(to, p, date).length)) swap.mode = 'getrennt';
    }
    conflicts.push({ i, ing, key, who, labels: [...new Set(defs.map(d => ruleLabel(d.rule)))], hint: defs.find(d => d.def.hint)?.def.hint || '', ...swap });
  });
  const status = conflicts.some(c => c.state === 'nein') ? 'nein' : conflicts.some(c => c.state === 'offen') ? 'offen' : conflicts.length ? 'angepasst' : 'ok';
  return { status, conflicts, fine };
}
// Unverträglichkeiten, die eine Zutat bei einer Person trifft, als Text für swaps.ok
export const okRules = (name, person, date) => [...new Set(hits(name, person, date).map(d => okKey(d.rule)))].join('|');

// Zutaten für die Esser, mit eingerechnetem Ersatz.
export function needs(recipe, persons, guests, date) {
  const total = persons.length + (guests || 0), f = total / (recipe.servings || 4), out = [];
  const { conflicts } = analyze(recipe, persons, date);
  parseLines(recipe.ingredients).forEach((ing, i) => {
    const c = conflicts.find(x => x.i === i), add = (n, share) => share > 0 && out.push({ q: ing.q === null ? null : ing.q * f * share, u: ing.u, n });
    if (!c || c.mode === 'nein') return add(ing.n, 1);
    const part = c.mode === 'alle' ? 1 : c.who.length / total;
    add(ing.n, 1 - part);
    // "2 Zehen Knoblauch" ergibt keine "2 Zehen Schnittlauch": Menge dann offen lassen
    if (c.to && part > 0) { if (ing.u === 'Zehe') out.push({ q: null, u: '', n: c.to }); else add(c.to, part * (c.f || 1)); }
  });
  return out;
}

export function merge(list) {
  const m = new Map();
  for (const x of list) {
    let { q, u, n } = x;
    if (q !== null && TO_BASE[u]) { q *= TO_BASE[u][1]; u = TO_BASE[u][0]; }
    const key = keyOf(n), id = `${key}|${q === null ? '' : u}`, o = m.get(id);
    if (o) { if (q !== null) o.q += q; o.from = [...new Set([...o.from, ...(x.from || [])])]; }
    else m.set(id, { key, q, u: q === null ? '' : u, n: baseName(n), from: [...(x.from || [])] });
  }
  return [...m.values()];
}

// ---------- Häkchen: Nur wer tippt, ist dabei ----------
// Ein Eintrag je Person und Woche: checks["2027-01-04_<person>"] = { on: { "0f": true }, at, late }
export const AHEAD = 4;          // so viele Wochen im Voraus kann man eintragen
export const OPEN_DAY = 2;       // ab Mittwoch verlangt die App die nächste Woche
export const CLOSE_DAY = 4, CLOSE_HOUR = 18; // Schluss am Freitag um 18 Uhr, eingekauft wird Samstag
export const mondayOf = d => addDays(d, -weekday(d));
export const checkId = (monday, pid) => `${monday}_${pid}`;
export const isIn = (checks, pid, date, meal) => checks[checkId(mondayOf(date), pid)]?.on?.[weekday(date) + meal] === true;
export const eaters = (people, date, meal, checks) => people.filter(p => isIn(checks, p.id, date, meal));
export function deadline(monday) { const d = toDate(addDays(monday, CLOSE_DAY - 7)); d.setHours(CLOSE_HOUR); return d; }
// Welche Woche muss diese Person eintragen, bevor die App aufgeht? null = frei
export function gateWeek(now, pid, checks) {
  const t = iso(now), wd = weekday(t), cur = mondayOf(t), must = [];
  if (wd < 5) must.push(cur);
  if (wd >= OPEN_DAY) must.push(addDays(cur, 7));
  return must.find(w => !checks[checkId(w, pid)]) || null;
}
export const openWeeks = now => Array.from({ length: AHEAD + 1 }, (_, i) => addDays(mondayOf(iso(now)), i * 7));
// Zuletzt eingetragene Woche vor dieser, für "Wie letzte Woche"
// Eine erst mitten in der Woche begonnene Woche (part) zählt nur, wenn es keine volle gibt.
export function lastCheck(checks, pid, monday) {
  const k = Object.keys(checks).filter(k => k.endsWith('_' + pid) && k < monday && Object.values(checks[k].on || {}).some(Boolean)).sort();
  return checks[k.filter(x => !checks[x].part).at(-1) || k.at(-1)];
}

// Wer kocht? plan[slot].cook = Person | "self" (jeder für sich), plan[slot].self = { Person: true } (kocht nur für sich)
export function cookOf(entry, mainCook, inList) {
  if (entry?.cook === 'self') return 'self';
  if (entry?.cook) return entry.cook;
  return inList.some(p => p.id === mainCook) ? mainCook : null;
}
export const sharing = (list, entry) => entry?.cook === 'self' ? [] : list.filter(p => !entry?.self?.[p.id]);

// ---------- Planung ----------
export function score(recipe, ctx) {
  const { persons, date, meal, ratings, wishes, uses, maxMinutes } = ctx;
  if (!(recipe.meals || []).includes(meal)) return -Infinity;
  const a = analyze(recipe, persons, date);
  if (a.status === 'nein' || a.status === 'offen') return -Infinity;
  let s = 0;
  const r = persons.map(p => ratings[`${recipe.id}_${p.id}`]).filter(Boolean);
  s += r.length ? r.reduce((x, y) => x + y, 0) / r.length - 3 : .3;
  if (r.some(x => x === 1)) s -= 2;
  const keys = parseLines(recipe.ingredients).map(i => keyOf(i.n));
  for (const p of persons) for (const k of keys) { const v = p.prefs?.[k]?.v; if (v === -1) s -= 2.5; else if (v === 1) s += .4; else if (v === 0) s -= .4; }
  if (wishes.has(recipe.id)) s += 5;
  s -= a.conflicts.length * .3;
  const near = Math.min(...(uses[recipe.id] || []).map(d => Math.abs(daysBetween(d, date))), 99);
  const gap = meal === 'f' ? 3 : 14;
  if (near < gap) s -= (meal === 'f' ? 3 : 8) * (1 - near / gap);
  if (maxMinutes && weekday(date) < 5 && (recipe.minutes || 0) > maxMinutes) s -= 4;
  return s;
}

// Ein Wunsch gilt, bis das Gericht danach einmal auf dem Tisch war.
export const openWish = (w, plan, now) => !w.recipeId || !Object.entries(plan).some(([k, e]) => e.recipeId === w.recipeId && k.slice(0, 10) >= iso(new Date(w.at || 0)) && k.slice(0, 10) < now);
// Füllt leere Felder. Gibt neue Einträge zurück, verändert nichts.
export function fillPlan({ dates, meals, who, guests = () => 0, recipes, plan, ratings, wishes, maxMinutes, replace = false, rnd = Math.random }) {
  const uses = {}, out = [], empty = [], left = new Set(wishes), first = dates[0], last = dates.at(-1);
  const isOpen = (id, e) => !e || (!e.recipeId && !e.text) || (replace && !e.locked && !e.shopped && !e.text);
  for (const [id, e] of Object.entries(plan)) {
    const [d, m] = id.split('_');
    const redo = replace && d >= first && d <= last && meals.includes(m) && isOpen(id, e);
    if (e.recipeId && !redo) { (uses[e.recipeId] ||= []).push(d); if (d >= first) left.delete(e.recipeId); }
  }
  for (const date of dates) for (const meal of meals) {
    const id = slotId(date, meal);
    if (!isOpen(id, plan[id])) continue;
    const persons = who(date, meal);
    if (!persons.length && !guests(id)) { if (plan[id]?.recipeId) out.push({ id, recipeId: null }); continue; }
    let best = null, top = -Infinity;
    for (const r of recipes) {
      const s = score(r, { persons, date, meal, ratings, wishes: left, uses, maxMinutes }) + rnd() * .6;
      if (s > top) { top = s; best = r; }
    }
    if (!best) { empty.push(id); if (plan[id]?.recipeId) out.push({ id, recipeId: null }); continue; }
    (uses[best.id] ||= []).push(date); left.delete(best.id);
    out.push({ id, recipeId: best.id });
  }
  return { entries: out, empty };
}

// ---------- Einkauf ----------
export const DEPTS = ['Obst & Gemüse', 'Brot & Gebäck', 'Kühlregal', 'Fleisch & Fisch', 'Tiefkühl', 'Vorrat', 'Gewürze & Öle', 'Getränke', 'Haushalt', 'Sonstiges'];
const DEPT_RX = [
  [4, /tiefkühl|\btk\b|gefroren|eiscreme|speiseeis/],
  [6, /salz|pfeffer|paprikapulver|pulver|gewürz|curry|kreuzkümmel|kümmel|zimt|oregano|thymian getr|muskat|öl$|öl |essig|senf|ketchup|sojasauce|hefeflocken|vanille|brühe|suppenwürfel|kurkuma|chiliflocken/],
  [2, /milch(?!reis)|käse|joghurt|butter(?!nu|boh)|margarine|sahne|obers|rahm|topfen|quark|tofu|feta|mozzarella|parmesan|skyr|creme|crème|(^|\W)(ei|eier)($|\W)|hummus|seitan|veganes hack/],
  [3, /fleisch|hähn|huhn|hühn|pute|rind|schwein|speck|schinken|wurst|lachs|fisch|garnele|faschiert|hack/],
  [5, /dose|nudel|spaghetti|penne|pasta|reis|mehl|zucker|linse|kichererbs|bohne(?!n?kaffee)|haferflocken|passierte|tomatenmark|sirup|honig|müsli|couscous|bulgur|hirse|quinoa|kokosmilch|nüsse|nuss|mandel|samen|stärke|backpulver|germ|hefe|schokolade|kakao|ersatz|maroni|mais|erdnussbutter/],
  [1, /brot|semmel|brötchen|toast|wrap|baguette|tortilla/],
  [7, /wasser|saft|bier|wein|kaffee|\btee\b|cola|limo/],
  [8, /papier|spül|waschmittel|müll|folie|seife|shampoo|zahn|schwamm|reiniger|tabs|batterie|windel/],
  [0, /tomate|gurke|salat|kartoffel|erdäpfel|karotte|möhre|zucchini|paprika|brokkoli|blumenkohl|karfiol|spinat|apfel|banane|beere|zitrone|limette|orange|pilz|champignon|zwiebel|knoblauch|lauch|fenchel|sellerie|kürbis|petersilie|basilikum|koriander|dill|ingwer|avocado|kohl|kraut|radieschen|rucola|melanzani|aubergine|erbse|mango|birne|traube|kräuter|minze|kiwi|obst|gemüse/],
];
export const deptOf = n => { const s = n.toLowerCase(); return (DEPT_RX.find(([, rx]) => rx.test(s)) || [9])[0]; };

// ---------- Kochen: Welche Zutaten braucht dieser Schritt? ----------
const plain = s => s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
const stem = w => /^(eier|eiern|eigelb|eiweiss|eidotter)$/.test(w) ? 'ei' : w.length > 4 ? w.replace(/(en|er|n|e|s)$/, '') : w.replace(/^(...)e$/, '$1');
// Nur die Hauptwörter der Zutat zählen: "rote Zwiebeln, gewürfelt" → zwiebel
const nouns = n => { const w = baseName(n).split(/[^A-Za-zÄÖÜäöüß]+/).filter(x => x.length > 1), big = w.filter(x => /^[A-ZÄÖÜ]/.test(x)); return (big.length ? big : w).map(x => stem(plain(x))); };
function named(step, ings) {
  const out = new Set(), N = ings.map(x => nouns(x.n)), group = (rx, ok) => rx.test(step) && ings.forEach((x, i) => ok(x.n) && out.add(i));
  for (const w of plain(step).split(/[^a-z]+/).filter(x => x.length > 1)) {
    const s = stem(w), same = N.flatMap((n, i) => n.includes(s) ? [i] : []);
    // Zusammengesetztes nur, wenn nichts genau passt: Kartoffelwürfel → Kartoffeln, Öl → Olivenöl
    (same.length ? same : N.flatMap((n, i) => n.some(k => ((k.length > 3 || k === 'kas') && w.startsWith(k)) || ((w.length > 3 || s === 'ol') && k.endsWith(s))) ? [i] : [])).forEach(i => out.add(i));
  }
  group(/gewürz/i, n => deptOf(n) === 6 && !/öl|essig|brühe/i.test(n)); group(/gemüse(?!brühe)/i, n => deptOf(n) === 0); group(/kräuter/i, n => /petersilie|schnittlauch|basilikum|koriander|dill|minze|thymian|rosmarin|oregano|kräuter/i.test(n));
  return out;
}
export function stepNeeds(steps, i, ings) {
  const s = steps[i] || '', hit = named(s, ings), every = ings.map((_, k) => k);
  if (/(restlich|übrig)\w*\s+(\w+\s+)?zutaten/i.test(s)) { const used = new Set(steps.slice(0, i).flatMap(x => [...named(x, ings)])); every.forEach(k => used.has(k) || hit.add(k)); }
  else if (/\bzutaten\b|\balles\b/i.test(s)) return every;
  return every.filter(k => hit.has(k));
}

export function planNeeds({ slots, recipes, who, guests = () => 0 }) {
  const all = [];
  for (const { id, recipeId } of slots) {
    const r = recipes[recipeId]; if (!r) continue;
    const [date, meal] = id.split('_');
    for (const x of needs(r, who(date, meal), guests(id), date)) all.push({ ...x, from: [r.title] });
  }
  // Ganze Stücke aufrunden: 3,75 Kürbisse kann man nicht kaufen.
  return merge(all).map(x => x.q !== null && ['', 'Stk.', 'Dose', 'Pkg.', 'Glas', 'Bund', 'Becher', 'Flasche'].includes(x.u) ? { ...x, q: Math.ceil(x.q - .01) } : x);
}

// ---------- Kategorien ----------
export const CATS = [['nudel', 'Nudeln'], ['reis', 'Reis, Quinoa & Co'], ['kartoffel', 'Kartoffeln'], ['gemuese', 'Gemüse & Ofen'], ['suppe', 'Suppen & Eintöpfe'], ['salat', 'Salate'], ['brot', 'Pizza, Brot & Wraps'], ['fleisch', 'Fleisch & Fisch'], ['suess', 'Süßes'], ['fruehstueck', 'Frühstück']];
const RX = {
  suess: /kuchen|torte|muffin|keks|cookie|brownie|pudding|palatschinken|pfannkuchen|kaiserschmarrn|dessert|nachspeise|tiramisu|strudel|waffel|pancake|schoko|milchreis|grießbrei|knödel.*(marille|zwetschke)|(marille|zwetschke).*knödel|speiseeis|crumble/,
  suppe: /suppe|eintopf|gulasch|chili|\bdal\b|dhal/, salat: /salat/, brot: /pizza|fladen|wrap|burger|sandwich|toast|tortilla|taco|burrito|quiche|flammkuchen|brot|weckerl/,
  nudel: /nudel|pasta|spaghett|penne|lasagne|bolognese|tagliatelle|fusilli|makkaroni|farfalle|ravioli|spätzle|carbonara/, reis: /reis|risotto|quinoa|couscous|bulgur|hirse|polenta|curry|bowl|paella/,
  kartoffel: /kartoffel|erdäpfel|gnocchi|pommes|rösti|püree/, gemuese: /gemüse|gefüllt|auflauf|gratin|zucchini|melanzani|aubergine/, fleisch: /fleisch|hähn|huhn|hühn|pute|schnitzel|steak|rind|schwein|lachs|fisch|garnele|faschiert|hack/,
};
export function catOf(r) { // selbst gewählt, sonst am Namen und dann an den Zutaten erkannt
  if (CATS.some(c => c[0] === r.cat)) return r.cat;
  if (r.meals?.length === 1 && r.meals[0] === 'f') return 'fruehstueck';
  const t = (r.title || '').toLowerCase(), i = (r.ingredients || '').toLowerCase().replace(/kartoffelstärke|reissirup|reisessig|semmelbrösel/g, '');
  return Object.keys(RX).find(k => RX[k].test(t)) || ['nudel', 'reis', 'kartoffel', 'brot', 'fleisch'].find(k => RX[k].test(i)) || 'gemuese';
}

// ---------- Feiertage in Österreich ----------
function easter(y) { const a = y % 19, b = y / 100 | 0, c = y % 100, h = (19 * a + b - (b >> 2) - ((b - ((b + 8) / 25 | 0) + 1) / 3 | 0) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - c % 4) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, n = h + l - 7 * m + 114; return `${y}-${p2(n / 31 | 0)}-${p2(n % 31 + 1)}`; }
const FIX = { '01-01': 'Neujahr', '01-06': 'Dreikönig', '05-01': 'Staatsfeiertag', '08-15': 'Mariä Himmelf.', '10-26': 'Nationalfeiertag', '11-01': 'Allerheiligen', '12-08': 'Mariä Empfäng.', '12-25': 'Christtag', '12-26': 'Stefanitag' };
const MOV = { 0: 'Ostersonntag', 1: 'Ostermontag', 39: 'Himmelfahrt', 49: 'Pfingstsonntag', 50: 'Pfingstmontag', 60: 'Fronleichnam' };
export const holiday = d => FIX[d.slice(5)] || MOV[daysBetween(easter(+d.slice(0, 4)), d)] || '';

// ---------- Rezept aus kopiertem Text (Instagram, Pinterest, Webseite) ----------
const H_ING = /^(die )?(zutaten|ingredients|du brauchst|ihr braucht|was du brauchst|einkaufsliste)\b/i, H_STEP = /^(die )?(zubereitung|anleitung|so geht'?s|so gehts|so wird'?s|und so|schritte|instructions|method|directions|preparation|steps)\b/i;
const UNIT_RX = /^(\d|[½¼¾⅓⅔⅛]|etwas |eine? (prise|handvoll|dose|bund|zehe|stück)|salz\b|pfeffer\b)/i;
export function readRecipe(text) {
  const link = String(text || '').match(/https?:\/\/[^\s<>"]+/)?.[0]?.replace(/[).,]+$/, '') || '';
  const lines = String(text || '').replace(/https?:\/\/[^\s<>"]+/g, '').split(/\r?\n/).map(l => l.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\u20E3]/gu, '').replace(/^[\s•▪●◦‣✓✔*·>–—-]+/, '').replace(/\s+/g, ' ').trim()).filter(l => /[\p{L}\p{N}]/u.test(l));
  const all = lines.join('\n'), ing = [], step = [], intro = []; let mode = '';
  for (let l of lines) {
    const head = H_ING.test(l) ? 'i' : H_STEP.test(l) ? 's' : '';
    if (head) { mode = head; const rest = l.includes(':') ? l.slice(l.indexOf(':') + 1).trim() : ''; if (!rest) continue; if (head === 'i' && rest.includes(',')) { ing.push(...rest.split(/,\s+/)); continue; } l = rest; }
    const num = /^\d+\s?[.)]\s/.test(l), amount = !num && UNIT_RX.test(l) && l.length < 70 && !/^\d+\s?(min|std|stunden|portion|person)/i.test(l);
    if (mode === 's' || num) step.push(l.replace(/^(schritt )?\d+\s?[.):]\s*/i, '')); else if (mode === 'i') (l.endsWith(':') ? [] : l.length > 90 ? step : ing).push(l); else if (amount) ing.push(l); else (ing.length && l.length > 40 ? step : intro).push(l);
  }
  const min = all.match(/(\d{1,3})\s?(?:-\s?\d+\s?)?(?:min\b|minuten)/i), std = all.match(/(\d(?:[.,]\d)?)\s?(?:std\b|stunden?\b)/i), por = all.match(/(\d{1,2})\s?(?:portionen|personen)/i);
  const title = (intro[0] || '').replace(/^(rezept|recipe)( für| for)?:?\s*/i, '').split(/(?<=.{12})[.!|]\s/)[0].slice(0, 80).trim();
  return { link, title, ingredients: ing.join('\n'), steps: step.join('\n'), minutes: min ? +min[1] : std ? Math.round(+std[1].replace(',', '.') * 60) : null, servings: por ? +por[1] : null };
}

// Kurzer, gleichbleibender Name für ein Handy
export const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = (a * 33 ^ s.charCodeAt(i)) >>> 0; b = (b * 31 + s.charCodeAt(i)) >>> 0; } return a.toString(36) + b.toString(36); };
