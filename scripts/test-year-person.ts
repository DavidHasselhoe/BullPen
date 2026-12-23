/**
 * Checks the personal side of /2026: how visits are counted, who is which
 * type, and which slides a person gets (lib/year/year-person.ts).
 * Run: npm run test-year-story
 */
import assert from 'node:assert/strict';
import { countVisits, hasOwnPicture, obsession, personType, PICTURED, pictureFact, pictureKeys, slideOrder, type PersonFacts } from '../lib/year/year-person';

const at = (day: number, minute: number) => ({ ticker: 'mu', visited_at: new Date(Date.UTC(2026, 4, day, 12, minute)).toISOString() });

// 0, 5 and 9 minutes are one visit, 25 is a second. Rows arrive in any order.
assert.deepEqual(countVisits([at(1, 25), at(1, 0), at(1, 9), at(1, 5)]), [{ ticker: 'MU', visits: 2, days: 1, first: '2026-05-01' }]);
assert.equal(countVisits([at(3, 0), at(1, 0), at(2, 0)])[0].days, 3);
assert.deepEqual(countVisits([]), []);

const none: PersonFacts = { firstName: null, opened: [], openedCount: 0, bull: 0, lessons: 0, followed: 0, owned: 0, missed: null, find: null };
const opened = (visits: number, days: number) => [{ ticker: 'MU', name: 'Micron', visits, days }];
const type = (p: Partial<PersonFacts>) => personType({ ...none, ...p }).type;

assert.equal(obsession({ ...none, opened: opened(4, 4) }), null);
assert.equal(obsession({ ...none, opened: opened(9, 2) }), null);
assert.equal(obsession({ ...none, opened: opened(5, 3) })?.ticker, 'MU');

assert.equal(type({ opened: opened(30, 20), bull: 99 }), 'checker');
assert.equal(type({ opened: opened(30, 19), bull: 20, lessons: 99 }), 'asker');
assert.equal(type({ bull: 19, lessons: 10, openedCount: 99 }), 'learner');
assert.equal(type({ lessons: 9, openedCount: 15, followed: 99 }), 'explorer');
assert.equal(type({ openedCount: 14, followed: 10, owned: 5 }), 'collector');
assert.equal(type({ followed: 9, owned: 1 }), 'owner');
assert.equal(type({ followed: 1 }), 'scout');

assert.deepEqual(pictureFact({ ...none, opened: opened(159, 89), bull: 167 }), { kind: 'bull', n: 167 });
assert.deepEqual(pictureFact({ ...none, opened: opened(9, 4), bull: 64 }), { kind: 'days', n: 4 }, 'the asker already said the questions');
assert.equal(pictureFact({ ...none, bull: 1, followed: 4 }), null, 'never "1 question"');
assert.equal(hasOwnPicture({ ...none, followed: 4 }), false);
assert.equal(hasOwnPicture({ ...none, followed: 10 }), true);

const general = ['share', 'favorite', 'market', 'hardest', 'comeback', 'best', 'guess'];
assert.deepEqual(slideOrder(new Set(general.filter((k) => k !== 'favorite')), false), ['guess', 'best', 'comeback', 'hardest', 'market', 'share'], 'a shared link is unchanged');
// Only a watchlist: general slides fill the story up to eight.
assert.deepEqual(slideOrder(new Set([...general, 'intro', 'type']), true), ['intro', 'guess', 'best', 'comeback', 'hardest', 'market', 'type', 'share']);
// Everything: ten slides, all about the person, one guess.
assert.deepEqual(
  slideOrder(new Set([...general, 'intro', 'type', 'openGuess', 'opened', 'bought', 'missed', 'bull']), true),
  ['intro', 'openGuess', 'opened', 'best', 'hardest', 'bought', 'missed', 'bull', 'type', 'share'],
);
// One followed stock: still a story.
assert.deepEqual(slideOrder(new Set(['intro', 'best', 'type', 'share']), true), ['intro', 'best', 'type', 'share']);

// Pictures: the summary first, one per slide, never the guess, the market or their own result.
assert.deepEqual(pictureKeys(['intro', 'openGuess', 'opened', 'best', 'hardest', 'market', 'bought', 'missed', 'bull', 'type', 'share'], true, 5), ['me', 'opened', 'best', 'hardest', 'missed', 'bull', 'type', 'companies']);
assert.deepEqual(pictureKeys(['intro', 'best', 'type', 'share'], false, 1), ['companies', 'type']);
assert.deepEqual(slideOrder(new Set(PICTURED), false).sort(), [...PICTURED].sort(), 'every picture belongs to a slide');

console.log('year person: all checks passed');
