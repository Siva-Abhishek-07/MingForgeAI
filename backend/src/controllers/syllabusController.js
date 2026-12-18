const Syllabus = require('../models/Syllabus');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const {
  parseSyllabusWithAI,
  inferSubtopicsForTopic,
  generateStudentFriendlyExplanation,
} = require('../services/syllabusService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

async function uploadSyllabus(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a valid Syllabus PDF file.' });
    }

    const fallbackSubject = (req.body?.subjectName || '').trim();
    const customTitle = (req.body?.title || '').trim();

    const { text } = await extractTextFromPdfBuffer(req.file.buffer);
    if (!text || text.length < 10) {
      return res.status(400).json({ error: 'Could not extract readable text from this PDF.' });
    }

    const parsed = await parseSyllabusWithAI(text, fallbackSubject);
    const finalSubjectName = fallbackSubject || parsed.subjectName || 'General Course';

    const escapedSubject = finalSubjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let subject = await Subject.findOne({
      userId: req.user._id,
      name: new RegExp(`^${escapedSubject}$`, 'i'),
    });
    if (!subject) {
      subject = await Subject.create({
        name: finalSubjectName,
        userId: req.user._id,
        examDate: req.user.examDate,
      });
    }

    // Sync extracted syllabus topics into Concept nodes so Mind Maps, Quizzes, Flashcards & Planner can use them
    for (const topic of parsed.topics) {
      const slug = String(topic.title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!slug) continue;
      await Concept.findOneAndUpdate(
        { subjectId: subject._id, slug },
        {
          $setOnInsert: {
            subjectId: subject._id,
            subjectName: subject.name,
            name: topic.title,
            slug,
            examWeight: 0.75,
            estimatedHours: 1.5,
            level: 1,
          },
        },
        { upsert: true, new: true }
      );
    }

    const syllabus = await Syllabus.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      title: customTitle || `${subject.name} Syllabus`,
      rawFileName: req.file.originalname,
      fileSize: req.file.size,
      extractedText: text.slice(0, 40000),
      textbooks: parsed.textbooks,
      topics: parsed.topics,
      aiExtractionSource: parsed.source,
    });

    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);

    res.status(201).json({ syllabus });
  } catch (err) {
    next(err);
  }
}

async function listSyllabi(req, res, next) {
  try {
    const syllabi = await Syllabus.find({ userId: req.user._id })
      .select('-extractedText')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ syllabi });
  } catch (err) {
    next(err);
  }
}

async function getSyllabusById(req, res, next) {
  try {
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id })
      .select('-extractedText')
      .lean();
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }
    res.json({ syllabus });
  } catch (err) {
    next(err);
  }
}

async function deleteSyllabus(req, res, next) {
  try {
    const deleted = await Syllabus.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!deleted) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }
    res.json({ message: 'Syllabus deleted.' });
  } catch (err) {
    next(err);
  }
}

async function getOrInferSubtopics(req, res, next) {
  try {
    const { topicId, textbookTitle } = req.body || {};
    if (!topicId) {
      return res.status(400).json({ error: 'topicId is required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = syllabus.topics.find((t) => t.id === topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const recommendedBook =
      syllabus.textbooks.find((b) => b.isRecommended)?.title ||
      syllabus.textbooks[0]?.title ||
      'Standard Curriculum / General Syllabus Mode';

    const result = await inferSubtopicsForTopic({
      syllabus,
      topic,
      textbookTitle: textbookTitle || recommendedBook,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function explainSubtopic(req, res, next) {
  try {
    const { topicId, subtopicTitle, textbookTitle, language = 'English' } = req.body || {};
    if (!topicId || !subtopicTitle) {
      return res.status(400).json({ error: 'topicId and subtopicTitle are required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = syllabus.topics.find((t) => t.id === topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const recommendedBook =
      syllabus.textbooks.find((b) => b.isRecommended)?.title ||
      syllabus.textbooks[0]?.title ||
      'Standard Curriculum / General Syllabus Mode';

    const result = await generateStudentFriendlyExplanation({
      syllabus,
      topic,
      subtopicTitle: String(subtopicTitle).trim(),
      textbookTitle: textbookTitle || recommendedBook,
      language,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadSyllabus,
  listSyllabi,
  getSyllabusById,
  deleteSyllabus,
  getOrInferSubtopics,
  explainSubtopic,
};
