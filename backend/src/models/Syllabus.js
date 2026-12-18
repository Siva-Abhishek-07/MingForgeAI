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
    headline: { type: String, required: true },
    intuition: { type: String, required: true },
    coreExplanation: { type: String, required: true },
    textbookExplanation: { type: String, default: '' },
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
    extractedText: { type: String, default: '' },
    selectedTextbookTitle: { type: String, default: '' },
    textbooks: [textbookSchema],
    topics: [syllabusTopicSchema],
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
