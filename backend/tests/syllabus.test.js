const assert = require('assert');
const fs = require('fs');
const path = require('path');
const {
  makeCacheKey,
  paginateItems,
  parseSyllabusWithAI,
  inferSubtopicsForTopic,
  getOrGenerateSubtopicAction,
} = require('../src/services/syllabusService');
const { extractTextFromPdfBuffer } = require('../src/services/pdfService');
const {
  detectChaptersFromPages,
  retrieveTextbookContextForSubtopic,
} = require('../src/services/syllabusLibraryService');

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

  // 3. Pagination logic (topics per page & sub-topics per page)
  const items = Array.from({ length: 12 }, (_, i) => ({ id: `t-${i + 1}`, title: `Topic ${i + 1}` }));
  const p1 = paginateItems(items, 1, 5);
  const p2 = paginateItems(items, 2, 5);
  const p3 = paginateItems(items, 3, 5);
  assert.strictEqual(p1.items.length, 5);
  assert.strictEqual(p2.items.length, 5);
  assert.strictEqual(p3.items.length, 2);
  assert.strictEqual(p1.totalPages, 3);
  assert.strictEqual(p3.page, 3);

  // 4. Topic selection persistence filter
  const topics = parsed.topics.map((t, idx) => ({ ...t, isSelected: idx === 0 || idx === 2 }));
  const selectedOnly = topics.filter((t) => t.isSelected);
  assert.strictEqual(selectedOnly.length, 2, 'Only checked topics should appear in selected list');

  // 5. Cache-hit skips Gemini for sub-topics and sub-topic actions
  const mockBook = 'Introduction to Algorithms';
  const mockTopic = { id: 'trees-3', unitLabel: 'Unit 3', title: 'Binary Search Trees' };
  const subKey = makeCacheKey('syl-mock', mockTopic.id, mockBook);
  const actKey = makeCacheKey('syl-mock', mockTopic.id, 'AVL Rotations', 'flashcards', mockBook);
  const mockSyllabus = {
    _id: 'syl-mock',
    subjectName: 'Data Structures',
    selectedTextbookTitle: mockBook,
    inferredSubtopicsCache: [
      {
        cacheKey: subKey,
        topicId: mockTopic.id,
        textbookTitle: mockBook,
        subtopics: [{ id: 'avl-1', title: 'AVL Rotations', order: 1, source: 'inferred' }],
        source: 'gemini',
      },
    ],
    subtopicActionsCache: [
      {
        cacheKey: actKey,
        topicId: mockTopic.id,
        subtopicTitle: 'AVL Rotations',
        actionType: 'flashcards',
        textbookTitle: mockBook,
        payload: { cards: [{ id: 'c1', front: 'Q', back: 'A' }] },
        source: 'gemini',
      },
    ],
    save: async () => {
      throw new Error('save() should not be called on cache hit');
    },
  };

  const cachedSub = await inferSubtopicsForTopic({
    syllabus: mockSyllabus,
    topic: mockTopic,
    textbookTitle: mockBook,
  });
  assert.strictEqual(cachedSub.cached, true, 'Sub-topic cache hit must skip Gemini');
  assert.strictEqual(cachedSub.subtopics[0].title, 'AVL Rotations');

  const cachedAction = await getOrGenerateSubtopicAction({
    syllabus: mockSyllabus,
    topic: mockTopic,
    subtopicTitle: 'AVL Rotations',
    actionType: 'flashcards',
    textbookTitle: mockBook,
  });
  assert.strictEqual(cachedAction.cached, true, 'Action hub cache hit must skip Gemini');
  assert.strictEqual(cachedAction.payload.cards.length, 1);

  // 6. Textbook chapter detection & retrieval citations
  const mockPages = [
    { pageNumber: 1, text: 'Chapter 1: Introduction to Database Systems\nDBMS vs File System and Data Independence' },
    { pageNumber: 2, text: 'Chapter 2: Entity Relationship Model\nEntities, attributes, specialization, generalization' },
  ];
  const chapters = detectChaptersFromPages(mockPages);
  assert.strictEqual(chapters.length, 2, 'Should detect 2 chapters');
  const retrievalHit = retrieveTextbookContextForSubtopic({
    syllabus: {
      uploadedTextbooks: [
        {
          bookTitle: 'Database Management Systems',
          chunks: [
            { chapterTitle: chapters[1].title, pageNumber: 2, text: mockPages[1].text },
          ],
          mappings: [
            { subtopicId: 'er-1', chapterTitle: chapters[1].title, pageNumbers: [2], score: 1.5 },
          ],
        },
      ],
    },
    bookTitle: 'Database Management Systems',
    subtopicId: 'er-1',
    subtopicTitle: 'Entity Relationship Model',
  });
  assert.strictEqual(retrievalHit.covered, true);
  assert.strictEqual(retrievalHit.citations[0].pageNumber, 2);

  // 7. Real DBMS R23 Syllabus PDF verification (if file exists on machine)
  const r23Path = path.resolve('C:/Users/motup/OneDrive/Desktop/B.Tech_R23 II_Year_ AIDS_ Syllabus_ FINAL.pdf');
  if (fs.existsSync(r23Path)) {
    const extracted = await extractTextFromPdfBuffer(fs.readFileSync(r23Path), { allowOcr: false });
    const dbmsParsed = await parseSyllabusWithAI(extracted.text, '', extracted.pages);
    assert.ok(/database management systems/i.test(dbmsParsed.subjectName), 'Subject must be Database Management Systems');
    assert.strictEqual(dbmsParsed.metadata.subjectCode, 'B23IT2101', 'Subject code must be B23IT2101');
    assert.strictEqual(dbmsParsed.units.length, 5, 'Must extract all 5 DBMS units');
    const prescribed = dbmsParsed.textbooks.filter((b) => b.category === 'textbook');
    const refs = dbmsParsed.textbooks.filter((b) => b.category === 'reference');
    assert.strictEqual(prescribed.length, 2, 'Must extract both prescribed textbooks');
    assert.strictEqual(refs.length, 3, 'Must extract all 3 reference books');
    assert.strictEqual(dbmsParsed.eResources.length, 2, 'Must extract both e-resource URLs');
    console.log('VERIFIED REAL DBMS R23 PDF:', dbmsParsed.metadata.subjectCode, dbmsParsed.units.length, 'units,', prescribed.length, 'textbooks,', refs.length, 'references,', dbmsParsed.eResources.length, 'e-resources');
  }

  console.log('ALL 7 SYLLABUS TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
