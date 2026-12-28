import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptMatches, createReviewDecisions, getReviewBlockers, makeReviewPayload } from '../src/prototype/contracts.js';

const library = {
  revision: 3,
  books: [{
    id: 'book', title: 'Kürk Mantolu Madonna', author: 'Sabahattin Ali',
    status: 'present', isDone: true,
    location: { bookcaseId: 'source-case', shelfId: 'source-shelf', position: 1 },
  }],
};

function review(ambiguous) {
  return {
    baseRevision: 3, status: 'review',
    review: {
      shelfIds: ['target-shelf'],
      observations: [{ id: 'detected', shelfId: 'target-shelf', ocrText: 'Kürk Mantolu Madonna' }],
      matches: [{ observationId: 'detected', bookId: 'book', unscannedSource: true, ambiguous }],
    },
  };
}

test('a confident match outside the scanned shelves is selected and requires move confirmation', () => {
  const scan = review(false);
  const decisions = createReviewDecisions(scan, library);
  assert.equal(decisions.detected.bookId, 'book');
  assert.equal(decisions.detected.confirmUnscanned, false);
  assert.deepEqual(getReviewBlockers(scan, library, decisions, []).map(blocker => blocker.code), ['unscanned-source']);

  decisions.detected.confirmUnscanned = true;
  assert.deepEqual(makeReviewPayload(scan, library, decisions, []).decisions, [{
    observationId: 'detected', bookId: 'book', title: 'Kürk Mantolu Madonna',
    author: 'Sabahattin Ali', genre: '', isDone: true, confirmUnscanned: true,
  }]);
});

test('an ambiguous match outside the scanned shelves still requires a book selection', () => {
  const scan = review(true);
  const decisions = createReviewDecisions(scan, library);
  assert.equal(decisions.detected.bookId, '?');
  assert.deepEqual(getReviewBlockers(scan, library, decisions, []).map(blocker => blocker.code), ['unresolved-book']);
});

function secondPhoto() {
  const book = (id, shelfId, title) => ({
    id, title, author: '', status: 'present', isDone: false,
    location: { bookcaseId: 'case', shelfId, position: 1 },
  });
  const match = (observationId, bookId, unscannedSource = false) => ({ observationId, bookId, unscannedSource, ambiguous: true });
  return {
    library: { revision: 1, books: [book('a', 'scanned', 'A'), book('b', 'scanned', 'B'), book('c', 'other', 'C')] },
    scan: {
      baseRevision: 1, status: 'review',
      review: {
        shelfIds: ['scanned'],
        observations: ['1', '2', '3'].map(id => ({ id, shelfId: 'scanned', ocrText: 'OCR ' + id })),
        matches: [match('1', 'a'), match('2', 'b'), match('3', 'c', true)],
      },
    },
  };
}

test('checking every metadata box does not resolve ambiguous matches, accepting the suggestions does', () => {
  const { scan, library } = secondPhoto();
  const checked = Object.fromEntries(Object.entries(createReviewDecisions(scan, library))
    .map(([id, decision]) => [id, { ...decision, title: decision.title + '!', isDone: true }]));
  assert.equal(getReviewBlockers(scan, library, checked, []).length, 3);

  const accepted = acceptMatches(scan, library, checked);
  assert.equal(accepted['1'].bookId, 'a');
  assert.equal(accepted['2'].bookId, 'b');
  assert.equal(accepted['1'].title, 'A!');
  assert.equal(accepted['1'].isDone, true);
  // A move from an unscanned shelf is never confirmed in bulk.
  assert.equal(accepted['3'].bookId, '?');
  assert.deepEqual(getReviewBlockers(scan, library, accepted, []).map(blocker => blocker.observationId), ['3']);
});

test('accepting suggestions never assigns one physical book twice', () => {
  const { scan, library } = secondPhoto();
  const decisions = createReviewDecisions(scan, library);
  decisions['2'].bookId = 'a';
  assert.equal(acceptMatches(scan, library, decisions)['1'].bookId, '?');
});
