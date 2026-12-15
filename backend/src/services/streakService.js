const User = require('../models/User');

/**
 * Formats a Date into YYYY-MM-DD in the user's local timezone.
 * offsetMinutes = minutes east of UTC (e.g. +330 for IST, -300 for EST).
 */
function getLocalDateKey(date = new Date(), offsetMinutes = 0) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function getYesterdayKey(todayKey) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure state-transition function for daily study streaks.
 */
function computeNextStreak({ currentStreak = 0, lastActiveLocalDate = '', todayKey }) {
  if (!lastActiveLocalDate) {
    return {
      studyStreak: Math.max(1, currentStreak || 1),
      lastActiveLocalDate: todayKey,
      changed: true,
    };
  }

  if (lastActiveLocalDate === todayKey) {
    return {
      studyStreak: Math.max(1, currentStreak || 1),
      lastActiveLocalDate,
      changed: false,
    };
  }

  const yesterdayKey = getYesterdayKey(todayKey);
  if (lastActiveLocalDate === yesterdayKey) {
    return {
      studyStreak: (currentStreak || 0) + 1,
      lastActiveLocalDate: todayKey,
      changed: true,
    };
  }

  // Missed one or more full calendar days
  return {
    studyStreak: 1,
    lastActiveLocalDate: todayKey,
    changed: true,
  };
}

function extractTimezoneOffset(req) {
  const headerVal = req?.headers?.['x-timezone-offset'];
  const bodyVal = req?.body?.timezoneOffsetMinutes;
  const raw = bodyVal !== undefined ? bodyVal : headerVal;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= -720 && parsed <= 840) {
    return parsed;
  }
  return 0;
}

/**
 * Atomically updates a user's daily study streak for meaningful study activities.
 * Concurrent requests on the same local calendar day will not double-increment.
 */
async function recordStudyActivity(userId, offsetMinutes = 0) {
  const now = new Date();
  const todayKey = getLocalDateKey(now, offsetMinutes);

  const user = await User.findById(userId).select('studyStreak lastActiveLocalDate').lean();
  if (!user) return null;

  const next = computeNextStreak({
    currentStreak: user.studyStreak,
    lastActiveLocalDate: user.lastActiveLocalDate,
    todayKey,
  });

  if (!next.changed) {
    return { studyStreak: next.studyStreak, updated: false };
  }

  // Atomic guard: only update if lastActiveLocalDate is still not todayKey
  const updated = await User.findOneAndUpdate(
    { _id: userId, lastActiveLocalDate: { $ne: todayKey } },
    {
      $set: {
        studyStreak: next.studyStreak,
        lastActiveLocalDate: todayKey,
        lastActiveDate: now,
      },
    },
    { new: true }
  ).select('studyStreak lastActiveLocalDate');

  return {
    studyStreak: updated ? updated.studyStreak : next.studyStreak,
    updated: Boolean(updated),
  };
}

module.exports = {
  getLocalDateKey,
  getYesterdayKey,
  computeNextStreak,
  extractTimezoneOffset,
  recordStudyActivity,
};
