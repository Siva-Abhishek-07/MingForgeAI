const assert = require('assert');
const { computeBktUpdate } = require('../src/services/bktService');

// 1. Correct answer increases mastery
const c1 = computeBktUpdate({ pL: 0.3, pT: 0.18, pS: 0.12, pG: 0.25, isCorrect: true, confidence: 4 });
assert.ok(c1.nextPL > 0.3, 'Correct answer must increase P(L)');
assert.ok(c1.masteryPercentage >= 0 && c1.masteryPercentage <= 100, 'Mastery must stay in 0-100');

// 2. Incorrect answer decreases posterior
const c2 = computeBktUpdate({ pL: 0.6, pT: 0.18, pS: 0.12, pG: 0.25, isCorrect: false, confidence: 4 });
assert.ok(c2.posterior < 0.6, 'Incorrect answer must lower posterior P(L|Incorrect)');

// 3. Low-confidence correct guess gains less than high-confidence correct
const lowConf = computeBktUpdate({ pL: 0.3, isCorrect: true, confidence: 1 });
const highConf = computeBktUpdate({ pL: 0.3, isCorrect: true, confidence: 5 });
assert.ok(lowConf.nextPL < highConf.nextPL, 'Low-confidence guess should gain less mastery');

// 4. Probability bounds [0.02, 0.98]
const upper = computeBktUpdate({ pL: 0.99, isCorrect: true, confidence: 5 });
const lower = computeBktUpdate({ pL: 0.01, isCorrect: false, confidence: 5 });
assert.ok(upper.nextPL <= 0.98 && upper.nextPL >= 0.02);
assert.ok(lower.nextPL <= 0.98 && lower.nextPL >= 0.02);

console.log('ALL 4 BKT TESTS PASSED');
