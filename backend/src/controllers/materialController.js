const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');
const Syllabus = require('../models/Syllabus');
const Question = require('../models/Question');
const TopicMastery = require('../models/TopicMastery');
const Explanation = require('../models/Explanation');
const StudyPlan = require('../models/StudyPlan');
const Misconception = require('../models/Misconception');
const QuizAttempt = require('../models/QuizAttempt');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const { extractTopicsFromMaterial } = require('../services/aiService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

function toConceptSlug(topic = '') {
  return String(topic)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function uploadMaterial(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a valid PDF file.' });
    }

    const { title, subjectName, materialType = 'notes' } = req.body;
    if (!subjectName) {
      return res.status(400).json({ error: 'Subject name is required.' });
    }

    const escapedSubject = subjectName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let subject = await Subject.findOne({
      userId: req.user._id,
      name: new RegExp(`^${escapedSubject}$`, 'i'),
    });
    if (!subject) {
      subject = await Subject.create({
        name: subjectName.trim(),
        userId: req.user._id,
        examDate: req.user.examDate,
      });
    }

    const { text } = await extractTextFromPdfBuffer(req.file.buffer);
    if (!text || text.length < 10) {
      return res.status(400).json({ error: 'Could not extract readable text from this PDF.' });
    }

    const aiExtracted = await extractTopicsFromMaterial(text, subject.name, materialType);

    // Ensure extracted topics exist as Concept nodes in the graph
    for (const topic of aiExtracted.topics) {
      const slug = topic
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
            name: topic,
            slug,
            examWeight: 0.75,
            estimatedHours: 1.5,
            level: 1,
          },
        },
        { upsert: true, new: true }
      );
    }

    const material = await StudyMaterial.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      title: title ? title.trim() : req.file.originalname.replace(/\.pdf$/i, ''),
      materialType,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      extractedText: text.slice(0, 40000),
      extractedTopics: aiExtracted.topics,
      importantTopics: aiExtracted.importantTopics,
      aiExtractionSource: aiExtracted.source,
    });

    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);

    res.status(201).json({ material });
  } catch (err) {
    next(err);
  }
}

async function getMaterials(req, res, next) {
  try {
    const filter = req.user.isDemo
      ? { $or: [{ userId: req.user._id }, { isDemo: true }] }
      : { userId: req.user._id };
    const materials = await StudyMaterial.find(filter)
      .sort({ createdAt: -1 })
      .lean();
    res.json({ materials });
  } catch (err) {
    next(err);
  }
}

async function deleteMaterial(req, res, next) {
  try {
    const material = await StudyMaterial.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Study material not found.' });
    }
    if (material.isDemo || String(material.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Not authorized to delete this material.' });
    }
    await material.deleteOne();

    // Prune orphan non-demo Concepts, Questions, TopicMastery, Explanations, and empty Subject
    const remainingMaterials = await StudyMaterial.find({ subjectId: material.subjectId }).lean();
    let orphanConcepts = [];

    if (remainingMaterials.length === 0) {
      orphanConcepts = await Concept.find({
        subjectId: material.subjectId,
        isDemo: { $ne: true },
      })
        .select('_id')
        .lean();
    } else {
      const referencedSlugs = new Set(
        remainingMaterials.flatMap((m) => (m.extractedTopics || []).map(toConceptSlug)).filter(Boolean)
      );
      const orphanSlugs = (material.extractedTopics || [])
        .map(toConceptSlug)
        .filter((slug) => slug && !referencedSlugs.has(slug));
      if (orphanSlugs.length > 0) {
        orphanConcepts = await Concept.find({
          subjectId: material.subjectId,
          slug: { $in: orphanSlugs },
          isDemo: { $ne: true },
        })
          .select('_id')
          .lean();
      }
    }

    const orphanConceptIds = orphanConcepts.map((c) => c._id);
    let deletedConceptsCount = 0;
    if (orphanConceptIds.length > 0) {
      const [delConcepts] = await Promise.all([
        Concept.deleteMany({ _id: { $in: orphanConceptIds } }),
        Question.deleteMany({
          $or: [{ conceptId: { $in: orphanConceptIds } }, { materialId: material._id }],
          isDemo: { $ne: true },
        }),
        TopicMastery.deleteMany({
          userId: req.user._id,
          conceptId: { $in: orphanConceptIds },
          isDemo: { $ne: true },
        }),
        Explanation.deleteMany({ conceptId: { $in: orphanConceptIds } }),
        Misconception.deleteMany({
          userId: req.user._id,
          conceptId: { $in: orphanConceptIds },
          isDemo: { $ne: true },
        }),
        QuizAttempt.deleteMany({
          userId: req.user._id,
          conceptId: { $in: orphanConceptIds },
        }),
        StudyPlan.updateMany(
          { userId: req.user._id },
          { $pull: { tasks: { conceptId: { $in: orphanConceptIds } } } }
        ),
      ]);
      deletedConceptsCount = delConcepts.deletedCount || 0;
    } else {
      await Question.deleteMany({ materialId: material._id, isDemo: { $ne: true } });
    }

    let deletedSubject = false;
    if (remainingMaterials.length === 0) {
      const remainingConcepts = await Concept.countDocuments({ subjectId: material.subjectId });
      if (remainingConcepts === 0) {
        const delSub = await Subject.deleteOne({
          _id: material.subjectId,
          userId: req.user._id,
          isDemo: { $ne: true },
        });
        if (delSub.deletedCount > 0) {
          deletedSubject = true;
          await Promise.all([
            Question.deleteMany({ subjectId: material.subjectId, isDemo: { $ne: true } }),
            Misconception.deleteMany({
              userId: req.user._id,
              subjectId: material.subjectId,
              isDemo: { $ne: true },
            }),
            QuizAttempt.deleteMany({
              userId: req.user._id,
              subjectId: material.subjectId,
            }),
            StudyPlan.updateMany(
              { userId: req.user._id },
              { $pull: { tasks: { subjectId: material.subjectId } } }
            ),
          ]);
        }
      }
    }

    res.json({
      message: 'Study material and unused topics removed.',
      deletedConceptsCount,
      deletedSubject,
    });
  } catch (err) {
    next(err);
  }
}

async function getSubjectsAndConcepts(req, res, next) {
  try {
    const subjectFilter = req.user.isDemo
      ? { $or: [{ userId: req.user._id }, { isDemo: true }] }
      : { userId: req.user._id };
    const [rawSubjects, rawConcepts, userMaterials, userSyllabi] = await Promise.all([
      Subject.find(subjectFilter).lean(),
      Concept.find({}).sort({ level: 1, name: 1 }).lean(),
      req.user.isDemo ? Promise.resolve([]) : StudyMaterial.find({ userId: req.user._id }).select('subjectId').lean(),
      req.user.isDemo ? Promise.resolve([]) : Syllabus.find({ userId: req.user._id }).select('subjectId').lean(),
    ]);

    const activeUserSubjectIds = req.user.isDemo
      ? null
      : new Set([
          ...userMaterials.map((m) => String(m.subjectId)),
          ...userSyllabi.map((s) => String(s.subjectId)),
        ]);

    // Deduplicate subjects by normalized name, preferring the user's own or first record
    const canonicalByName = new Map();
    const idRemap = new Map();
    const subjects = [];

    for (const s of rawSubjects) {
      if (activeUserSubjectIds && !activeUserSubjectIds.has(String(s._id))) {
        continue;
      }
      const key = String(s.name || '').trim().toLowerCase();
      if (!key) continue;
      if (!canonicalByName.has(key)) {
        canonicalByName.set(key, s);
        idRemap.set(String(s._id), String(s._id));
        subjects.push(s);
      } else {
        idRemap.set(String(s._id), String(canonicalByName.get(key)._id));
      }
    }

    const allowedIds = new Set(subjects.map((s) => String(s._id)));
    const concepts = rawConcepts
      .map((c) => {
        const mappedId = idRemap.get(String(c.subjectId)) || String(c.subjectId);
        return { ...c, subjectId: mappedId };
      })
      .filter((c) => allowedIds.has(String(c.subjectId)));

    res.json({ subjects, concepts });
  } catch (err) {
    next(err);
  }
}

async function generateFlashcards(req, res, next) {
  try {
    const { subjectId, topicIds, count = 10 } = req.body || {};
    if (!subjectId) {
      return res.status(400).json({ error: 'subjectId is required.' });
    }
    const requestedCount = Number(count);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 50) {
      return res.status(400).json({ error: 'Number of flashcards must be a whole number between 1 and 50.' });
    }

    const query = { subjectId };
    if (Array.isArray(topicIds) && topicIds.length > 0) {
      query._id = { $in: topicIds };
    }

    const concepts = await Concept.find(query).sort({ level: 1, name: 1 }).lean();
    if (concepts.length === 0) {
      return res.json({ cards: [] });
    }

    const cards = [];
    for (let i = 0; i < requestedCount; i++) {
      const c = concepts[i % concepts.length];
      const variant = Math.floor(i / concepts.length);
      cards.push({
        id: `${c._id}-${i}`,
        topic: c.name,
        subject: c.subjectName,
        front:
          variant === 0
            ? `What is the core idea behind "${c.name}"?`
            : `Key exam application or invariant for "${c.name}" (#${variant + 1}):`,
        back: c.description || `Review key definitions, invariants, and exam applications for ${c.name}.`,
      });
    }

    res.json({ cards });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  uploadMaterial,
  getMaterials,
  deleteMaterial,
  getSubjectsAndConcepts,
  generateFlashcards,
};
