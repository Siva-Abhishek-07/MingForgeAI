const mongoose = require('mongoose');

const extractedQuestionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    questionNumber: { type: String, default: '' },
    sectionName: { type: String, default: '' },
    mainQuestion: { type: String, required: true, trim: true },
    subquestions: [{ type: String }],
    orGroupId: { type: String, default: '' },
    isOrChoice: { type: Boolean, default: false },
    marks: { type: Number, default: null },
    marksUncertain: { type: Boolean, default: false },
    category: {
      type: String,
      enum: ['2_mark', 'essay', 'uncertain'],
      default: 'uncertain',
    },
    explicitUnit: { type: String, default: '' },
    pageNumber: { type: Number, default: 1 },
    mappedUnit: { type: String, default: '' },
    mappedTopics: [{ type: String }],
    mappedSubtopics: [{ type: String }],
    mappingConfidence: { type: Number, default: 0 },
    mappingStatus: {
      type: String,
      enum: ['mapped', 'needs_review'],
      default: 'needs_review',
    },
    bookmarked: { type: Boolean, default: false },
    prepared: { type: Boolean, default: false },
    generatedAnswer: {
      textbookTitle: { type: String, default: '' },
      groundingMode: { type: String, default: 'ai-assisted-bibliographic' },
      citations: [
        {
          chapterTitle: { type: String, default: '' },
          pageNumber: { type: Number, default: 1 },
          excerpt: { type: String, default: '' },
        },
      ],
      introduction: { type: String, default: '' },
      definition: { type: String, default: '' },
      detailedExplanation: { type: String, default: '' },
      keyPoints: [{ type: String }],
      example: { type: String, default: '' },
      advantagesDisadvantages: { type: String, default: '' },
      conclusion: { type: String, default: '' },
      mermaidCode: { type: String, default: '' },
      sourceNote: { type: String, default: '' },
      generatedAt: { type: Date },
    },
  },
  { _id: false }
);

const previousPaperSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    syllabusId: { type: mongoose.Schema.Types.ObjectId, ref: 'Syllabus', index: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', index: true },
    subjectName: { type: String, required: true, trim: true },
    subjectCode: { type: String, default: '', trim: true },
    title: { type: String, required: true, trim: true },
    fileName: { type: String, required: true },
    fileSize: { type: Number, default: 0 },
    examYear: { type: String, default: '', trim: true },
    semester: { type: String, default: '', trim: true },
    examType: { type: String, default: 'Semester-End Examination', trim: true },
    extractionMethod: { type: String, enum: ['pdf-text', 'ocr-gemini'], default: 'pdf-text' },
    isScanned: { type: Boolean, default: false },
    extractionStatus: {
      type: String,
      enum: ['completed', 'needs_review', 'failed'],
      default: 'completed',
    },
    extractionSource: { type: String, enum: ['gemini', 'heuristic-fallback'], default: 'gemini' },
    extractedText: { type: String, default: '' },
    questions: [extractedQuestionSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model('PreviousPaper', previousPaperSchema);
