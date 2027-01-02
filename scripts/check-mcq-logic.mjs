// Run: node scripts/check-mcq-logic.mjs  (no test framework needed)
import assert from 'node:assert/strict'
import { buildRound, pickDistractors, clashes, quizPool, languagePair, languageName, meaningOf } from '../src/utils/mcq.js'
import { applyAnswer, nextBox, isDue, pickSmart, strongSummary, dueCount, BOX_DAYS } from '../src/utils/wordBoxes.js'

const w = (word, translation, t = 'en') => ({ word, translation, sourceLang: 'de', targetLang: t })
const DAY = 86400000, now = Date.parse('2027-01-10T12:00:00Z')
let n = 0
const ok = (name, fn) => { fn(); n++; console.log('ok', name) }
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim()

const saved = [w('die Lampe', 'lamp'), w('das Fenster', 'window')]
const shared = [w('Tisch', 'table'), w('Stuhl', 'chair'), w('laufen', 'to run'), w('Lampe', 'lamp; light'), w('Fenster', 'Window '), w('Haus', 'house'), w('Buch', 'book')]

ok('2 saved words + shared rows give 4 distinct options, both kinds', () => {
  for (const direction of ['to-meaning', 'to-word', 'mixed']) {
    const { questions, short } = buildRound(quizPool(saved), quizPool(saved), { shared, direction })
    assert.equal(short, false)
    for (const q of questions) {
      assert.equal(q.options.length, 4)
      assert.equal(new Set(q.options.map(o => norm(o.text))).size, 4)
      assert.equal(q.options.filter(o => o.correct).length, 1)
      if (direction === 'to-meaning') assert.equal(q.kind, 'word-to-meaning')
      if (direction === 'to-word') assert.equal(q.kind, 'meaning-to-word')
    }
  }
})
ok('questions only ask saved words', () => {
  const { questions } = buildRound(saved, saved, { shared })
  for (const q of questions) assert.ok(saved.includes(q.target))
})
ok('distractors never repeat the answer or share its meaning (case, spaces, synonyms)', () => {
  for (let i = 0; i < 50; i++) {
    const d = pickDistractors(saved[0], 'word-to-meaning', [saved[1]], shared)
    for (const c of d) { assert.notEqual(norm(c.translation), 'lamp'); assert.ok(!clashes(saved[0], c)) }
    const d2 = pickDistractors(saved[1], 'meaning-to-word', [saved[0]], shared)
    assert.ok(!d2.some(c => /fenster/i.test(c.word)))
  }
})
ok('saved words are used before shared rows', () => {
  const pool = [w('der Tisch', 'table'), w('der Stuhl', 'chair'), w('das Haus', 'house'), w('die Tür', 'door')]
  const d = pickDistractors(pool[0], 'meaning-to-word', pool.slice(1), [w('Buch', 'book')])
  assert.deepEqual(d.map(x => x.word).sort(), ['der Stuhl', 'die Tür', 'das Haus'].sort())
})
ok('German nouns prefer capitalised distractors', () => {
  const d = pickDistractors(w('die Lampe', 'lamp'), 'meaning-to-word', [], [w('laufen', 'to run'), w('schnell', 'fast'), w('Tisch', 'table'), w('Stuhl', 'chair'), w('Haus', 'house')], 3, () => 0)
  assert.ok(d.every(x => /^[A-Z]/.test(x.word)), d.map(x => x.word).join())
})
ok('other language pairs are not mixed in', () => {
  const d = pickDistractors(saved[0], 'word-to-meaning', [], [w('Tisch', 'میز', 'ur'), w('Stuhl', 'chair'), w('Haus', 'house'), w('Buch', 'book')])
  assert.ok(d.every(x => x.targetLang === 'en'))
})
ok('backend offline with 2 words: short = true', () => {
  assert.equal(buildRound(saved, saved, { shared: [] }).short, true)
})
ok('4 saved words work without the backend', () => {
  const four = [...saved, w('der Tisch', 'table'), w('das Buch', 'book')]
  assert.equal(buildRound(four, four, { shared: [] }).short, false)
})
ok('language pair and names', () => {
  assert.deepEqual(languagePair([w('a', 'b', 'ur'), w('c', 'd', 'ur'), w('e', 'f')]), { source: 'de', target: 'ur' })
  assert.equal(languageName('ur'), 'Urdu')
})
ok('Leitner: up one box per right answer, capped at 4, wrong goes to 1', () => {
  assert.equal(nextBox(1, true), 2); assert.equal(nextBox(3, true), 4); assert.equal(nextBox(4, true), 4); assert.equal(nextBox(4, false), 1)
  let r = applyAnswer({}, 'Lampe', true); assert.deepEqual([r.from, r.to], [1, 2])
  r = applyAnswer(r.boxes, 'lampe', true); assert.deepEqual([r.from, r.to], [2, 3])
  r = applyAnswer(r.boxes, 'LAMPE', false); assert.deepEqual([r.from, r.to], [3, 1])
})
ok('Leitner due times: box1 now, box2 1 day, box3 3 days, box4 7 days', () => {
  assert.deepEqual(BOX_DAYS, { 1: 0, 2: 1, 3: 3, 4: 7 })
  assert.ok(isDue(1, now))
  assert.ok(!isDue(2, now - DAY + 1000, now)); assert.ok(isDue(2, now - DAY, now))
  assert.ok(!isDue(3, now - 2 * DAY, now)); assert.ok(isDue(3, now - 3 * DAY, now))
  assert.ok(!isDue(4, now - 6 * DAY, now)); assert.ok(isDue(4, now - 7 * DAY, now))
})
ok('Smart practice: wrong first (newest first), then never quizzed, then due, then longest unseen', () => {
  const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(x => w(x, x + 'm'))
  const log = [
    { word: 'a', correct: true, at: new Date(now - 10 * DAY).toISOString() },   // box 2, old -> due, oldest
    { word: 'b', correct: false, at: new Date(now - 3 * DAY).toISOString() },  // wrong, older
    { word: 'c', correct: false, at: new Date(now - 1 * DAY).toISOString() },  // wrong, newest
    { word: 'd', correct: true, at: new Date(now - 2 * DAY).toISOString() },   // box 4 not due
    { word: 'e', correct: true, at: new Date(now - 5 * DAY).toISOString() },   // box 2 due
    { word: 'b', correct: false, at: new Date(now - 3 * DAY).toISOString() },
  ]
  const boxes = { a: 2, b: 1, c: 1, d: 4, e: 2 }
  const order = pickSmart(pool, log, boxes, now, 10, () => 0.5).map(x => x.word)
  assert.deepEqual(order.slice(0, 2), ['c', 'b'])
  assert.deepEqual(order.slice(2, 4).sort(), ['f', 'g'])
  assert.deepEqual(order.slice(4), ['a', 'e', 'd'])
  assert.equal(pickSmart(pool, log, boxes, now, 3).length, 3)
  assert.equal(dueCount(pool, log, boxes, now), 6)
})
ok('Smart practice: a word answered wrong and later right is not "wrong"', () => {
  const pool = [w('a', 'x'), w('b', 'y')]
  const log = [{ word: 'a', correct: false, at: new Date(now - 2 * DAY).toISOString() }, { word: 'a', correct: true, at: new Date(now - DAY).toISOString() }]
  const order = pickSmart(pool, log, { a: 2 }, now).map(x => x.word)
  assert.equal(order[0], 'b')
})
ok('strong count uses only saved words', () => {
  assert.deepEqual(strongSummary({ a: 3, b: 4, c: 2, gone: 4 }, [w('a', 'x'), w('B', 'y'), w('c', 'z'), w('d', 'q')]), { strong: 2, total: 4 })
})
console.log(`${n} checks passed`)
