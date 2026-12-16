const StudyMaterial = require('../models/StudyMaterial');
const Subject = require('../models/Subject');
const Concept = require('../models/Concept');
const { extractTextFromPdfBuffer } = require('../services/pdfService');
const { extractTopicsFromMaterial } = require('../services/aiService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

async function uploadMaterial(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please upload a valid PDF file.' });
    }

    const { title, subjectName, materialType = 'notes' } = req.body;
    if (!subjectName) {
      return res.status(400).json({ error: 'Subject name is required.' });
    }

    let subject = await Subject.findOne({ name: new RegExp(`^${subjectName.trim()}$`, 'i') });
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
    const materials = await StudyMaterial.find({
      $or: [{ userId: req.user._id }, { isDemo: true }],
    })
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
    if (String(material.userId) !== String(req.user._id) && !material.isDemo) {
      return res.status(403).json({ error: 'Not authorized to delete this material.' });
    }
    await material.deleteOne();
    res.json({ message: 'Study material deleted.' });
  } catch (err) {
    next(err);
  }
}

async function getSubjectsAndConcepts(req, res, next) {
  try {
    const [subjects, concepts] = await Promise.all([
      Subject.find({}).lean(),
      Concept.find({}).sort({ level: 1, name: 1 }).lean(),
    ]);
    res.json({ subjects, concepts });
  } catch (err) {
    next(err);
  }
}

async function generateFlashcards(req, res, next) {
  try {
    const { subjectId, topicIds } = req.body || {};
    if (!subjectId) {
      return res.status(400).json({ error: 'subjectId is required.' });
    }

    const query = { subjectId };
    if (Array.isArray(topicIds) && topicIds.length > 0) {
      query._id = { $in: topicIds };
    }

    const concepts = await Concept.find(query).sort({ level: 1, name: 1 }).lean();
    const cards = concepts.map((c) => ({
      id: c._id,
      topic: c.name,
      subject: c.subjectName,
      front: `What is the core idea behind "${c.name}"?`,
      back: c.description || `Review key definitions, invariants, and exam applications for ${c.name}.`,
    }));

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
