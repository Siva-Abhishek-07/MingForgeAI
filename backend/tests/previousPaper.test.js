const assert = require('assert');
const {
  classifyMarks,
  extractQuestionsFromPaper,
  mapQuestionsToSyllabus,
  analyzePapersAndQuestions,
  generateExamPractice,
} = require('../src/services/previousPaperService');

async function run() {
  // 1. Marks classification (2-mark, multi-mark essay, uncertain)
  assert.strictEqual(classifyMarks(2).category, '2_mark');
  assert.strictEqual(classifyMarks(5).category, 'essay');
  assert.strictEqual(classifyMarks(8).category, 'essay');
  assert.strictEqual(classifyMarks(10).category, 'essay');
  assert.strictEqual(classifyMarks(12).category, 'essay');
  assert.strictEqual(classifyMarks(null).marksUncertain, true);

  // 2. Multi-format extraction including OR choices
  const samplePaper = `
SECTION A - Short Answer Questions
1. Define DBMS. (2 Marks)
2. What is data independence? (2 Marks)

SECTION B - Essay Questions
3. Explain the three-schema architecture of DBMS with a neat diagram. (10 Marks)
OR
4. Explain normalization and discuss different normal forms with examples. (8 Marks)
5. Describe transaction states and ACID properties.
`;
  const extracted = await extractQuestionsFromPaper({
    text: samplePaper,
    pages: [{ pageNumber: 1, text: samplePaper }],
    subjectName: 'Database Management Systems',
    examYear: '2024',
  });
  assert.strictEqual(extracted.questions.length, 5, 'Should extract all 5 questions');
  assert.strictEqual(extracted.questions[0].category, '2_mark');
  assert.strictEqual(extracted.questions[2].category, 'essay');
  assert.strictEqual(extracted.questions[3].isOrChoice, true, 'Should detect OR choice');
  assert.strictEqual(extracted.questions[3].marks, 8, 'Should support 8-mark essays');
  assert.strictEqual(extracted.questions[4].marksUncertain, true, 'Missing marks must be flagged uncertain');

  // 3. DBMS syllabus unit mapping
  const mockDbmsSyllabus = {
    subjectName: 'Database Management Systems',
    units: [
      {
        unitNumber: 'UNIT-I',
        unitTitle: 'Introduction and ER Model',
        topics: [
          { id: 't1', title: 'Introduction', subtopics: [{ id: 's1', title: 'Three tier schema architecture for data independence' }] },
        ],
      },
      {
        unitNumber: 'UNIT-IV',
        unitTitle: 'Schema Refinement (Normalization)',
        topics: [
          { id: 't2', title: 'Schema Refinement (Normalization)', subtopics: [{ id: 's2', title: 'Normal Forms Based on Functional Dependency' }] },
        ],
      },
      {
        unitNumber: 'UNIT-V',
        unitTitle: 'Transaction Management',
        topics: [
          { id: 't3', title: 'Transaction Management', subtopics: [{ id: 's3', title: 'ACID properties' }] },
        ],
      },
    ],
  };

  const mapped = mapQuestionsToSyllabus({ questions: extracted.questions, syllabus: mockDbmsSyllabus });
  assert.ok(mapped[2].mappedUnit.includes('UNIT-I'), 'Three-schema question should map to UNIT-I');
  assert.ok(mapped[3].mappedUnit.includes('UNIT-IV'), 'Normalization question should map to UNIT-IV');
  assert.ok(mapped[4].mappedUnit.includes('UNIT-V'), 'ACID question should map to UNIT-V');

  // 4. Semantic similarity & repeated question detection across years
  const paper2023 = {
    _id: 'p2023',
    title: 'DBMS Nov 2023',
    subjectName: 'Database Management Systems',
    examYear: '2023',
    questions: [
      { id: 'q1', mainQuestion: 'Explain the ACID properties of transactions.', marks: 10, category: 'essay', mappedUnit: 'UNIT-V', mappedTopics: ['Transaction Management'] },
    ],
  };
  const paper2024 = {
    _id: 'p2024',
    title: 'DBMS May 2024',
    subjectName: 'Database Management Systems',
    examYear: '2024',
    questions: [
      { id: 'q1', mainQuestion: 'Discuss the four properties of database transactions.', marks: 10, category: 'essay', mappedUnit: 'UNIT-V', mappedTopics: ['Transaction Management'] },
    ],
  };
  const analysis = analyzePapersAndQuestions([paper2023, paper2024], [mockDbmsSyllabus]);
  assert.strictEqual(analysis.repeatedGroups.length, 1, 'Should group conceptually similar ACID transaction questions');
  assert.strictEqual(analysis.repeatedGroups[0].occurrences, 2);
  assert.deepStrictEqual(analysis.repeatedGroups[0].years, ['2023', '2024']);

  // 5. Practice session separation
  const prac = await generateExamPractice({
    papers: [paper2023, paper2024],
    subjectName: 'Database Management Systems',
    mode: 'previous_papers',
    count: 2,
  });
  assert.strictEqual(prac.questions.length, 2);
  assert.strictEqual(prac.questions[0].sourceType, 'previous_paper');

  console.log('ALL 5 PREVIOUS PAPERS TESTS PASSED');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
