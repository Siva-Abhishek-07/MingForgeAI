const assert = require('assert');
const { calculateTopicPriority } = require('../src/services/plannerService');

// 1. Weak prerequisite with dependents should outrank mastered topic
const weakPrereq = calculateTopicPriority({
  masteryRatio: 0.3,
  dependentsCount: 2,
  examWeight: 0.9,
  estimatedHours: 1.5,
});
const masteredTopic = calculateTopicPriority({
  masteryRatio: 0.85,
  dependentsCount: 0,
  examWeight: 0.9,
  estimatedHours: 1.5,
});
assert.ok(weakPrereq > masteredTopic, 'Weak prerequisite with dependents must have higher priority');

// 2. Shorter study time increases priority for equal mastery/weight
const shortTask = calculateTopicPriority({
  masteryRatio: 0.4,
  dependentsCount: 1,
  examWeight: 0.8,
  estimatedHours: 0.5,
});
const longTask = calculateTopicPriority({
  masteryRatio: 0.4,
  dependentsCount: 1,
  examWeight: 0.8,
  estimatedHours: 3.0,
});
assert.ok(shortTask > longTask, 'Shorter task should have higher priority');

console.log('ALL 2 PLANNER TESTS PASSED');
