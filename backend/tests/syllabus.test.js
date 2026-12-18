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
  const subKey = makeCacheKey('syl-mock', mockTopic.id, mockBook, 'v2-rich');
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
        subtopics: Array.from({ length: 10 }, (_, idx) => ({
          id: `avl-${idx + 1}`,
          title: idx === 0 ? 'AVL Rotations' : `BST Subtopic ${idx + 1}`,
          order: idx + 1,
          source: 'inferred',
        })),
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

  // 8. Level-aware deep explanation generation & caching (Beginner)
  const { generateStudentFriendlyExplanation } = require('../src/services/syllabusService');
  const { generateVideoOverview } = require('../src/services/aiService');
  const { isAnyAiConfigured } = require('../src/config/gemini');

  const liveSyllabus = {
    _id: 'syl-level',
    subjectName: 'Database Management Systems',
    textbooks: [],
    explanationCache: [],
    save: async () => {},
  };

  const firstExplain = await generateStudentFriendlyExplanation({
    syllabus: liveSyllabus,
    topic: { id: 'dbms-norm', title: 'Normalization' },
    subtopicTitle: 'Database Normalization',
    textbookTitle: 'Standard Curriculum / General Syllabus Mode',
    language: 'English',
    level: 'Beginner',
  });
  assert.strictEqual(firstExplain.explanation.level, 'Beginner');
  assert.ok(
    firstExplain.explanation.topicIntroduction || firstExplain.explanation.coreExplanation,
    'Explanation must include topicIntroduction or coreExplanation'
  );
  if (firstExplain.explanation.source === 'gemini') {
    const secondExplain = await generateStudentFriendlyExplanation({
      syllabus: liveSyllabus,
      topic: { id: 'dbms-norm', title: 'Normalization' },
      subtopicTitle: 'Database Normalization',
      textbookTitle: 'Standard Curriculum / General Syllabus Mode',
      language: 'English',
      level: 'Beginner',
    });
    assert.strictEqual(secondExplain.cached, true, 'Second Beginner explanation call must hit cache');
  }

  // 9. Topic-specific 8+ scene animation structure (DBMS + Non-DBMS fallback/live)
  const dbmsAnim = await generateVideoOverview({
    subject: 'Database Management Systems',
    topic: 'SQL Joins',
    level: 'Beginner',
    durationMinutes: 2,
    language: 'English',
  });
  assert.ok(Array.isArray(dbmsAnim.scenes) && dbmsAnim.scenes.length >= 8, 'DBMS animation must have 8+ scenes');
  assert.ok(dbmsAnim.scenes.some((s) => s.quizQuestion && s.quizQuestion.options?.length >= 2), 'Animation must include Knowledge Check scene');

  const osAnim = await generateVideoOverview({
    subject: 'Operating Systems',
    topic: 'Process Scheduling',
    level: 'Beginner',
    durationMinutes: 2,
    language: 'English',
  });
  assert.ok(Array.isArray(osAnim.scenes) && osAnim.scenes.length >= 8, 'Non-DBMS animation must have 8+ scenes');

  // 10. Round-robin AI configuration helper exists
  assert.strictEqual(typeof isAnyAiConfigured, 'function', 'isAnyAiConfigured must be exported');

  // 11. Technical Diagram Engine (multi-discipline classification, retrieval, and validation)
  const {
    classifyDiagramRequirement,
    retrieveOrExtractTextbookDiagram,
    validateTechnicalDiagram,
  } = require('../src/services/technicalDiagramService');

  const dcMotorClass = classifyDiagramRequirement({
    subject: 'Electrical Machines',
    topic: 'DC Motor',
    questionText: 'Explain the construction and working principle of a DC motor with a neat labeled diagram.',
  });
  assert.strictEqual(dcMotorClass.requiresDiagram, true);
  assert.strictEqual(dcMotorClass.category, 'machine_construction');

  const mechClass = classifyDiagramRequirement({
    subject: 'Thermodynamics',
    topic: '4-Stroke IC Engine',
  });
  assert.strictEqual(mechClass.category, 'mechanical_system');

  const civilClass = classifyDiagramRequirement({
    subject: 'Structural Analysis',
    topic: 'Simply Supported Beam',
  });
  assert.strictEqual(civilClass.category, 'civil_structure');

  const csClass = classifyDiagramRequirement({
    subject: 'DBMS',
    topic: 'Three-Schema Architecture',
  });
  assert.strictEqual(csClass.category, 'cs_architecture');

  const validated = validateTechnicalDiagram({
    requiresDiagram: true,
    diagramCategory: 'electrical_circuit',
    title: 'Half-Wave Rectifier',
    components: [
      { id: 'c1', name: 'AC Source', symbolType: 'voltage_source', function: 'Supplies AC input', position: 'Left', interaction: 'Feeds diode' },
      { id: 'c2', name: 'PN Diode', symbolType: 'diode', function: 'Conducts in forward bias', position: 'Middle', interaction: 'Rectifies AC' },
      { id: 'c3', name: 'Load Resistor', symbolType: 'resistor', function: 'Develops DC output', position: 'Right', interaction: 'Receives pulsating DC' },
    ],
    connections: [
      { from: 'c1', to: 'c2', label: 'AC', flowDirection: 'forward', signalType: 'current' },
      { from: 'c2', to: 'c3', label: 'Pulsating DC', flowDirection: 'forward', signalType: 'current' },
      { from: 'c3', to: 'missing_node', label: 'Invalid', flowDirection: 'forward', signalType: 'current' },
    ],
  });
  assert.strictEqual(validated.isValid, true);
  assert.strictEqual(validated.diagram.connections.length, 2, 'Dangling connections must be filtered out');

  const tbRefMiss = retrieveOrExtractTextbookDiagram({
    syllabus: { uploadedTextbooks: [] },
    bookTitle: 'Electrical Machinery',
    subtopicTitle: 'DC Motor',
    topicTitle: 'DC Machines',
  });
  assert.strictEqual(tbRefMiss.found, false);

  console.log('ALL 11 SYLLABUS TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
