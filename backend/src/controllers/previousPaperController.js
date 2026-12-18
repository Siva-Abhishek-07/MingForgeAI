const PreviousPaper = require('../models/PreviousPaper');
const Syllabus = require('../models/Syllabus');
const Subject = require('../models/Subject');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const {
  classifyMarks,
  extractQuestionsFromPaper,
  mapQuestionsToSyllabus,
  analyzePapersAndQuestions,
  generateQuestionAnswer,
  generateExamPractice,
} = require('../services/previousPaperService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

async function uploadPreviousPapers(req, res, next) {
  try {
    const files = req.files && req.files.length > 0 ? req.files : req.file ? [req.file] : [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'Please upload at least one question paper PDF.' });
    }

    const {
      subjectName = '',
      syllabusId = '',
      examYear = '',
      semester = '',
      examType = 'Semester-End Examination',
      title = '',
    } = req.body || {};

    let syllabus = null;
    if (syllabusId) {
      syllabus = await Syllabus.findOne({ _id: syllabusId, userId: req.user._id }).lean();
    } else if (subjectName.trim()) {
      const escaped = subjectName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      syllabus = await Syllabus.findOne({
        userId: req.user._id,
        subjectName: new RegExp(`^${escaped}$`, 'i'),
      }).lean();
    }

    const finalSubjectName = (subjectName || syllabus?.subjectName || 'General Course').trim();
    const escapedSub = finalSubjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let subject = await Subject.findOne({
      userId: req.user._id,
      name: new RegExp(`^${escapedSub}$`, 'i'),
    });
    if (!subject) {
      subject = await Subject.create({
        name: finalSubjectName,
        userId: req.user._id,
        examDate: req.user.examDate,
      });
    }

    const createdPapers = [];

    for (const file of files) {
      const { text, pages, isScanned, extractionMethod } = await extractTextFromPdfBuffer(file.buffer);
      if (!text || text.length < 10) {
        continue;
      }

      const extracted = await extractQuestionsFromPaper({
        text,
        pages,
        subjectName: finalSubjectName,
        examYear,
      });

      const mappedQuestions = mapQuestionsToSyllabus({
        questions: extracted.questions,
        syllabus,
      });

      const hasUncertain = mappedQuestions.some(
        (q) => q.marksUncertain || q.mappingStatus === 'needs_review'
      );

      const paper = await PreviousPaper.create({
        userId: req.user._id,
        syllabusId: syllabus?._id,
        subjectId: subject._id,
        subjectName: finalSubjectName,
        subjectCode: extracted.subjectCode || syllabus?.metadata?.subjectCode || '',
        title: title ? title.trim() : file.originalname.replace(/\.pdf$/i, ''),
        fileName: file.originalname,
        fileSize: file.size,
        examYear: String(examYear || '').trim(),
        semester: String(semester || '').trim(),
        examType: String(examType || 'Semester-End Examination').trim(),
        extractionMethod: extractionMethod || 'pdf-text',
        isScanned: Boolean(isScanned),
        extractionStatus: hasUncertain ? 'needs_review' : 'completed',
        extractionSource: extracted.source,
        extractedText: text.slice(0, 30000),
        questions: mappedQuestions,
      });

      createdPapers.push(paper);
    }

    if (createdPapers.length === 0) {
      return res.status(400).json({ error: 'Could not extract readable text from the uploaded PDF(s).' });
    }

    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    res.status(201).json({ papers: createdPapers });
  } catch (err) {
    next(err);
  }
}

async function getPreviousPapersDashboard(req, res, next) {
  try {
    const { syllabusId, topic, subtopic, unit } = req.query || {};
    const paperFilter = { userId: req.user._id };

    const [allPapers, syllabi] = await Promise.all([
      PreviousPaper.find(paperFilter)
        .select('-extractedText')
        .sort({ createdAt: -1 })
        .lean(),
      Syllabus.find({ userId: req.user._id })
        .select('subjectName metadata units topics textbooks selectedTextbookTitle')
        .lean(),
    ]);

    let papers = allPapers;
    if (syllabusId) {
      const targetSyl = syllabi.find((s) => String(s._id) === String(syllabusId));
      papers = allPapers.filter(
        (p) =>
          String(p.syllabusId || '') === String(syllabusId) ||
          (targetSyl && p.subjectName?.toLowerCase() === targetSyl.subjectName?.toLowerCase())
      );
    }

    const analysis = analyzePapersAndQuestions(papers, syllabi);

    // Flatten questions enriched with paper metadata + importance/repetition group info
    let questions = [];
    for (const paper of papers) {
      for (const q of paper.questions || []) {
        const grp = analysis.groupSummaryMap.get(`${String(paper._id)}:${q.id}`);
        questions.push({
          ...q,
          paperId: String(paper._id),
          paperTitle: paper.title,
          fileName: paper.fileName,
          subjectName: paper.subjectName,
          subjectCode: paper.subjectCode,
          examYear: paper.examYear || 'Unknown',
          semester: paper.semester,
          examType: paper.examType,
          syllabusId: paper.syllabusId ? String(paper.syllabusId) : null,
          occurrences: grp?.occurrences || 1,
          yearsAsked: grp?.years || (paper.examYear ? [paper.examYear] : []),
          importanceCategory: grp?.importanceCategory || 'Less Frequently Asked',
          importanceReason: grp?.reasoning || 'Appeared once in uploaded papers.',
          similarityGroupId: grp?.groupId || null,
        });
      }
    }

    // Optional topic / subtopic / unit scoping for Syllabus Explorer
    if (topic || subtopic || unit) {
      const topicNeedle = String(topic || '').trim().toLowerCase();
      const subNeedle = String(subtopic || '').trim().toLowerCase();
      const unitNeedle = String(unit || '').trim().toLowerCase();
      const keywords = `${topicNeedle} ${subNeedle}`
        .replace(/[^a-z0-9+]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

      questions = questions.filter((q) => {
        const qText = `${q.mainQuestion} ${(q.mappedTopics || []).join(' ')} ${(q.mappedSubtopics || []).join(' ')}`.toLowerCase();
        const qUnit = String(q.mappedUnit || q.explicitUnit || '').toLowerCase();
        if (subNeedle && qText.includes(subNeedle)) return true;
        if (topicNeedle && (q.mappedTopics || []).some((t) => t.toLowerCase().includes(topicNeedle) || topicNeedle.includes(t.toLowerCase()))) {
          return true;
        }
        if (unitNeedle && qUnit.includes(unitNeedle)) return true;
        if (keywords.length > 0 && keywords.some((kw) => qText.includes(kw))) return true;
        return false;
      });
    }

    res.json({
      papers,
      questions,
      repeatedGroups: analysis.repeatedGroups,
      analytics: analysis.analytics,
      syllabi: syllabi.map((s) => ({
        _id: s._id,
        subjectName: s.subjectName,
        subjectCode: s.metadata?.subjectCode || '',
        selectedTextbookTitle: s.selectedTextbookTitle,
        textbooks: s.textbooks || [],
        units: (s.units || []).map((u) => ({
          id: u.id,
          unitNumber: u.unitNumber,
          unitTitle: u.unitTitle,
          topics: (u.topics || []).map((t) => ({ id: t.id, title: t.title })),
        })),
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function updateQuestion(req, res, next) {
  try {
    const paper = await PreviousPaper.findOne({ _id: req.params.paperId, userId: req.user._id });
    if (!paper) return res.status(404).json({ error: 'Question paper not found.' });

    const q = paper.questions.find((item) => item.id === req.params.questionId);
    if (!q) return res.status(404).json({ error: 'Question not found.' });

    const { marks, mappedUnit, mappedTopics, mappedSubtopics, bookmarked, prepared } = req.body || {};

    if (marks !== undefined) {
      const classified = classifyMarks(marks);
      q.marks = classified.marks;
      q.marksUncertain = classified.marksUncertain;
      q.category = classified.category;
    }
    if (typeof mappedUnit === 'string') {
      q.mappedUnit = mappedUnit.trim();
      q.mappingStatus = q.mappedUnit ? 'mapped' : 'needs_review';
      if (q.mappedUnit) q.mappingConfidence = Math.max(q.mappingConfidence || 0, 0.95);
    }
    if (Array.isArray(mappedTopics)) q.mappedTopics = mappedTopics.map(String);
    if (Array.isArray(mappedSubtopics)) q.mappedSubtopics = mappedSubtopics.map(String);
    if (typeof bookmarked === 'boolean') q.bookmarked = bookmarked;
    if (typeof prepared === 'boolean') q.prepared = prepared;

    await paper.save();
    if (prepared) {
      await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    }

    res.json({ question: q });
  } catch (err) {
    next(err);
  }
}

async function deletePreviousPaper(req, res, next) {
  try {
    const deleted = await PreviousPaper.findOneAndDelete({
      _id: req.params.paperId,
      userId: req.user._id,
    });
    if (!deleted) return res.status(404).json({ error: 'Question paper not found.' });
    res.json({ message: 'Question paper deleted.' });
  } catch (err) {
    next(err);
  }
}

async function generateAnswerForQuestion(req, res, next) {
  try {
    const paper = await PreviousPaper.findOne({ _id: req.params.paperId, userId: req.user._id });
    if (!paper) return res.status(404).json({ error: 'Question paper not found.' });

    const q = paper.questions.find((item) => item.id === req.params.questionId);
    if (!q) return res.status(404).json({ error: 'Question not found.' });

    const { textbookTitle, forceRegenerate = false } = req.body || {};

    if (!forceRegenerate && q.generatedAnswer?.definition && (!textbookTitle || q.generatedAnswer.textbookTitle === textbookTitle)) {
      return res.json({ answer: q.generatedAnswer, cached: true });
    }

    const syllabus = paper.syllabusId
      ? await Syllabus.findOne({ _id: paper.syllabusId, userId: req.user._id }).lean()
      : await Syllabus.findOne({
          userId: req.user._id,
          subjectName: new RegExp(`^${paper.subjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        }).lean();

    const answer = await generateQuestionAnswer({
      question: q,
      paper,
      syllabus,
      textbookTitle,
    });

    q.generatedAnswer = answer;
    await paper.save();
    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);

    res.json({ answer, cached: false });
  } catch (err) {
    next(err);
  }
}

async function runPracticeSession(req, res, next) {
  try {
    const {
      subjectName = '',
      unitFilter = '',
      category = 'all',
      count = 5,
      mode = 'previous_papers',
    } = req.body || {};

    const [papers, syllabus] = await Promise.all([
      PreviousPaper.find({ userId: req.user._id }).select('-extractedText').lean(),
      subjectName
        ? Syllabus.findOne({
            userId: req.user._id,
            subjectName: new RegExp(`^${subjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
          }).lean()
        : Syllabus.findOne({ userId: req.user._id }).lean(),
    ]);

    const result = await generateExamPractice({
      papers,
      syllabus,
      subjectName,
      unitFilter,
      category,
      count,
      mode,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadPreviousPapers,
  getPreviousPapersDashboard,
  updateQuestion,
  deletePreviousPaper,
  generateAnswerForQuestion,
  runPracticeSession,
};
