const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const { extractTopicsFromMaterial } = require('../services/aiService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');
const {
  searchTextbooksOnline,
  extractPagesAndFiguresFromPdf,
  generateConceptSvgFigures,
} = require('../services/textbookService');

async function findOrCreateSubject(userId, subjectName, examDate) {
  const escapedSubject = subjectName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let subject = await Subject.findOne({
    userId,
    name: new RegExp(`^${escapedSubject}$`, 'i'),
  });
  if (!subject) {
    subject = await Subject.create({
      name: subjectName.trim(),
      userId,
      examDate,
    });
  }
  return subject;
}

async function ensureConceptsForTopics(subject, topics) {
  for (const topic of topics) {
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

    const subject = await findOrCreateSubject(req.user._id, subjectName, req.user.examDate);

    if (materialType === 'textbook') {
      const textbookCount = await StudyMaterial.countDocuments({
        userId: req.user._id,
        subjectId: subject._id,
        materialType: 'textbook',
      });
      if (textbookCount >= 2) {
        return res.status(400).json({
          error: `Maximum 2 textbooks allowed for ${subject.name}. Delete an existing textbook to replace it.`,
        });
      }
    }

    const folderKey = `${req.user._id}-${Date.now()}`;
    let text = '';
    let chunks = [];
    let chapters = [];
    let figures = [];

    try {
      const rich = await extractPagesAndFiguresFromPdf(req.file.buffer, folderKey);
      text = rich.fullText;
      chunks = rich.chunks;
      chapters = rich.chapters;
      figures = rich.figures;
    } catch {
      const fallback = await extractTextFromPdfBuffer(req.file.buffer);
      text = fallback.text;
    }

    if (!text || text.length < 10) {
      return res.status(400).json({ error: 'Could not extract readable text from this PDF.' });
    }

    const aiExtracted = await extractTopicsFromMaterial(text, subject.name, materialType);
    await ensureConceptsForTopics(subject, aiExtracted.topics);

    if (materialType === 'textbook' && figures.length === 0) {
      figures = generateConceptSvgFigures({
        folderKey,
        textbookTitle: title ? title.trim() : req.file.originalname.replace(/\.pdf$/i, ''),
        subjectName: subject.name,
        topics: aiExtracted.topics,
      });
    }

    const material = await StudyMaterial.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      title: title ? title.trim() : req.file.originalname.replace(/\.pdf$/i, ''),
      materialType,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      isLockedTextbook: materialType === 'textbook',
      chapters,
      chunks,
      figures,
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

    // Safely prune non-demo Concepts that are no longer referenced by any remaining StudyMaterial
    const remainingMaterials = await StudyMaterial.find({ subjectId: material.subjectId }).lean();
    const referencedTopics = new Set(
      remainingMaterials.flatMap((m) => (m.extractedTopics || []).map((t) => t.toLowerCase()))
    );
    const orphanTopics = (material.extractedTopics || []).filter(
      (t) => !referencedTopics.has(t.toLowerCase())
    );
    if (orphanTopics.length > 0) {
      await Concept.deleteMany({
        subjectId: material.subjectId,
        name: { $in: orphanTopics },
        isDemo: { $ne: true },
      });
    }

    res.json({ message: 'Study material deleted.' });
  } catch (err) {
    next(err);
  }
}

async function getSubjectsAndConcepts(req, res, next) {
  try {
    const subjectFilter = req.user.isDemo
      ? { $or: [{ userId: req.user._id }, { isDemo: true }] }
      : { userId: req.user._id };
    const [rawSubjects, rawConcepts] = await Promise.all([
      Subject.find(subjectFilter).lean(),
      Concept.find({}).sort({ level: 1, name: 1 }).lean(),
    ]);

    // Deduplicate subjects by normalized name, preferring the user's own or first record
    const canonicalByName = new Map();
    const idRemap = new Map();
    const subjects = [];

    for (const s of rawSubjects) {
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

async function searchTextbook(req, res, next) {
  try {
    const { query } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: 'Textbook search query is required.' });
    }
    const results = await searchTextbooksOnline(String(query).trim());
    res.json({ results });
  } catch (err) {
    next(err);
  }
}

async function linkTextbook(req, res, next) {
  try {
    const {
      subjectName,
      title,
      authors = [],
      isbn = '',
      sourceUrl = '',
      coverUrl = '',
      description = '',
      subjects = [],
      openAccessPdfUrl = '',
    } = req.body || {};

    if (!subjectName || !title) {
      return res.status(400).json({ error: 'subjectName and textbook title are required.' });
    }

    const subject = await findOrCreateSubject(req.user._id, subjectName, req.user.examDate);
    const textbookCount = await StudyMaterial.countDocuments({
      userId: req.user._id,
      subjectId: subject._id,
      materialType: 'textbook',
    });
    if (textbookCount >= 2) {
      return res.status(400).json({
        error: `Maximum 2 textbooks allowed for ${subject.name}. Delete an existing textbook to add another.`,
      });
    }

    const folderKey = `${req.user._id}-${Date.now()}`;
    let text = '';
    let chunks = [];
    let chapters = [];
    let figures = [];
    let fileSize = 0;

    if (openAccessPdfUrl && /^https?:\/\//i.test(openAccessPdfUrl)) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const pdfRes = await fetch(openAccessPdfUrl, { signal: controller.signal });
        clearTimeout(timer);
        if (pdfRes.ok && (pdfRes.headers.get('content-type') || '').includes('pdf')) {
          const arrBuf = await pdfRes.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.length > 500 && buf.length <= 20 * 1024 * 1024) {
            fileSize = buf.length;
            const rich = await extractPagesAndFiguresFromPdf(buf, folderKey);
            text = rich.fullText;
            chunks = rich.chunks;
            chapters = rich.chapters;
            figures = rich.figures;
          }
        }
      } catch {
        // Fall back to metadata + syllabus grounding if remote PDF download fails
      }
    }

    if (!text) {
      const topicList = Array.isArray(subjects) ? subjects.slice(0, 12) : [];
      text = [
        `Textbook: ${title}`,
        authors.length ? `Authors: ${authors.join(', ')}` : '',
        isbn ? `ISBN: ${isbn}` : '',
        description || `Reference textbook for ${subject.name}.`,
        topicList.length ? `Covered topics: ${topicList.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      chunks = [
        {
          pageNumber: 1,
          chapter: 'Overview & Syllabus Alignment',
          text,
        },
      ];
      fileSize = Buffer.byteLength(text, 'utf8');
    }

    const aiExtracted = await extractTopicsFromMaterial(text, subject.name, 'textbook');
    const mergedTopics = Array.from(new Set([...(subjects || []).slice(0, 6), ...aiExtracted.topics])).slice(0, 12);
    await ensureConceptsForTopics(subject, mergedTopics);

    if (figures.length === 0) {
      figures = generateConceptSvgFigures({
        folderKey,
        textbookTitle: title.trim(),
        subjectName: subject.name,
        topics: mergedTopics,
      });
    }

    const material = await StudyMaterial.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      title: title.trim(),
      materialType: 'textbook',
      fileName: `${title.trim().replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}.pdf`,
      fileSize,
      authors: Array.isArray(authors) ? authors : [],
      isbn,
      sourceUrl,
      coverUrl,
      isLockedTextbook: true,
      chapters,
      chunks,
      figures,
      extractedText: text.slice(0, 40000),
      extractedTopics: mergedTopics,
      importantTopics: aiExtracted.importantTopics,
      aiExtractionSource: aiExtracted.source,
    });

    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);
    res.status(201).json({ material });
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
  searchTextbook,
  linkTextbook,
};
