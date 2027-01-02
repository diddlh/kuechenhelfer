import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
const V = { id: 'v', rules: [{ id: 'vegan' }] }, F = { id: 'f', rules: [{ id: 'fructose' }, { id: 'zwiebel' }, { id: 'knoblauch' }] }, N = { id: 'n', rules: [] }, O = { id: 'o', rules: [] };
const D = '2027-01-04', hit = (n, p) => L.analyze({ ingredients: n }, [p], D).conflicts.length > 0;

test('Zutaten lesen', () => {
  const t = (s, q, u, n) => assert.deepEqual(L.parseLine(s), { q, u, n });
  t('200g Mehl', 200, 'g', 'Mehl'); t('1 1/2 EL Öl', 1.5, 'EL', 'Öl'); t('½ Bund Petersilie', .5, 'Bund', 'Petersilie');
  t('0,5 l Milch', .5, 'l', 'Milch'); t('2-3 Karotten', 3, '', 'Karotten'); t('Salz', null, '', 'Salz');
  t('- 2 Zehen Knoblauch', 2, 'Zehe', 'Knoblauch'); t('1½ TL Salz', 1.5, 'TL', 'Salz'); t('3 Eier', 3, '', 'Eier'); t('1 Glas', 1, '', 'Glas');
});
test('gleiche Zutat erkennen', () => {
  for (const [a, b] of [['Zwiebeln, gewürfelt', 'Zwiebel'], ['Eier', 'Ei'], ['Tomaten', 'Tomate'], ['rote Zwiebel', 'Zwiebel'], ['Kartoffeln', 'Kartoffel']]) assert.equal(L.keyOf(a), L.keyOf(b));
});
test('vegan erkennt Tierisches, aber keine falschen Treffer', () => {
  for (const n of ['Butter', 'Milch', 'Eier', '2 Ei', 'Hähnchenbrust', 'Faschiertes', 'Honig', 'Schlagobers', 'Topfen', 'Feta', 'Lachs', 'Rindfleisch', 'Parmesan', 'Rinderbrühe']) assert.ok(hit(n, V), n);
  for (const n of ['Reis', 'Eisbergsalat', 'Kokosmilch', 'Hafermilch', 'Erdnussbutter', 'Butternusskürbis', 'Zimtrinde', 'Flammkuchenteig', 'Polenta', 'Fleischtomaten', 'veganes Hack', 'Ei-Ersatz', 'Haferobers']) assert.ok(!hit(n, V), n);
});
test('Fructose, Zwiebel, Knoblauch', () => {
  for (const n of ['1 Apfel', '2 Äpfel', 'Honig', 'Birne', 'Rosinen', 'Zwiebeln', 'Schalotte', 'Knoblauch', 'Lauch', 'Jungzwiebeln', 'Gemüsebrühe', 'Agavendicksaft', 'Tzatziki']) assert.ok(hit(n, F), n);
  for (const n of ['Erdäpfel', 'Schnittlauch', 'Kirschtomaten', 'Traubenzucker', 'Reissirup', 'Gemüsebrühe ohne Zwiebel', 'Zucchini', 'Apfelessig']) assert.ok(!hit(n, F), n);
});
test('Kein Ersatzvorschlag verletzt die eigene Regel', () => {
  for (const [id, R] of Object.entries(L.RULES)) for (const d of R.list) for (const t of d.to || []) assert.ok(!hit(t, { id: 'x', rules: [{ id }] }), `${id}: ${t}`);
});
test('Ersatz passt für alle Betroffenen gleichzeitig', () => {
  const c = L.analyze({ ingredients: '2 EL Honig' }, [V, F], D).conflicts[0];
  assert.ok(!hit(c.to, V) && !hit(c.to, F) && c.to);
});
test('Zeitraum und Ausnahmen', () => {
  const p = { id: 'x', rules: [{ id: 'vegan', from: '2027-01-01', to: '2027-01-31' }] };
  assert.equal(L.analyze({ ingredients: 'Butter' }, [p], '2027-01-31').conflicts.length, 1);
  assert.equal(L.analyze({ ingredients: 'Butter' }, [p], '2027-02-01').conflicts.length, 0);
  assert.ok(!hit('Ananas', { ...F, ok: 'Ananas, Kiwi' }));
});
test('Apfelrezept ist offen und wird nicht automatisch geplant', () => {
  const r = { id: 'r', meals: ['a'], ingredients: '3 Äpfel' };
  assert.equal(L.analyze(r, [F], D).status, 'offen');
  const go = people => L.fillPlan({ dates: [D], meals: ['a'], who: () => people, recipes: [r], plan: {}, ratings: {}, wishes: [], rnd: () => 0 });
  assert.equal(go([F]).entries.length, 0); assert.equal(go([F]).empty.length, 1); assert.equal(go([N]).entries[0].recipeId, 'r');
});
test('Mengen: nur die vegane Portion wird ersetzt, Zwiebel für alle', () => {
  const r = { servings: 4, ingredients: '800 g Hähnchen\n2 Zwiebeln\nSalz' };
  const m = L.merge(L.needs(r, [V, F, N, O], 0, D)), g = k => m.find(x => x.n.startsWith(k))?.q;
  assert.equal(g('Hähnchen'), 600); assert.equal(g('Tofu'), 200); assert.equal(g('Zwiebel'), undefined); assert.equal(g('Fenchel'), 1); assert.equal(g('Salz'), null);
  assert.equal(L.needs(r, [N], 1, D)[0].q, 400);
});
test('Zusammenzählen mit Einheiten', () => {
  const m = L.merge([{ q: 1, u: 'kg', n: 'Mehl' }, { q: 250, u: 'g', n: 'Mehl' }, { q: 2, u: 'EL', n: 'Mehl' }]);
  assert.equal(m.length, 2); assert.equal(L.fmtQty(m[0].q, m[0].u), '1,25 kg');
});
test('Planung: Abwechslung, Wunsch, Abwesenheit, Gesperrtes bleibt', () => {
  const recipes = 'abcdefgh'.split('').map(id => ({ id, meals: ['a'], ingredients: 'Reis', minutes: 20 })), dates = L.range(D, 7);
  const base = { dates, meals: ['a'], who: () => [N], recipes, plan: {}, ratings: {}, wishes: [] };
  const e = L.fillPlan(base).entries; assert.equal(new Set(e.map(x => x.recipeId)).size, 7);
  assert.equal(L.fillPlan({ ...base, wishes: ['h'] }).entries[0].recipeId, 'h');
  assert.equal(L.fillPlan({ ...base, who: d => d === D ? [] : [N] }).entries.length, 6);
  const k = L.fillPlan({ ...base, replace: true, plan: { [D + '_a']: { recipeId: 'c', locked: true } } }); assert.ok(!k.entries.some(x => x.id === D + '_a'));
});
test('Datum über Zeitumstellung und Jahreswechsel', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(L.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(L.daysBetween('2027-03-27', '2027-03-29'), 2); assert.equal(L.weekday('2027-01-04'), 0);
});
test('Einkauf: Stücke aufrunden, keine Zehen Schnittlauch', () => {
  const m = L.planNeeds({ slots: [{ id: D + '_a', recipeId: 'r' }], recipes: { r: { title: 'R', servings: 4, ingredients: '1 Kürbis\n2 Zehen Knoblauch\n100 g Reis' } }, who: () => [F, N, V] });
  assert.equal(m.find(x => x.n === 'Kürbis').q, 1); assert.equal(m.find(x => x.n === 'Reis').q, 75); assert.equal(m.find(x => x.n === 'Schnittlauch').q, null);
});
test('Nur wer tippt, ist dabei', () => {
  const c = { '2027-01-04_n': { on: { '0a': true, '1f': false } } };
  assert.deepEqual(L.eaters([N, V], '2027-01-04', 'a', c).map(p => p.id), ['n']);
  assert.equal(L.eaters([N], '2027-01-05', 'f', c).length, 0); assert.equal(L.eaters([N], '2027-01-11', 'a', c).length, 0);
});
test('Freischaltung: diese Woche, ab Mittwoch auch die nächste', () => {
  const at = (d, h = 12) => new Date(2027, 0, d, h), w1 = '2027-01-04_n', w2 = '2027-01-11_n', ok = { on: {} };
  assert.equal(L.gateWeek(at(4), 'n', {}), '2027-01-04'); assert.equal(L.gateWeek(at(5), 'n', { [w1]: ok }), null);
  assert.equal(L.gateWeek(at(6), 'n', { [w1]: ok }), '2027-01-11'); assert.equal(L.gateWeek(at(8), 'n', { [w1]: ok, [w2]: ok }), null);
  assert.equal(L.gateWeek(at(9), 'n', {}), '2027-01-11'); assert.equal(L.gateWeek(at(10), 'x', { [w2]: ok }), '2027-01-11');
  assert.equal(L.openWeeks(at(10)).length, 5); assert.equal(L.openWeeks(at(10))[4], '2027-02-01');
  const d = L.deadline('2027-01-11'); assert.equal(L.iso(d), '2027-01-08'); assert.equal(d.getHours(), 18);
});
test('Wie letzte Woche nimmt die letzte eigene Woche mit Häkchen', () => {
  const c = { '2026-12-21_n': { on: { '0a': true } }, '2026-12-28_n': { on: {} }, '2026-12-28_v': { on: { '1a': true } }, '2027-01-11_n': { on: { '2a': true } } };
  assert.deepEqual(L.lastCheck(c, 'n', '2027-01-04').on, { '0a': true }); assert.equal(L.lastCheck(c, 'f', '2027-01-04'), undefined);
});
test('Halbe erste Woche wird nicht als Vorlage genommen', () => {
  const c = { '2026-12-21_n': { on: { '0a': true } }, '2026-12-28_n': { on: { '5a': true }, part: true } };
  assert.deepEqual(L.lastCheck(c, 'n', '2027-01-04').on, { '0a': true }); delete c['2026-12-21_n'];
  assert.deepEqual(L.lastCheck(c, 'n', '2027-01-04').on, { '5a': true });
});
test('Wer kocht', () => {
  assert.equal(L.cookOf(undefined, 'f', [F, N]), 'f'); assert.equal(L.cookOf({}, 'f', [N]), null); assert.equal(L.cookOf({ cook: 'n' }, 'f', [N]), 'n');
  assert.equal(L.sharing([F, N], { cook: 'self' }).length, 0); assert.deepEqual(L.sharing([F, N], { self: { n: true } }).map(p => p.id), ['f']);
});
test('Kategorien', () => {
  const c = (title, ingredients = '', x = {}) => L.catOf({ title, ingredients, meals: ['a'], ...x });
  assert.equal(c('Linsenbolognese'), 'nudel'); assert.equal(c('Kokos-Curry mit Hähnchen'), 'reis'); assert.equal(c('Kürbissuppe', '3 Kartoffeln'), 'suppe'); assert.equal(c('Schokokuchen'), 'suess');
  assert.equal(c('Omas Liebling', '1 kg Erdäpfel'), 'kartoffel'); assert.equal(c('Ofengemüse mit Feta', '800 g Kartoffeln'), 'gemuese'); assert.equal(c('Porridge', '', { meals: ['f'] }), 'fruehstueck'); assert.equal(c('Linsenbolognese', '', { cat: 'suppe' }), 'suppe');
});
test('Feiertage in Österreich', () => {
  for (const [d, n] of [['2027-01-06', 'Dreikönig'], ['2027-03-28', 'Ostersonntag'], ['2027-03-29', 'Ostermontag'], ['2027-05-06', 'Himmelfahrt'], ['2027-05-17', 'Pfingstmontag'], ['2027-05-27', 'Fronleichnam'], ['2026-04-06', 'Ostermontag'], ['2027-10-26', 'Nationalfeiertag'], ['2027-01-07', '']]) assert.equal(L.holiday(d), n, d);
});
test('Rezept aus Instagram-Text', () => {
  const r = L.readRecipe('🍝 Cremige Zitronen-Pasta 🍋\nIn 20 Minuten fertig!\n\nZutaten für 2 Personen:\n▪️ 250 g Spaghetti\n▪️ 1 Zitrone\n• Salz\n\nZubereitung:\n1️⃣ Pasta kochen.\n2. Mit Zitrone mischen.\n\n#pasta #schnell\nhttps://www.instagram.com/p/abc/');
  assert.equal(r.title, 'Cremige Zitronen-Pasta'); assert.equal(r.ingredients, '250 g Spaghetti\n1 Zitrone\nSalz'); assert.equal(r.steps.split('\n').length, 2); assert.match(r.steps, /Mit Zitrone mischen/); assert.equal(r.minutes, 20); assert.equal(r.servings, 2); assert.equal(r.link, 'https://www.instagram.com/p/abc/');
  const q = L.readRecipe('Schnelle Suppe\n500 g Kürbis\n1 Dose Kokosmilch\nAlles würfeln, 20 Minuten kochen und danach fein pürieren.'); assert.equal(q.ingredients, '500 g Kürbis\n1 Dose Kokosmilch'); assert.match(q.steps, /pürieren/);
  assert.equal(L.readRecipe('https://pin.it/xyz').title, '');
});
test('Ist ok: gilt je Person und nur für die genannte Unverträglichkeit', () => {
  const r = { ingredients: '1 EL Honig\n200 g Apfel', servings: 2, meals: ['a'], swaps: { [L.keyOf('Honig')]: { ok: { f: L.okRules('Honig', F, D) } } } };
  assert.equal(L.okRules('Honig', F, D), 'fructose');
  let a = L.analyze(r, [F], D); assert.deepEqual(a.conflicts.map(c => c.ing.n), ['Apfel']); assert.equal(a.fine[0].who[0].id, 'f');
  a = L.analyze(r, [V, F], D); assert.deepEqual(a.conflicts.find(c => c.ing.n === 'Honig').who.map(p => p.id), ['v']);
  r.swaps[L.keyOf('Apfel')] = { mode: null, to: '', ok: { f: 'fructose' } };
  a = L.analyze(r, [F], D); assert.equal(a.status, 'ok'); assert.equal(L.needs(r, [F], 0, D).length, 2); assert.ok(L.needs(r, [F], 0, D).some(x => x.n === 'Apfel' && x.q === 100));
  const F2 = { ...F, rules: [...F.rules, { id: 'wort', word: 'Honig' }] };
  assert.equal(L.analyze(r, [F2], D).conflicts.length, 1);
});
test('Kochen: Zutaten zum Schritt', () => {
  const g = L.parseLines('500 g Kartoffeln\n6 Eier\n200 g Hüttenkäse\n1 rote Zwiebel, gewürfelt\n2 EL Olivenöl\n1 TL Paprikapulver\n1 Paprika\nSalz\n100 g Tomatenmark\n2 Tomaten');
  const n = (s, i = 0) => L.stepNeeds([].concat(s), i, g).map(k => L.baseName(g[k].n));
  assert.deepEqual(n('Kartoffeln schälen und in Öl anbraten.'), ['Kartoffeln', 'Olivenöl']);
  assert.deepEqual(n('Eier mit dem Käse verquirlen, salzen.'), ['Eier', 'Hüttenkäse', 'Salz']);
  assert.deepEqual(n('Paprika und Zwiebelwürfel dazugeben'), ['rote Zwiebel', 'Paprika']);
  assert.deepEqual(n('Tomatenmark einrühren'), ['Tomatenmark']);
  assert.deepEqual(n('Im Ofen 20 Minuten backen.'), []);
  assert.equal(n('Alle Zutaten zusammen mischen').length, 10);
  assert.ok(!n(['Kartoffeln kochen', 'Die restlichen Zutaten unterheben'], 1).includes('Kartoffeln'));
  assert.ok(n('Mit den Gewürzen abschmecken').includes('Paprikapulver'));
});
test('Wunsch gilt, bis das Gericht einmal da war', () => {
  const w = { recipeId: 'r', at: new Date('2027-01-04T10:00').getTime() }, o = (k, now) => L.openWish(w, { [k]: { recipeId: 'r' } }, now);
  assert.ok(o('2027-01-03_a', '2027-01-08')); assert.ok(o('2027-01-07_a', '2027-01-07')); assert.ok(!o('2027-01-07_a', '2027-01-08')); assert.ok(L.openWish({ text: 'Lasagne' }, {}, '2027-01-08'));
});
