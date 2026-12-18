const Syllabus = require('../models/Syllabus');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');
const TopicMastery = require('../models/TopicMastery');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const {
  paginateItems,
  parseSyllabusWithAI,
  inferSubtopicsForTopic,
  generateStudentFriendlyExplanation,
  generateCheckUnderstandingQuestions,
  getOrGenerateSubtopicAction,
  getOrGenerateTextbookPreview,
  getOrGenerateShortNotes,
  makeCacheKey,
} = require('../services/syllabusService');
const { updateBktMastery } = require('../services/bktService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');
const { indexUploadedTextbookPdf } = require('../services/syllabusLibraryService');

function findSyllabusTopicById(syllabus, topicId) {
  const direct = (syllabus.topics || []).find((t) => t.id === topicId);
  if (direct) return direct;
  for (const u of syllabus.units || []) {
    const found = (u.topics || []).find((t) => t.id === topicId);
    if (found) return found;
  }
  return null;
}

async function uploadSyllabus(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a valid Syllabus PDF file.' });
    }

    const fallbackSubject = (req.body?.subjectName || '').trim();
    const customTitle = (req.body?.title || '').trim();

    const { text, pages, isScanned, extractionMethod } = await extractTextFromPdfBuffer(req.file.buffer);
    if (!text || text.length < 10) {
      return res.status(400).json({ error: 'Could not extract readable text from this PDF.' });
    }

    const parsed = await parseSyllabusWithAI(text, fallbackSubject, pages);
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

    const recommendedBook =
      parsed.textbooks?.find((b) => b.isRecommended)?.title ||
      parsed.textbooks?.[0]?.title ||
      'Standard Curriculum / General Syllabus Mode';

    const syllabus = await Syllabus.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      title: customTitle || `${subject.name} Syllabus`,
      rawFileName: req.file.originalname,
      fileSize: req.file.size,
      extractionMethod: extractionMethod || 'pdf-text',
      isScanned: Boolean(isScanned),
      extractedText: text.slice(0, 40000),
      metadata: parsed.metadata || { subjectName: subject.name },
      eResources: parsed.eResources || [],
      selectedTextbookTitle: recommendedBook,
      textbooks: parsed.textbooks,
      units: parsed.units || [],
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
    const { page, limit } = req.query;
    const paginationResult = paginateItems(syllabus.topics || [], page || 1, limit || (syllabus.topics?.length || 10));
    res.json({
      syllabus,
      paginatedTopics: paginationResult.items,
      pagination: {
        page: paginationResult.page,
        limit: paginationResult.limit,
        totalItems: paginationResult.totalItems,
        totalPages: paginationResult.totalPages,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function saveSelectedTopics(req, res, next) {
  try {
    const { selectedTopicIds, selectedTextbookTitle } = req.body || {};
    if (!Array.isArray(selectedTopicIds)) {
      return res.status(400).json({ error: 'selectedTopicIds array is required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const idSet = new Set(selectedTopicIds.map(String));
    syllabus.topics.forEach((t) => {
      t.isSelected = idSet.has(String(t.id));
    });
    if (selectedTextbookTitle && String(selectedTextbookTitle).trim()) {
      syllabus.selectedTextbookTitle = String(selectedTextbookTitle).trim();
    }
    await syllabus.save();

    const selectedTopics = syllabus.topics.filter((t) => t.isSelected);
    res.json({ syllabus, selectedTopics });
  } catch (err) {
    next(err);
  }
}

async function getSelectedTopics(req, res, next) {
  try {
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id })
      .select('-extractedText')
      .lean();
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }
    const selectedTopics = (syllabus.topics || []).filter((t) => t.isSelected);
    res.json({
      syllabus: {
        _id: syllabus._id,
        subjectName: syllabus.subjectName,
        title: syllabus.title,
        selectedTextbookTitle:
          syllabus.selectedTextbookTitle ||
          syllabus.textbooks?.find((b) => b.isRecommended)?.title ||
          'Standard Curriculum / General Syllabus Mode',
        textbooks: syllabus.textbooks || [],
      },
      selectedTopics,
    });
  } catch (err) {
    next(err);
  }
}

async function getPaginatedSubtopics(req, res, next) {
  try {
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = syllabus.topics.find((t) => t.id === req.params.topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const bookTitle =
      req.query.textbookTitle ||
      syllabus.selectedTextbookTitle ||
      syllabus.textbooks?.find((b) => b.isRecommended)?.title ||
      'Standard Curriculum / General Syllabus Mode';

    const result = await inferSubtopicsForTopic({
      syllabus,
      topic,
      textbookTitle: bookTitle,
    });

    const paginationResult = paginateItems(result.subtopics || [], req.query.page || 1, req.query.limit || 15);
    res.json({
      syllabusMeta: {
        _id: syllabus._id,
        subjectName: syllabus.subjectName,
        title: syllabus.title,
      },
      topic,
      textbookTitle: result.textbookTitle,
      subtopics: paginationResult.items,
      allSubtopics: result.subtopics,
      pagination: {
        page: paginationResult.page,
        limit: paginationResult.limit,
        totalItems: paginationResult.totalItems,
        totalPages: paginationResult.totalPages,
      },
      cached: result.cached,
      source: result.source,
    });
  } catch (err) {
    next(err);
  }
}

async function addCustomSubtopic(req, res, next) {
  try {
    const { title, textbookTitle } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Sub-topic title is required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = syllabus.topics.find((t) => t.id === req.params.topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const effectiveBook = String(
      textbookTitle ||
      syllabus.selectedTextbookTitle ||
      syllabus.textbooks?.find((b) => b.isRecommended)?.title ||
      'Standard Curriculum / General Syllabus Mode'
    ).trim();
    const cacheKey = makeCacheKey(syllabus._id, topic.id, effectiveBook);

    let cacheEntry = syllabus.inferredSubtopicsCache.find((c) => c.cacheKey === cacheKey);
    if (!cacheEntry) {
      await inferSubtopicsForTopic({ syllabus, topic, textbookTitle: effectiveBook });
      cacheEntry = syllabus.inferredSubtopicsCache.find((c) => c.cacheKey === cacheKey);
    }

    const cleanTitle = String(title).trim().slice(0, 120);
    const customId =
      cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36) + `-${Date.now().toString(36).slice(-4)}`;

    const newItem = {
      id: customId,
      title: cleanTitle,
      order: (cacheEntry?.subtopics?.length || 0) + 1,
      source: 'custom',
    };
    cacheEntry.subtopics.push(newItem);
    await syllabus.save();

    res.status(201).json({ subtopic: newItem, allSubtopics: cacheEntry.subtopics });
  } catch (err) {
    next(err);
  }
}

async function runSubtopicAction(req, res, next) {
  try {
    const { subtopicTitle, actionType, textbookTitle } = req.body || {};
    if (!subtopicTitle || !actionType) {
      return res.status(400).json({ error: 'subtopicTitle and actionType are required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = syllabus.topics.find((t) => t.id === req.params.topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const result = await getOrGenerateSubtopicAction({
      syllabus,
      topic,
      subtopicTitle: String(subtopicTitle).trim(),
      actionType,
      textbookTitle,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function recordSubtopicQuizAttempt(req, res, next) {
  try {
    const { isCorrect } = req.body || {};
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = (syllabus.topics || []).find((t) => t.id === req.params.topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    let concept = null;
    if (syllabus.subjectId) {
      const slug = String(topic.title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      concept = await Concept.findOne({ subjectId: syllabus.subjectId, slug }).lean();
    }

    let mastery = null;
    if (concept) {
      let existing = await TopicMastery.findOne({ userId: req.user._id, conceptId: concept._id });
      if (!existing) {
        existing = new TopicMastery({
          userId: req.user._id,
          conceptId: concept._id,
          subjectId: concept.subjectId,
          conceptName: concept.name,
        });
      }
      const bkt = updateBktMastery(existing.pKnow, Boolean(isCorrect));
      existing.pKnow = bkt.newPKnow;
      existing.masteryPercentage = bkt.masteryPercentage;
      existing.attemptsCount += 1;
      if (isCorrect) existing.correctCount += 1;
      existing.lastReviewedAt = new Date();
      existing.history.push({
        pKnow: existing.pKnow,
        masteryPercentage: existing.masteryPercentage,
        correct: Boolean(isCorrect),
        timestamp: new Date(),
      });
      await existing.save();
      mastery = existing;
    }

    const streak = await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    res.json({ mastery, streak });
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

    const topic = findSyllabusTopicById(syllabus, topicId);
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
    const { topicId, subtopicTitle, textbookTitle, language = 'English', level = 'Beginner' } = req.body || {};
    if (!topicId || !subtopicTitle) {
      return res.status(400).json({ error: 'topicId and subtopicTitle are required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = findSyllabusTopicById(syllabus, topicId);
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
      level,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function checkUnderstanding(req, res, next) {
  try {
    const { topicId, subtopicTitle, textbookTitle, language = 'English', level = 'Beginner', count = 5 } = req.body || {};
    if (!topicId || !subtopicTitle) {
      return res.status(400).json({ error: 'topicId and subtopicTitle are required.' });
    }
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }
    const topic = findSyllabusTopicById(syllabus, topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }
    const recommendedBook =
      syllabus.textbooks.find((b) => b.isRecommended)?.title ||
      syllabus.textbooks[0]?.title ||
      'Standard Curriculum / General Syllabus Mode';

    const result = await generateCheckUnderstandingQuestions({
      syllabus,
      topic,
      subtopicTitle: String(subtopicTitle).trim(),
      textbookTitle: textbookTitle || recommendedBook,
      language,
      level,
      count,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function previewTextbook(req, res, next) {
  try {
    const { textbookTitle } = req.body || {};
    if (!textbookTitle || !String(textbookTitle).trim()) {
      return res.status(400).json({ error: 'textbookTitle is required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const book = (syllabus.textbooks || []).find(
      (b) => b.title.toLowerCase() === String(textbookTitle).trim().toLowerCase()
    ) || { title: String(textbookTitle).trim(), category: 'textbook' };

    const result = await getOrGenerateTextbookPreview({ syllabus, book });
    res.json({ book, ...result });
  } catch (err) {
    next(err);
  }
}

async function generateShortNotes(req, res, next) {
  try {
    const { topicId, subtopicTitle, textbookTitle, language = 'English' } = req.body || {};
    if (!topicId || !subtopicTitle) {
      return res.status(400).json({ error: 'topicId and subtopicTitle are required.' });
    }

    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const topic = findSyllabusTopicById(syllabus, topicId);
    if (!topic) {
      return res.status(404).json({ error: 'Topic not found in this syllabus.' });
    }

    const result = await getOrGenerateShortNotes({
      syllabus,
      topic,
      subtopicTitle: String(subtopicTitle).trim(),
      textbookTitle,
      language,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function reviewSyllabus(req, res, next) {
  try {
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const { metadata, units, textbooks, eResources, title } = req.body || {};
    if (title && String(title).trim()) syllabus.title = String(title).trim();
    if (metadata && typeof metadata === 'object') {
      syllabus.metadata = { ...(syllabus.metadata?.toObject ? syllabus.metadata.toObject() : syllabus.metadata), ...metadata };
      if (metadata.subjectName) syllabus.subjectName = String(metadata.subjectName).trim();
    }
    if (Array.isArray(textbooks)) syllabus.textbooks = textbooks;
    if (Array.isArray(eResources)) syllabus.eResources = eResources;
    if (Array.isArray(units)) {
      syllabus.units = units;
      // Rebuild flattened topics for backward compatibility
      const flat = [];
      for (const u of units) {
        const unitLabel = [u.unitNumber, u.unitTitle].filter(Boolean).join(' – ') || 'Unit';
        for (const t of u.topics || []) {
          flat.push({
            id: t.id,
            unitLabel,
            title: t.title,
            order: flat.length + 1,
            source: 'pdf',
            isSelected: Boolean(t.isSelected),
          });
        }
      }
      syllabus.topics = flat;
    }

    await syllabus.save();
    res.json({ syllabus });
  } catch (err) {
    next(err);
  }
}

async function saveHierarchySelections(req, res, next) {
  try {
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const { units, selectedTextbookTitle } = req.body || {};
    if (Array.isArray(units)) {
      syllabus.units = units;
      const selectedTopicIds = new Set();
      for (const u of units) {
        for (const t of u.topics || []) {
          const anySubSelected = (t.subtopics || []).some((s) => s.isSelected);
          if (t.isSelected || anySubSelected) selectedTopicIds.add(String(t.id));
        }
      }
      (syllabus.topics || []).forEach((t) => {
        t.isSelected = selectedTopicIds.has(String(t.id));
      });
    }
    if (selectedTextbookTitle && String(selectedTextbookTitle).trim()) {
      syllabus.selectedTextbookTitle = String(selectedTextbookTitle).trim();
    }

    await syllabus.save();
    res.json({ syllabus });
  } catch (err) {
    next(err);
  }
}

async function uploadTextbookPdf(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a valid Textbook PDF file.' });
    }
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const bookTitle = (req.body?.bookTitle || syllabus.selectedTextbookTitle || req.file.originalname.replace(/\.pdf$/i, '')).trim();
    const summary = await indexUploadedTextbookPdf({
      syllabus,
      bookTitle,
      fileName: req.file.originalname,
      buffer: req.file.buffer,
    });

    res.status(201).json({ indexedTextbook: summary });
  } catch (err) {
    next(err);
  }
}

async function saveLearningProgress(req, res, next) {
  try {
    const { subtopicId, completed, savedNote, bookmarked, lastAnimationScene } = req.body || {};
    if (!subtopicId) {
      return res.status(400).json({ error: 'subtopicId is required.' });
    }
    const syllabus = await Syllabus.findOne({ _id: req.params.id, userId: req.user._id });
    if (!syllabus) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const existing = (syllabus.learningProgress || []).find((p) => p.subtopicId === subtopicId);
    if (existing) {
      if (typeof completed === 'boolean') existing.completed = completed;
      if (typeof bookmarked === 'boolean') existing.bookmarked = bookmarked;
      if (typeof lastAnimationScene === 'number' && lastAnimationScene >= 0) {
        existing.lastAnimationScene = lastAnimationScene;
      }
      if (typeof savedNote === 'string') existing.savedNote = savedNote;
      existing.updatedAt = new Date();
    } else {
      syllabus.learningProgress.push({
        subtopicId,
        completed: Boolean(completed),
        bookmarked: Boolean(bookmarked),
        lastAnimationScene: typeof lastAnimationScene === 'number' && lastAnimationScene >= 0 ? lastAnimationScene : 0,
        savedNote: typeof savedNote === 'string' ? savedNote : '',
        updatedAt: new Date(),
      });
    }
    await syllabus.save();
    if (completed) {
      await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    }

    res.json({ learningProgress: syllabus.learningProgress });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadSyllabus,
  listSyllabi,
  getSyllabusById,
  deleteSyllabus,
  saveSelectedTopics,
  getSelectedTopics,
  getPaginatedSubtopics,
  addCustomSubtopic,
  getOrInferSubtopics,
  explainSubtopic,
  checkUnderstanding,
  runSubtopicAction,
  recordSubtopicQuizAttempt,
  previewTextbook,
  generateShortNotes,
  reviewSyllabus,
  saveHierarchySelections,
  uploadTextbookPdf,
  saveLearningProgress,
};
