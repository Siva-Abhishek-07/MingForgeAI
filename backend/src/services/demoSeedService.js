const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Subject = require('../models/Subject');
const StudyMaterial = require('../models/StudyMaterial');
const Concept = require('../models/Concept');
const Question = require('../models/Question');
const Misconception = require('../models/Misconception');
const QuizAttempt = require('../models/QuizAttempt');
const StudentAnswer = require('../models/StudentAnswer');
const TopicMastery = require('../models/TopicMastery');
const StudyPlan = require('../models/StudyPlan');
const TeacherApproval = require('../models/TeacherApproval');
const { generateOrAdaptStudyPlan } = require('./plannerService');

async function seedDemoData({ reset = false } = {}) {
  if (reset) {
    await Promise.all([
      User.deleteMany({ isDemo: true }),
      Subject.deleteMany({ isDemo: true }),
      StudyMaterial.deleteMany({ isDemo: true }),
      Concept.deleteMany({ isDemo: true }),
      Question.deleteMany({ isDemo: true }),
      Misconception.deleteMany({ isDemo: true }),
      QuizAttempt.deleteMany({ isDemo: true }),
      StudentAnswer.deleteMany({ isDemo: true }),
      TopicMastery.deleteMany({ isDemo: true }),
      StudyPlan.deleteMany({ isDemo: true }),
      TeacherApproval.deleteMany({ isDemo: true }),
    ]);
  }

  const existingStudent = await User.findOne({ email: 'aarav@mindforge.ai' });
  if (existingStudent && !reset) {
    return {
      alreadySeeded: true,
      studentEmail: 'aarav@mindforge.ai',
      teacherEmail: 'prof.sharma@mindforge.ai',
    };
  }

  const passwordHash = await bcrypt.hash('demo123', 10);
  const examDate = new Date(Date.now() + 18 * 86400000);

  const student = await User.create({
    name: 'Aarav Reddy',
    email: 'aarav@mindforge.ai',
    passwordHash,
    role: 'student',
    subjects: ['Data Structures & Algorithms', 'Database Management Systems'],
    examDate,
    availableStudyHoursPerDay: 3.5,
    preferredLanguage: 'English',
    studyStreak: 6,
    isDemo: true,
  });

  const teacher = await User.create({
    name: 'Prof. Ananya Sharma',
    email: 'prof.sharma@mindforge.ai',
    passwordHash,
    role: 'teacher',
    subjects: ['Data Structures & Algorithms', 'Database Management Systems'],
    isDemo: true,
  });

  const dsaSubject = await Subject.create({
    name: 'Data Structures & Algorithms',
    code: 'CS301',
    description: 'Core data structures, trees, searching, sorting, and complexity analysis.',
    userId: student._id,
    examDate,
    color: '#f97316',
    isDemo: true,
  });

  const dbmsSubject = await Subject.create({
    name: 'Database Management Systems',
    code: 'CS304',
    description: 'Relational model, SQL, functional dependencies, normalization, and indexing.',
    userId: student._id,
    examDate: new Date(Date.now() + 24 * 86400000),
    color: '#a855f7',
    isDemo: true,
  });

  // Concept Graph: Data Structures -> Trees -> Binary Trees -> Binary Search Trees -> AVL Trees
  const cDataStructures = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Data Structures',
    slug: 'data-structures',
    description: 'Arrays, linked lists, stacks, queues, and abstract data types.',
    examWeight: 0.75,
    estimatedHours: 1.5,
    level: 0,
    isDemo: true,
  });

  const cBinarySearch = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Binary Search',
    slug: 'binary-search',
    description: 'Divide-and-conquer search on sorted arrays in O(log n) time.',
    prerequisites: [cDataStructures._id],
    examWeight: 0.85,
    estimatedHours: 1.0,
    isHighYield: true,
    level: 1,
    isDemo: true,
  });

  const cTrees = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Trees',
    slug: 'trees',
    description: 'Hierarchical node structures, root, parent-child relationships, height, and depth.',
    prerequisites: [cDataStructures._id],
    examWeight: 0.8,
    estimatedHours: 1.5,
    level: 1,
    isDemo: true,
  });

  const cBinaryTrees = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Binary Trees',
    slug: 'binary-trees',
    description: 'Trees with at most two children per node, preorder/inorder/postorder traversals.',
    prerequisites: [cTrees._id],
    examWeight: 0.9,
    estimatedHours: 2.0,
    isHighYield: true,
    level: 2,
    isDemo: true,
  });

  const cBST = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Binary Search Trees',
    slug: 'binary-search-trees',
    description: 'Ordered binary trees where left < root < right; search, insert, delete operations.',
    prerequisites: [cBinaryTrees._id, cBinarySearch._id],
    examWeight: 0.95,
    estimatedHours: 2.0,
    isHighYield: true,
    level: 3,
    isDemo: true,
  });

  const cAVL = await Concept.create({
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    name: 'Balanced Trees (AVL)',
    slug: 'balanced-trees-avl',
    description: 'Self-balancing BSTs using balance factors and LL/RR/LR/RL rotations.',
    prerequisites: [cBST._id],
    examWeight: 0.75,
    estimatedHours: 2.5,
    level: 4,
    isDemo: true,
  });

  // Update dependents edges
  cDataStructures.dependents = [cBinarySearch._id, cTrees._id];
  await cDataStructures.save();
  cBinarySearch.dependents = [cBST._id];
  await cBinarySearch.save();
  cTrees.dependents = [cBinaryTrees._id];
  await cTrees.save();
  cBinaryTrees.dependents = [cBST._id];
  await cBinaryTrees.save();
  cBST.dependents = [cAVL._id];
  await cBST.save();

  // DBMS Concept Graph
  const cRelAlgebra = await Concept.create({
    subjectId: dbmsSubject._id,
    subjectName: dbmsSubject.name,
    name: 'Relational Algebra',
    slug: 'relational-algebra',
    description: 'Selection, projection, join, and set operations on relations.',
    examWeight: 0.7,
    estimatedHours: 1.5,
    level: 0,
    isDemo: true,
  });

  const cFuncDep = await Concept.create({
    subjectId: dbmsSubject._id,
    subjectName: dbmsSubject.name,
    name: 'Functional Dependencies',
    slug: 'functional-dependencies',
    description: 'Attribute closures, candidate keys, and Armstrong axioms.',
    prerequisites: [cRelAlgebra._id],
    examWeight: 0.85,
    estimatedHours: 1.5,
    isHighYield: true,
    level: 1,
    isDemo: true,
  });

  const cBCNF = await Concept.create({
    subjectId: dbmsSubject._id,
    subjectName: dbmsSubject.name,
    name: 'Normalization (BCNF)',
    slug: 'normalization-bcnf',
    description: '1NF, 2NF, 3NF, and Boyce-Codd Normal Form decomposition.',
    prerequisites: [cFuncDep._id],
    examWeight: 0.9,
    estimatedHours: 2.0,
    isHighYield: true,
    level: 2,
    isDemo: true,
  });

  cRelAlgebra.dependents = [cFuncDep._id];
  await cRelAlgebra.save();
  cFuncDep.dependents = [cBCNF._id];
  await cFuncDep.save();

  // Sample Study Materials
  const dsaMaterial = await StudyMaterial.create({
    userId: student._id,
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    title: 'CS301 Unit 3: Trees, Binary Search & BST Notes (Sample)',
    materialType: 'notes',
    fileName: 'CS301_Trees_BST_Notes.pdf',
    fileSize: 482310,
    extractedText:
      'Binary Search halves the search space on a sorted array each step, yielding O(log n) worst-case time complexity. Binary Trees allow at most 2 children per node. Inorder traversal of a Binary Search Tree visits nodes in ascending sorted order because every node in the left subtree is strictly smaller and every node in the right subtree is larger. Deleting a BST node with two children requires replacing it with its inorder successor (minimum in right subtree).',
    extractedTopics: ['Binary Search', 'Trees', 'Binary Trees', 'Binary Search Trees', 'Balanced Trees (AVL)'],
    importantTopics: [
      { topic: 'Binary Search Trees', frequency: 5, examWeight: 0.95, reason: 'Asked in 5/5 past papers' },
      { topic: 'Binary Trees', frequency: 4, examWeight: 0.9, reason: 'Core traversal & height proofs' },
      { topic: 'Binary Search', frequency: 4, examWeight: 0.85, reason: 'Time complexity & edge cases' },
    ],
    aiExtractionSource: 'demo-seed',
    isDemo: true,
  });

  await StudyMaterial.create({
    userId: student._id,
    subjectId: dbmsSubject._id,
    subjectName: dbmsSubject.name,
    title: 'DBMS Previous Year Question Paper 2025 (Sample)',
    materialType: 'previous_paper',
    fileName: 'DBMS_PYQ_2025.pdf',
    fileSize: 315200,
    extractedText:
      'Q1: Find candidate keys using functional dependencies and attribute closure X+. Q2: Decompose relation R(A,B,C,D) into BCNF while preserving lossless join.',
    extractedTopics: ['Relational Algebra', 'Functional Dependencies', 'Normalization (BCNF)'],
    importantTopics: [
      { topic: 'Normalization (BCNF)', frequency: 5, examWeight: 0.9, reason: '10-mark recurring question' },
      { topic: 'Functional Dependencies', frequency: 4, examWeight: 0.85, reason: 'Prerequisite for BCNF' },
    ],
    aiExtractionSource: 'demo-seed',
    isDemo: true,
  });

  // Sample Questions with rich Misconception Labels
  const qBinarySearch = await Question.create({
    subjectId: dsaSubject._id,
    conceptId: cBinarySearch._id,
    conceptName: 'Binary Search',
    materialId: dsaMaterial._id,
    questionText: 'What is the worst-case time complexity of binary search on a sorted array of n elements?',
    options: [
      { key: 'A', text: 'O(n)', isCorrect: false, misconceptionLabel: 'Confusing linear search with binary search' },
      { key: 'B', text: 'O(log n)', isCorrect: true, misconceptionLabel: '' },
      { key: 'C', text: 'O(n²)', isCorrect: false, misconceptionLabel: 'Confusing nested loop sorting complexity with search' },
      { key: 'D', text: 'O(1)', isCorrect: false, misconceptionLabel: 'Confusing hash table lookup with binary search' },
    ],
    correctAnswer: 'B',
    explanation: 'Binary search divides the search interval in half at every comparison, taking at most log2(n) steps.',
    difficulty: 'Beginner',
    sourceCitation: 'CS301 Unit 3: Trees, Binary Search & BST Notes (Sample)',
    isDemo: true,
  });

  const qBinaryTrees = await Question.create({
    subjectId: dsaSubject._id,
    conceptId: cBinaryTrees._id,
    conceptName: 'Binary Trees',
    materialId: dsaMaterial._id,
    questionText: 'In a binary tree, what is the maximum number of nodes at level L (where root is at level 0)?',
    options: [
      { key: 'A', text: '2 * L', isCorrect: false, misconceptionLabel: 'Assuming linear node growth per tree level instead of exponential' },
      { key: 'B', text: '2^L', isCorrect: true, misconceptionLabel: '' },
      { key: 'C', text: '2^(L+1) - 1', isCorrect: false, misconceptionLabel: 'Confusing nodes at a single level with total nodes in the full tree' },
      { key: 'D', text: 'L^2', isCorrect: false, misconceptionLabel: 'Confusing branching factor 2 with polynomial growth' },
    ],
    correctAnswer: 'B',
    explanation: 'Each node has at most 2 children, so level 0 has 1 (2^0), level 1 has 2 (2^1), and level L has at most 2^L nodes.',
    difficulty: 'Beginner',
    sourceCitation: 'CS301 Unit 3: Trees, Binary Search & BST Notes (Sample)',
    isDiagnostic: true,
    isDemo: true,
  });

  const qBinaryTreeTraversal = await Question.create({
    subjectId: dsaSubject._id,
    conceptId: cBinaryTrees._id,
    conceptName: 'Binary Trees',
    materialId: dsaMaterial._id,
    questionText: 'Which traversal visits the left subtree, then the root node, and finally the right subtree?',
    options: [
      { key: 'A', text: 'Preorder traversal', isCorrect: false, misconceptionLabel: 'Confusing root-first (Preorder) with root-middle (Inorder)' },
      { key: 'B', text: 'Postorder traversal', isCorrect: false, misconceptionLabel: 'Confusing root-last (Postorder) with Inorder' },
      { key: 'C', text: 'Inorder traversal', isCorrect: true, misconceptionLabel: '' },
      { key: 'D', text: 'Level-order traversal', isCorrect: false, misconceptionLabel: 'Confusing breadth-first level traversal with depth-first inorder' },
    ],
    correctAnswer: 'C',
    explanation: 'Inorder traversal follows Left -> Root -> Right.',
    difficulty: 'Beginner',
    isDiagnostic: true,
    isDemo: true,
  });

  const qBST1 = await Question.create({
    subjectId: dsaSubject._id,
    conceptId: cBST._id,
    conceptName: 'Binary Search Trees',
    materialId: dsaMaterial._id,
    questionText: 'Which tree traversal of a valid Binary Search Tree (BST) always produces elements in sorted ascending order?',
    options: [
      { key: 'A', text: 'Preorder traversal', isCorrect: false, misconceptionLabel: 'Assuming root-first traversal preserves BST sorted order' },
      { key: 'B', text: 'Inorder traversal', isCorrect: true, misconceptionLabel: '' },
      { key: 'C', text: 'Postorder traversal', isCorrect: false, misconceptionLabel: 'Confusing bottom-up deletion order (Postorder) with sorted order' },
      { key: 'D', text: 'Level-order traversal', isCorrect: false, misconceptionLabel: 'Assuming breadth-first levels are sorted left-to-right globally' },
    ],
    correctAnswer: 'B',
    explanation: 'Because left subtree < root < right subtree, Left -> Root -> Right (Inorder) visits all keys in ascending order.',
    difficulty: 'Intermediate',
    sourceCitation: 'CS301 Unit 3: Trees, Binary Search & BST Notes (Sample)',
    isDemo: true,
  });

  const qBST2 = await Question.create({
    subjectId: dsaSubject._id,
    conceptId: cBST._id,
    conceptName: 'Binary Search Trees',
    materialId: dsaMaterial._id,
    questionText: 'When deleting a node with two children from a BST, which node can safely replace it to preserve the BST invariant?',
    options: [
      { key: 'A', text: 'Any leaf node in the tree', isCorrect: false, misconceptionLabel: 'Ignoring BST ordering invariant during node replacement' },
      { key: 'B', text: 'The inorder successor (minimum in right subtree)', isCorrect: true, misconceptionLabel: '' },
      { key: 'C', text: 'The right child directly without adjustment', isCorrect: false, misconceptionLabel: 'Assuming direct child promotion preserves left/right subtree bounds' },
      { key: 'D', text: 'The root of the entire BST', isCorrect: false, misconceptionLabel: 'Confusing local subtree replacement with global root' },
    ],
    correctAnswer: 'B',
    explanation: 'The inorder successor is larger than everything in the left subtree and smaller than everything else in the right subtree.',
    difficulty: 'Intermediate',
    sourceCitation: 'CS301 Unit 3: Trees, Binary Search & BST Notes (Sample)',
    isDemo: true,
  });

  await Question.create({
    subjectId: dbmsSubject._id,
    conceptId: cBCNF._id,
    conceptName: 'Normalization (BCNF)',
    questionText: 'A relation R is in Boyce-Codd Normal Form (BCNF) if for every non-trivial functional dependency X -> Y:',
    options: [
      { key: 'A', text: 'Y is a prime attribute', isCorrect: false, misconceptionLabel: 'Confusing 3NF relaxation (prime attribute RHS) with stricter BCNF' },
      { key: 'B', text: 'X is a superkey', isCorrect: true, misconceptionLabel: '' },
      { key: 'C', text: 'X has no partial dependency', isCorrect: false, misconceptionLabel: 'Confusing 2NF partial dependency rule with BCNF' },
      { key: 'D', text: 'R has only one candidate key', isCorrect: false, misconceptionLabel: 'Assuming multiple candidate keys violate BCNF' },
    ],
    correctAnswer: 'B',
    explanation: 'BCNF requires that the determinant X of every non-trivial functional dependency X -> Y must be a superkey.',
    difficulty: 'Intermediate',
    isDemo: true,
  });

  // Sample TopicMastery (realistic BKT state)
  const masterySeed = [
    { subjectId: dsaSubject._id, conceptId: cDataStructures._id, conceptName: 'Data Structures', pL: 0.84, masteryPercentage: 84, attempts: 6, correctCount: 5 },
    { subjectId: dsaSubject._id, conceptId: cTrees._id, conceptName: 'Trees', pL: 0.68, masteryPercentage: 68, attempts: 5, correctCount: 3 },
    { subjectId: dsaSubject._id, conceptId: cBinaryTrees._id, conceptName: 'Binary Trees', pL: 0.42, masteryPercentage: 42, attempts: 4, correctCount: 1 },
    { subjectId: dsaSubject._id, conceptId: cBinarySearch._id, conceptName: 'Binary Search', pL: 0.48, masteryPercentage: 48, attempts: 4, correctCount: 2 },
    { subjectId: dsaSubject._id, conceptId: cBST._id, conceptName: 'Binary Search Trees', pL: 0.31, masteryPercentage: 31, attempts: 4, correctCount: 1 },
    { subjectId: dsaSubject._id, conceptId: cAVL._id, conceptName: 'Balanced Trees (AVL)', pL: 0.28, masteryPercentage: 28, attempts: 2, correctCount: 0 },
    { subjectId: dbmsSubject._id, conceptId: cRelAlgebra._id, conceptName: 'Relational Algebra', pL: 0.76, masteryPercentage: 76, attempts: 4, correctCount: 3 },
    { subjectId: dbmsSubject._id, conceptId: cFuncDep._id, conceptName: 'Functional Dependencies', pL: 0.52, masteryPercentage: 52, attempts: 3, correctCount: 1 },
    { subjectId: dbmsSubject._id, conceptId: cBCNF._id, conceptName: 'Normalization (BCNF)', pL: 0.39, masteryPercentage: 39, attempts: 3, correctCount: 1 },
  ];

  for (const m of masterySeed) {
    await TopicMastery.create({
      userId: student._id,
      ...m,
      history: [
        { masteryPercentage: Math.max(20, m.masteryPercentage - 12), isCorrect: false, confidence: 3, timestamp: new Date(Date.now() - 4 * 86400000) },
        { masteryPercentage: m.masteryPercentage, isCorrect: m.masteryPercentage > 55, confidence: 4, timestamp: new Date(Date.now() - 86400000) },
      ],
      isDemo: true,
    });
  }

  // Sample Misconceptions
  await Misconception.create([
    {
      userId: student._id,
      subjectId: dsaSubject._id,
      conceptId: cBinarySearch._id,
      conceptName: 'Binary Search',
      questionId: qBinarySearch._id,
      selectedAnswer: 'A',
      correctAnswer: 'B',
      misconceptionLabel: 'Confusing linear search with binary search',
      confidenceLevel: 4,
      repeatCount: 2,
      priorityScore: 6.0,
      status: 'active',
      isDemo: true,
    },
    {
      userId: student._id,
      subjectId: dsaSubject._id,
      conceptId: cBST._id,
      conceptName: 'Binary Search Trees',
      questionId: qBST1._id,
      selectedAnswer: 'A',
      correctAnswer: 'B',
      misconceptionLabel: 'Assuming root-first traversal preserves BST sorted order',
      confidenceLevel: 4,
      repeatCount: 2,
      priorityScore: 6.0,
      status: 'active',
      isDemo: true,
    },
    {
      userId: student._id,
      subjectId: dbmsSubject._id,
      conceptId: cBCNF._id,
      conceptName: 'Normalization (BCNF)',
      selectedAnswer: 'A',
      correctAnswer: 'B',
      misconceptionLabel: 'Confusing 3NF relaxation (prime attribute RHS) with stricter BCNF',
      confidenceLevel: 3,
      repeatCount: 1,
      priorityScore: 2.25,
      status: 'active',
      isDemo: true,
    },
  ]);

  // Sample Quiz Attempts (for Weekly Performance & Recent Quiz cards)
  const attempt1 = await QuizAttempt.create({
    userId: student._id,
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    conceptId: cBinarySearch._id,
    topicName: 'Binary Search',
    mode: 'topic',
    difficulty: 'Beginner',
    questionIds: [qBinarySearch._id],
    totalQuestions: 4,
    answeredCount: 4,
    correctCount: 2,
    scorePercentage: 50,
    status: 'completed',
    generationSource: 'demo-seed',
    completedAt: new Date(Date.now() - 3 * 86400000),
    isDemo: true,
  });

  await QuizAttempt.create({
    userId: student._id,
    subjectId: dsaSubject._id,
    subjectName: dsaSubject.name,
    conceptId: cBST._id,
    topicName: 'Binary Search Trees',
    mode: 'topic',
    difficulty: 'Intermediate',
    questionIds: [qBST1._id, qBST2._id],
    totalQuestions: 4,
    answeredCount: 4,
    correctCount: 1,
    scorePercentage: 25,
    status: 'completed',
    generationSource: 'demo-seed',
    completedAt: new Date(Date.now() - 86400000),
    isDemo: true,
  });

  await StudentAnswer.create({
    userId: student._id,
    quizAttemptId: attempt1._id,
    questionId: qBinarySearch._id,
    conceptId: cBinarySearch._id,
    selectedAnswer: 'A',
    correctAnswer: 'B',
    isCorrect: false,
    confidenceLevel: 4,
    misconceptionLabel: 'Confusing linear search with binary search',
    masteryBefore: 54,
    masteryAfter: 48,
    isDemo: true,
  });

  // Sample Teacher Approval Queue
  await TeacherApproval.create([
    {
      itemType: 'misconception_mapping',
      subjectName: 'Data Structures & Algorithms',
      conceptName: 'Binary Search',
      questionText: qBinarySearch.questionText,
      incorrectOption: 'A. O(n)',
      proposedMisconception: 'Confusing linear search with binary search',
      status: 'pending',
      isDemo: true,
    },
    {
      itemType: 'misconception_mapping',
      subjectName: 'Data Structures & Algorithms',
      conceptName: 'Binary Search Trees',
      questionText: qBST1.questionText,
      incorrectOption: 'A. Preorder traversal',
      proposedMisconception: 'Assuming root-first traversal preserves BST sorted order',
      status: 'pending',
      isDemo: true,
    },
    {
      itemType: 'ai_explanation',
      subjectName: 'Database Management Systems',
      conceptName: 'Normalization (BCNF)',
      explanationSnippet: 'BCNF requires every non-trivial FD determinant X to be a superkey, unlike 3NF which permits prime attributes on the RHS.',
      status: 'approved',
      reviewedBy: teacher._id,
      reviewerNotes: 'Verified against CS304 syllabus.',
      isDemo: true,
    },
  ]);

  // Generate adaptive study plan from actual seeded mastery & graph
  await generateOrAdaptStudyPlan(student._id, 'Initial adaptive plan from diagnostic & mastery baseline');

  return {
    alreadySeeded: false,
    studentEmail: student.email,
    teacherEmail: teacher.email,
  };
}

module.exports = {
  seedDemoData,
};
