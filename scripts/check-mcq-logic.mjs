// Run: node scripts/check-mcq-logic.mjs  (no test framework needed)
import assert from 'node:assert/strict'
import { buildRound, pickDistractors, clashes, quizPool, languagePair, languageName, meaningOf } from '../src/utils/mcq.js'
import {
  answerPoints, comboMultiplier, levelInfo, levelStart, dayNumber, currentStreak, longestStreak, perfectRounds,
  earnedBadges, totalsOf, BADGES, mergeBadges, goalProgress, weekAnswers, strongCount
} from '../src/utils/game.js'
import { pointsOf, weekSummary } from '../src/utils/quizLog.js'
import { cycleTargets } from '../src/utils/mcq.js'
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


// ── Game layer ──────────────────────────────────────────────────────────────
// Times are built from local calendar fields, so the checks hold in any time zone (run with TZ=... too)
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const ans = (when, correct = true, extra = {}) => ({ word: 'a', correct, at: when, mode: 'mcq', ...extra })

ok('combo: x1 for the first 3 right in a row, x2 from the 4th, x3 from the 7th', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 9].map(comboMultiplier), [1, 1, 1, 2, 2, 3, 3])
  let run = 0, pts = 0, seq = []
  for (let i = 0; i < 10; i++) { const p = answerPoints(true, run); seq.push(p); pts += p; run++ }
  assert.deepEqual(seq, [10, 10, 10, 20, 20, 20, 30, 30, 30, 30])
  assert.equal(pts, 210)
})
ok('points: wrong answers earn 0 and reset the run', () => {
  assert.equal(answerPoints(false, 8), 0)
  assert.equal(answerPoints(true, 0), 10)
})
ok('log entries without pts are worth 10 when right (older entries, typing quiz)', () => {
  assert.equal(pointsOf({ correct: true }), 10); assert.equal(pointsOf({ correct: false }), 0)
  assert.equal(pointsOf({ correct: true, pts: 30 }), 30); assert.equal(pointsOf({ correct: true, pts: 9999 }), 30)
  assert.equal(pointsOf({ correct: true, pts: -5 }), 0)
})
ok('total points come from the log plus the archive of trimmed entries', () => {
  const log = [ans(at(2027, 1, 1), true, { pts: 20 }), ans(at(2027, 1, 1), false, { pts: 0 }), ans(at(2027, 1, 1), true)]
  assert.deepEqual(totalsOf(log), { points: 30, correct: 2 })
  assert.deepEqual(totalsOf(log, { points: 500, correct: 60 }), { points: 530, correct: 62 })
})
ok('levels: level n starts at 50*n*(n-1) points', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(levelStart), [0, 100, 300, 600, 1000, 1500])
  const at = (p) => levelInfo(p).level
  assert.deepEqual([0, 99, 100, 299, 300, 599, 600, 999, 1000, 1499, 1500].map(at), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6])
  const l = levelInfo(340)
  assert.deepEqual([l.level, l.into, l.need, l.left, l.percent], [3, 40, 300, 260, 13])
  assert.equal(levelInfo(-5).level, 1); assert.equal(levelInfo(NaN).level, 1)
  // each level needs 100 more points than the one before
  for (let n = 1; n < 20; n++) assert.equal((levelStart(n + 2) - levelStart(n + 1)) - (levelStart(n + 1) - levelStart(n)), 100)
})
ok('streak: consecutive local days, alive through today until the day ends', () => {
  const now = new Date(2027, 0, 10, 15, 0)
  const log = [at(2027, 1, 7), at(2027, 1, 8, 23, 59), at(2027, 1, 9, 0, 1)].map(t => ans(t))
  assert.deepEqual(currentStreak(log, now), { days: 3, practisedToday: false }) // today not yet answered
  assert.deepEqual(currentStreak([...log, ans(at(2027, 1, 10, 0, 0))], now), { days: 4, practisedToday: true })
  assert.deepEqual(currentStreak([], now), { days: 0, practisedToday: false })
})
ok('streak: a gap of one full day breaks it; several answers on a day count once', () => {
  const now = new Date(2027, 0, 10, 9, 0)
  const log = [at(2027, 1, 5), at(2027, 1, 6), at(2027, 1, 6, 20), at(2027, 1, 8), at(2027, 1, 9), at(2027, 1, 10)].map(t => ans(t))
  assert.equal(currentStreak(log, now).days, 3)
  assert.equal(longestStreak(log), 3)
  assert.equal(currentStreak([ans(at(2027, 1, 7))], now).days, 0) // last practised 3 days ago
  assert.equal(currentStreak([ans(at(2027, 1, 8))], now).days, 0) // 2 days ago: yesterday is a gap
  assert.equal(currentStreak([ans(at(2027, 1, 9))], now).days, 1) // yesterday only: still alive
})
ok('streak: midnight edges use local days, not UTC', () => {
  const now = new Date(2027, 0, 10, 0, 5)
  const log = [ans(at(2027, 1, 9, 23, 59)), ans(at(2027, 1, 10, 0, 1))]
  assert.equal(dayNumber(new Date(2027, 0, 10, 0, 0)) - dayNumber(new Date(2027, 0, 9, 23, 59)), 1)
  assert.deepEqual(currentStreak(log, now), { days: 2, practisedToday: true })
  assert.equal(longestStreak([ans(at(2027, 1, 9, 23, 59)), ans(at(2027, 1, 11, 0, 1))]), 1)
})
ok('streak: clock changes (23 and 25 hour days) do not break or double a streak', () => {
  for (const [y, m, d] of [[2027, 3, 13], [2027, 3, 27], [2027, 10, 30], [2027, 11, 6], [2027, 4, 3], [2027, 9, 25]]) {
    const log = [0, 1, 2, 3].flatMap(i => [ans(at(y, m, d + i, 0, 30)), ans(at(y, m, d + i, 23, 30))])
    assert.equal(longestStreak(log), 4, `${y}-${m}-${d}`)
    assert.equal(currentStreak(log, new Date(y, m - 1, d + 3, 23, 59)).days, 4)
    assert.equal(currentStreak(log, new Date(y, m - 1, d + 4, 0, 1)).days, 4) // next morning: still alive
    assert.equal(currentStreak(log, new Date(y, m - 1, d + 5, 0, 1)).days, 0)
  }
})
ok('streak: bad dates in the log are ignored', () => {
  assert.equal(currentStreak([{ word: 'a', correct: true, at: 'nope' }], new Date()).days, 0)
})
ok('perfect round: 10 of 10 right in one round; near misses and short rounds do not count', () => {
  const round = (id, n, wrongAt = -1, mode = 'mcq') => Array.from({ length: n }, (_, i) => ans(at(2027, 1, 1), i !== wrongAt, { round: id, mode }))
  assert.equal(perfectRounds(round('a', 10)), 1)
  assert.equal(perfectRounds(round('a', 10, 3)), 0)
  assert.equal(perfectRounds(round('a', 9)), 0)
  assert.equal(perfectRounds([...round('a', 10), ...round('b', 10), ...round('c', 6)]), 2)
  assert.equal(perfectRounds(round('a', 12, -1, 'challenge')), 0) // a challenge needs all 20
  assert.equal(perfectRounds(round('a', 20, -1, 'challenge')), 1)
  assert.equal(perfectRounds([ans(at(2027, 1, 1))]), 0) // no round id: not a round
})
ok('badges: first quiz, perfect, 5 and 7 day streak, 25 strong words, 100 correct', () => {
  assert.deepEqual(BADGES.map(b => b.id), ['first', 'perfect', 'streak5', 'streak7', 'strong25', 'correct100'])
  assert.deepEqual(earnedBadges([], {}), [])
  assert.deepEqual(earnedBadges([ans(at(2027, 1, 1))], {}), ['first'])
  const days = (n) => Array.from({ length: n }, (_, i) => ans(at(2027, 1, 1 + i)))
  assert.deepEqual(earnedBadges(days(4), {}), ['first'])
  assert.deepEqual(earnedBadges(days(5), {}), ['first', 'streak5'])
  assert.deepEqual(earnedBadges(days(7), {}), ['first', 'streak5', 'streak7'])
  assert.ok(!earnedBadges([ans(at(2027, 1, 1)), ans(at(2027, 1, 2)), ans(at(2027, 1, 4)), ans(at(2027, 1, 5)), ans(at(2027, 1, 6)), ans(at(2027, 1, 8)), ans(at(2027, 1, 9)), ans(at(2027, 1, 10))], {}).includes('streak5'))
  const many = Array.from({ length: 100 }, () => ans(at(2027, 1, 1)))
  assert.ok(earnedBadges(many, {}).includes('correct100'))
  assert.ok(!earnedBadges(many.slice(1), {}).includes('correct100'))
  assert.ok(earnedBadges(many.slice(60), {}, { archive: { points: 0, correct: 60 } }).includes('correct100')) // trimmed answers still count
  assert.ok(!earnedBadges([ans(at(2027, 1, 1), false)], {}).includes('correct100'))
  assert.ok(earnedBadges(round10(), {}).includes('perfect'))
  const boxes = {}; for (let i = 0; i < 25; i++) boxes['w' + i] = i % 2 ? 3 : 4
  assert.ok(earnedBadges([], boxes).includes('strong25'))
  boxes.w0 = 2
  assert.ok(!earnedBadges([], boxes).includes('strong25'))
  const saved = Array.from({ length: 25 }, (_, i) => w('w' + i, 'm' + i))
  const all4 = Object.fromEntries(saved.map(x => [x.word, 4]))
  assert.equal(strongCount(all4, saved), 25); assert.equal(strongCount(all4, saved.slice(1)), 24) // deleted words do not count
  function round10() { return Array.from({ length: 10 }, () => ans(at(2027, 1, 1), true, { round: 'r' })) }
})
ok('badges stay earned once earned (stored ids are merged)', () => {
  assert.deepEqual(mergeBadges(['first'], ['strong25', 'bogus']), ['first', 'strong25'])
})
ok('weekly goal counts real answers in the last 7 local days', () => {
  const now = new Date(2027, 0, 10, 12)
  const log = [ans(at(2027, 1, 3, 23, 59)), ans(at(2027, 1, 4, 0, 0)), ans(at(2027, 1, 10)), ans(at(2027, 1, 10), false)]
  assert.equal(weekAnswers(log, now), 3) // Jan 4 to Jan 10 is 7 days
  assert.equal(weekSummary(log, [], now).answered, 3)
  assert.deepEqual(goalProgress(3, 25), { answered: 3, goal: 25, percent: 12, done: false })
  assert.equal(goalProgress(60, 50).percent, 100); assert.ok(goalProgress(50, 50).done)
  assert.ok(!goalProgress(5, null).done)
})
ok('week points add up the stored points', () => {
  const now = new Date(2027, 0, 10, 12)
  assert.equal(weekSummary([ans(at(2027, 1, 10), true, { pts: 30 }), ans(at(2027, 1, 10)), ans(at(2027, 1, 10), false)], [], now).points, 40)
})
ok('challenge rounds cycle the words without asking the same word twice in a row', () => {
  const pool = ['a', 'b', 'c'].map(x => w(x, x + 'm'))
  for (let i = 0; i < 100; i++) {
    const t = cycleTargets(pool, 20)
    assert.equal(t.length, 20)
    for (let j = 1; j < t.length; j++) assert.notEqual(t[j], t[j - 1])
  }
  assert.equal(cycleTargets([w('a', 'b')], 3).length, 3)
  assert.equal(cycleTargets([], 5).length, 0)
})
console.log(`${n} checks passed`)
