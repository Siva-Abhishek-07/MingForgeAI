const assert = require('assert');
const { makeCacheKey, parseSyllabusWithAI } = require('../src/services/syllabusService');

async function run() {
  // 1. Cache key determinism & normalization
  const k1 = makeCacheKey('syl1', 'topic1', 'Intro to Trees', 'Cormen CLRS', 'English');
  const k2 = makeCacheKey('syl1', 'topic1', '  intro to trees ', 'cormen clrs', 'english');
  const k3 = makeCacheKey('syl1', 'topic1', 'Intro to Trees', 'Cormen CLRS', 'Telugu');
  assert.strictEqual(k1, k2, 'Cache keys must normalize whitespace and casing');
  assert.notStrictEqual(k1, k3, 'Different languages must produce distinct cache keys');

  // 2. Fallback syllabus parsing extracts units and textbooks cleanly
  const sampleText = `
Course: Data Structures
Unit 1: Arrays, Linked Lists and Complexity Analysis
Unit 2: Stacks, Queues and Recursion
Unit 3: Trees, Binary Search Trees and AVL Trees

Textbooks:
1. Introduction to Algorithms by Thomas H. Cormen
2. Data Structures and Algorithms in Java by Robert Lafore
`;
  const parsed = await parseSyllabusWithAI(sampleText, 'Data Structures');
  assert.ok(parsed.topics.length >= 3, 'Should extract at least 3 syllabus units');
  assert.strictEqual(parsed.topics[0].source, 'pdf');
  assert.ok(parsed.textbooks.length >= 2, 'Should extract listed textbooks');
  const recommendedCount = parsed.textbooks.filter((b) => b.isRecommended).length;
  assert.strictEqual(recommendedCount, 1, 'Should recommend exactly one best textbook');

  console.log('ALL 2 SYLLABUS TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
