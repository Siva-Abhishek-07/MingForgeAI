const assert = require('assert');
const { getLocalDateKey, computeNextStreak } = require('../src/services/streakService');

const IST_OFFSET = 330; // +05:30

// Helper: simulates an atomic user record update with an injectable clock
function createMockUserStore() {
  const user = { studyStreak: 0, lastActiveLocalDate: '' };
  return {
    getState: () => ({ ...user }),
    recordActivity(mockNow, offsetMinutes = IST_OFFSET) {
      const todayKey = getLocalDateKey(mockNow, offsetMinutes);
      const next = computeNextStreak({
        currentStreak: user.studyStreak,
        lastActiveLocalDate: user.lastActiveLocalDate,
        todayKey,
      });
      if (next.changed && user.lastActiveLocalDate !== todayKey) {
        user.studyStreak = next.studyStreak;
        user.lastActiveLocalDate = next.lastActiveLocalDate;
      }
      return { ...user, updated: next.changed };
    },
  };
}

// 1. First study activity -> streak = 1
const store = createMockUserStore();
const day1 = new Date('2026-12-15T04:00:00Z'); // 09:30 IST on Dec 15
let res = store.recordActivity(day1, IST_OFFSET);
assert.strictEqual(res.studyStreak, 1, 'First activity should set streak to 1');
assert.strictEqual(res.lastActiveLocalDate, '2026-12-15');

// 2. Multiple activities on the same day -> streak remains 1
res = store.recordActivity(new Date('2026-12-15T14:00:00Z'), IST_OFFSET); // 19:30 IST on Dec 15
assert.strictEqual(res.studyStreak, 1, 'Same-day activity must not increment streak');
assert.strictEqual(res.updated, false);

// 3. Next consecutive calendar day -> streak = 2
res = store.recordActivity(new Date('2026-12-16T03:00:00Z'), IST_OFFSET); // 08:30 IST on Dec 16
assert.strictEqual(res.studyStreak, 2, 'Consecutive day should increment streak to 2');

// 4. Third consecutive day -> streak = 3
res = store.recordActivity(new Date('2026-12-17T03:00:00Z'), IST_OFFSET); // 08:30 IST on Dec 17
assert.strictEqual(res.studyStreak, 3, 'Third consecutive day should increment streak to 3');

// 5. Skip one full day (Dec 18 skipped, active Dec 19) -> streak resets to 1
res = store.recordActivity(new Date('2026-12-19T03:00:00Z'), IST_OFFSET);
assert.strictEqual(res.studyStreak, 1, 'Skipping a full day must reset streak to 1');

// 6. IST timezone boundary handling: 2026-12-19T19:00:00Z is 2026-12-20 00:30 IST
const istMidnightBoundary = new Date('2026-12-19T19:00:00Z');
assert.strictEqual(getLocalDateKey(istMidnightBoundary, 0), '2026-12-19');
assert.strictEqual(getLocalDateKey(istMidnightBoundary, IST_OFFSET), '2026-12-20');
res = store.recordActivity(istMidnightBoundary, IST_OFFSET);
assert.strictEqual(res.studyStreak, 2, 'IST midnight rollover should count as Dec 20 (consecutive day)');

// 7. Concurrent study activities on the same day do not double-increment
const concurrentResults = [
  store.recordActivity(new Date('2026-12-20T05:00:00Z'), IST_OFFSET),
  store.recordActivity(new Date('2026-12-20T05:00:00Z'), IST_OFFSET),
  store.recordActivity(new Date('2026-12-20T05:00:00Z'), IST_OFFSET),
];
assert.strictEqual(store.getState().studyStreak, 2, 'Concurrent same-day calls must not double-increment');
assert.ok(concurrentResults.every((r) => r.studyStreak === 2));

console.log('ALL 7 STREAK SCENARIOS PASSED');
