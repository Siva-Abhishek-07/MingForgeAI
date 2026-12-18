const mongoose = require('mongoose');

const textbookSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    author: { type: String, default: '', trim: true },
    publisher: { type: String, default: '', trim: true },
    edition: { type: String, default: '', trim: true },
    category: { type: String, enum: ['textbook', 'reference'], default: 'textbook' },
    isRecommended: { type: Boolean, default: false },
    recommendationReason: { type: String, default: '' },
    onlineSource: {
      fetchedFrom: { type: String, default: '' },
      sourceUrl: { type: String, default: '' },
      coverUrl: { type: String, default: '' },
      summary: { type: String, default: '' },
      topics: [{ type: String }],
    },
  },
  { _id: false }
);

const syllabusSubtopicSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    isSelected: { type: Boolean, default: false },
    source: { type: String, enum: ['pdf', 'inferred', 'custom'], default: 'pdf' },
  },
  { _id: false }
);

const syllabusUnitTopicSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    isSelected: { type: Boolean, default: false },
    subtopics: [syllabusSubtopicSchema],
  },
  { _id: false }
);

const syllabusUnitSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    unitNumber: { type: String, default: '' },
    unitTitle: { type: String, required: true, trim: true },
    teachingHours: { type: String, default: '' },
    pageNumber: { type: Number, default: 1 },
    topics: [syllabusUnitTopicSchema],
  },
  { _id: false }
);

const uploadedTextbookSchema = new mongoose.Schema(
  {
    bookTitle: { type: String, required: true, trim: true },
    fileName: { type: String, required: true },
    totalPages: { type: Number, default: 1 },
    uploadedAt: { type: Date, default: Date.now },
    chapters: [
      {
        title: { type: String, default: '' },
        startPage: { type: Number, default: 1 },
        endPage: { type: Number, default: 1 },
      },
    ],
    chunks: [
      {
        chapterTitle: { type: String, default: '' },
        pageNumber: { type: Number, default: 1 },
        text: { type: String, default: '' },
      },
    ],
    mappings: [
      {
        subtopicId: { type: String, required: true },
        chapterTitle: { type: String, default: '' },
        pageNumbers: [{ type: Number }],
        score: { type: Number, default: 0 },
      },
    ],
  },
  { _id: false }
);

const learningProgressSchema = new mongoose.Schema(
  {
    subtopicId: { type: String, required: true },
    completed: { type: Boolean, default: false },
    bookmarked: { type: Boolean, default: false },
    lastAnimationScene: { type: Number, default: 0 },
    savedNote: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const syllabusTopicSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    unitLabel: { type: String, default: '' },
    title: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
    source: { type: String, enum: ['pdf'], default: 'pdf' },
    isSelected: { type: Boolean, default: false },
  },
  { _id: false }
);

const inferredSubtopicItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
    source: { type: String, enum: ['inferred', 'custom'], default: 'inferred' },
  },
  { _id: false }
);

const inferredSubtopicsCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true },
    topicId: { type: String, required: true },
    textbookTitle: { type: String, required: true },
    subtopics: [inferredSubtopicItemSchema],
    source: { type: String, enum: ['gemini', 'fallback'], default: 'gemini' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const explanationCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true },
    topicId: { type: String, required: true },
    subtopicTitle: { type: String, required: true },
    textbookTitle: { type: String, required: true },
    language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced', 'Comprehensive'], default: 'Comprehensive' },
    headline: { type: String, required: true },
    intuition: { type: String, required: true },
    coreExplanation: { type: String, required: true },
    textbookExplanation: { type: String, default: '' },
    topicIntroduction: {
      whatIsIt: { type: String, default: '' },
      whyLearnIt: { type: String, default: '' },
      problemSolved: { type: String, default: '' },
    },
    prerequisites: [{ term: { type: String }, explanation: { type: String } }],
    simpleExplanation: { type: String, default: '' },
    realLifeAnalogy: { type: String, default: '' },
    detailedWorking: [{ type: String }],
    practicalExamples: [
      {
        title: { type: String },
        input: { type: String },
        steps: [{ type: String }],
        result: { type: String },
      },
    ],
    diagramExplanation: { type: String, default: '' },
    technicalDiagram: { type: mongoose.Schema.Types.Mixed, default: null },
    verificationBadge: { type: mongoose.Schema.Types.Mixed, default: null },
    learningObjectives: [{ type: String }],
    basicConcepts: [{ name: { type: String }, explanation: { type: String } }],
    subtopicsCovered: [{ title: { type: String }, explanation: { type: String } }],
    formulasAndDerivations: [{ name: { type: String }, formula: { type: String }, explanation: { type: String } }],
    comparisonTables: [{ title: { type: String }, headers: [{ type: String }], rows: [[{ type: String }]] }],
    originalDiagrams: { type: mongoose.Schema.Types.Mixed, default: [] },
    multipleTextbookSources: [
      {
        bookTitle: { type: String },
        edition: { type: String },
        chapterTitle: { type: String },
        pageNumbers: [{ type: Number }],
      },
    ],
    examDiagram: {
      hasExamDiagram: { type: Boolean, default: false },
      title: { type: String, default: '' },
      diagramKind: { type: String, default: 'labelled_diagram' },
      elements: [
        {
          id: { type: String },
          shape: { type: String, default: 'rect' },
          label: { type: String },
          sublabel: { type: String, default: '' },
          callout: { type: String, default: '' },
        },
      ],
      connections: [
        {
          from: { type: String },
          to: { type: String },
          label: { type: String, default: '' },
          style: { type: String, default: 'arrow' },
        },
      ],
      labelingChecklist: [{ type: String }],
      drawingSteps: [{ type: String }],
    },
    terminology: [{ term: { type: String }, definition: { type: String } }],
    advantages: [{ type: String }],
    disadvantages: [{ type: String }],
    applications: [{ type: String }],
    commonMistakes: [{ mistake: { type: String }, correction: { type: String } }],
    examPreparation: {
      definitions: [{ type: String }],
      shortQuestions: [{ type: String }],
      longQuestions: [{ type: String }],
      rememberPoints: [{ type: String }],
    },
    quickRevision: [{ type: String }],
    checkYourUnderstanding: [
      {
        type: { type: String, default: 'conceptual' },
        question: { type: String },
        answer: { type: String },
        solutionSteps: [{ type: String }],
        explanation: { type: String },
      },
    ],
    sourceAttribution: {
      syllabusDerived: { type: String, default: '' },
      textbookDerived: { type: String, default: '' },
      aiSupplementary: { type: String, default: '' },
    },
    keyPoints: [{ type: String }],
    formulaOrExample: { type: String, default: '' },
    commonMistake: { type: String, default: '' },
    examTip: { type: String, default: '' },
    diagram: {
      hasDiagram: { type: Boolean, default: false },
      title: { type: String, default: '' },
      caption: { type: String, default: '' },
      type: { type: String, default: 'flowchart' },
      svgMarkup: { type: String, default: '' },
      nodes: [
        {
          id: { type: String },
          label: { type: String },
          sublabel: { type: String, default: '' },
        },
      ],
      edges: [
        {
          from: { type: String },
          to: { type: String },
          label: { type: String, default: '' },
        },
      ],
    },
    handwrittenNotes: {
      title: { type: String, default: '' },
      marginNote: { type: String, default: '' },
      bullets: [{ type: String }],
      diagramSketchNote: { type: String, default: '' },
    },
    quickCheckQuestion: {
      question: { type: String, default: '' },
      answer: { type: String, default: '' },
      reason: { type: String, default: '' },
    },
    source: { type: String, enum: ['gemini', 'fallback'], default: 'gemini' },
    hitCount: { type: Number, default: 1 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const subtopicActionCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true },
    topicId: { type: String, required: true },
    subtopicTitle: { type: String, required: true },
    actionType: { type: String, enum: ['quiz', 'flashcards', 'mindmap', 'animation'], required: true },
    textbookTitle: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    source: { type: String, default: 'gemini' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const textbookPreviewCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true },
    textbookTitle: { type: String, required: true },
    summary: { type: String, default: '' },
    strengths: [{ type: String }],
    bestFor: { type: String, default: '' },
    chaptersCovered: [{ type: String }],
    sampleStudyTip: { type: String, default: '' },
    source: { type: String, default: 'gemini' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const syllabusSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', index: true },
    subjectName: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    rawFileName: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    extractionMethod: { type: String, enum: ['pdf-text', 'ocr-gemini'], default: 'pdf-text' },
    isScanned: { type: Boolean, default: false },
    extractedText: { type: String, default: '' },
    metadata: {
      university: { type: String, default: '' },
      regulation: { type: String, default: '' },
      branch: { type: String, default: '' },
      yearSemester: { type: String, default: '' },
      subjectName: { type: String, default: '' },
      subjectCode: { type: String, default: '' },
      credits: { type: String, default: '' },
      courseObjectives: [{ type: String }],
      courseOutcomes: [{ type: String }],
    },
    eResources: [
      {
        title: { type: String, default: '' },
        url: { type: String, default: '' },
      },
    ],
    selectedTextbookTitle: { type: String, default: '' },
    textbooks: [textbookSchema],
    units: [syllabusUnitSchema],
    topics: [syllabusTopicSchema],
    uploadedTextbooks: [uploadedTextbookSchema],
    learningProgress: [learningProgressSchema],
    inferredSubtopicsCache: [inferredSubtopicsCacheSchema],
    explanationCache: [explanationCacheSchema],
    subtopicActionsCache: [subtopicActionCacheSchema],
    textbookPreviewsCache: [textbookPreviewCacheSchema],
    shortNotesCache: [
      {
        cacheKey: { type: String, required: true },
        topicId: { type: String, required: true },
        subtopicTitle: { type: String, required: true },
        sourceBook: { type: String, default: '' },
        language: { type: String, enum: ['English', 'Telugu', 'Hindi'], default: 'English' },
        title: { type: String, default: '' },
        summaryLine: { type: String, default: '' },
        bulletNotes: [
          {
            tag: { type: String, default: 'KEY' },
            text: { type: String, default: '' },
          },
        ],
        formulas: [
          {
            label: { type: String, default: '' },
            expression: { type: String, default: '' },
            meaning: { type: String, default: '' },
          },
        ],
        diagrams: [
          {
            title: { type: String, default: '' },
            type: { type: String, default: 'flowchart' },
            mermaidCode: { type: String, default: '' },
          },
        ],
        quickMemoryTrick: { type: String, default: '' },
        pageStyleHint: { type: String, enum: ['ruled-paper', 'dot-grid'], default: 'ruled-paper' },
        source: { type: String, default: 'gemini' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    aiExtractionSource: { type: String, enum: ['gemini', 'heuristic-fallback'], default: 'gemini' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Syllabus', syllabusSchema);
