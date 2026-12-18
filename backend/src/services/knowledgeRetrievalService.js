const Textbook = require('../models/Textbook');
const TextbookChunk = require('../models/TextbookChunk');
const TopicTextbookMapping = require('../models/TopicTextbookMapping');
const { tokenize } = require('./syllabusLibraryService');
const { computeLocalEmbedding } = require('./textbookIngestionService');

function cosineSimilarity(a = [], b = []) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/**
 * Hybrid search across approved & indexed textbooks in the centralized Knowledge Database.
 */
async function searchApprovedTextbooks({
  subject = '',
  topic = '',
  subtopic = '',
  preferredBooks = [],
  limit = 6,
}) {
  const approvedBooks = await Textbook.find({
    approvalStatus: 'indexed',
    isPublished: true,
  })
    .select('_id title authors edition subject branch')
    .lean();

  if (approvedBooks.length === 0) {
    return {
      verificationStatus: 'not_verified',
      passages: [],
      matchedBook: null,
      missingSupportNote: 'No approved and indexed textbooks are currently available in the Knowledge Engine.',
    };
  }

  const queryText = `${subtopic} ${topic} ${subject}`.trim();
  const queryTokens = Array.from(new Set(tokenize(`${subtopic} ${topic}`)));
  const queryVec = computeLocalEmbedding(queryText);

  const bookMap = new Map(approvedBooks.map((b) => [String(b._id), b]));
  const preferredLower = preferredBooks.map((p) => String(p || '').toLowerCase().trim()).filter(Boolean);
  const subjectLower = String(subject || '').toLowerCase().trim();

  // Filter candidate textbook IDs by subject or preferred book if possible, else search all approved
  let candidateIds = approvedBooks
    .filter((b) => {
      const bSub = String(b.subject || '').toLowerCase();
      const bTitle = String(b.title || '').toLowerCase();
      return (
        (subjectLower && (bSub.includes(subjectLower) || subjectLower.includes(bSub))) ||
        preferredLower.some((p) => bTitle.includes(p) || p.includes(bTitle))
      );
    })
    .map((b) => b._id);

  if (candidateIds.length === 0) {
    candidateIds = approvedBooks.map((b) => b._id);
  }

  // Keyword pre-filter + full hybrid scoring
  const chunks = await TextbookChunk.find({
    textbookId: { $in: candidateIds },
  })
    .select('textbookId bookTitle edition subject chapterTitle pageNumber content definitions formulas keywords embedding')
    .limit(400)
    .lean();

  const scored = [];
  for (const ch of chunks) {
    const contentLower = String(ch.content || '').toLowerCase();
    const chLower = String(ch.chapterTitle || '').toLowerCase();

    let keywordHits = 0;
    for (const tok of queryTokens) {
      if (contentLower.includes(tok)) keywordHits += 1;
      if (chLower.includes(tok)) keywordHits += 0.6;
    }

    const keywordScore = queryTokens.length > 0 ? keywordHits / queryTokens.length : 0;
    const semanticScore = cosineSimilarity(queryVec, ch.embedding || []);
    const bookBoost = preferredLower.some((p) => String(ch.bookTitle || '').toLowerCase().includes(p)) ? 0.15 : 0;

    const totalScore = keywordScore * 0.65 + semanticScore * 0.35 + bookBoost;
    if (keywordHits > 0 || semanticScore >= 0.35) {
      const bookMeta = bookMap.get(String(ch.textbookId));
      scored.push({
        chunkId: ch._id,
        textbookId: ch.textbookId,
        bookTitle: ch.bookTitle,
        authors: bookMeta?.authors || [],
        edition: ch.edition || bookMeta?.edition || '',
        chapterTitle: ch.chapterTitle,
        pageNumber: ch.pageNumber,
        excerpt: ch.content.slice(0, 750),
        definitions: ch.definitions || [],
        formulas: ch.formulas || [],
        score: +totalScore.toFixed(3),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topPassages = scored.slice(0, limit);

  if (topPassages.length === 0 || topPassages[0].score < 0.25) {
    return {
      verificationStatus: 'not_verified',
      passages: [],
      matchedBook: null,
      missingSupportNote: 'This topic is not sufficiently covered in the currently available approved textbooks.',
    };
  }

  const top = topPassages[0];
  const verificationStatus = top.score >= 0.55 && topPassages.length >= 2 ? 'textbook_verified' : 'partially_verified';

  return {
    verificationStatus,
    passages: topPassages,
    matchedBook: {
      textbookId: top.textbookId,
      bookTitle: top.bookTitle,
      authors: top.authors,
      edition: top.edition,
      chapterTitle: top.chapterTitle,
      pageNumbers: Array.from(new Set(topPassages.filter((p) => p.bookTitle === top.bookTitle).map((p) => p.pageNumber))),
    },
    missingSupportNote:
      verificationStatus === 'partially_verified'
        ? 'Only partial supporting passages were matched in approved textbooks; verify nuanced details against the full chapter.'
        : '',
  };
}

/**
 * Syllabus-to-Textbook Mapping:
 * Maps extracted syllabus units/topics against approved centralized textbooks and caches TopicTextbookMapping.
 */
async function mapSyllabusToApprovedTextbooks(syllabus) {
  if (!syllabus || !syllabus._id) return [];
  const preferredBooks = (syllabus.textbooks || []).map((b) => b.title).filter(Boolean);
  const topicsList = [];

  for (const unit of syllabus.units || []) {
    for (const t of unit.topics || []) {
      topicsList.push({ id: t.id, title: `${unit.unitTitle || ''} ${t.title}`.trim() });
    }
  }
  if (topicsList.length === 0 && Array.isArray(syllabus.topics)) {
    for (const t of syllabus.topics) {
      topicsList.push({ id: t.id, title: t.title });
    }
  }

  await TopicTextbookMapping.deleteMany({ syllabusId: syllabus._id });

  const mappings = [];
  for (const t of topicsList.slice(0, 40)) {
    const res = await searchApprovedTextbooks({
      subject: syllabus.subjectName || '',
      topic: t.title,
      subtopic: '',
      preferredBooks,
      limit: 3,
    });

    if (res.matchedBook) {
      mappings.push({
        syllabusId: syllabus._id,
        topicId: t.id,
        subtopicTitle: t.title,
        textbookId: res.matchedBook.textbookId,
        bookTitle: res.matchedBook.bookTitle,
        edition: res.matchedBook.edition,
        chapterTitle: res.matchedBook.chapterTitle,
        pageNumbers: res.matchedBook.pageNumbers,
        confidence: res.passages[0]?.score || 0,
        verificationStatus: res.verificationStatus,
        supportingChunkIds: res.passages.map((p) => p.chunkId),
      });
    }
  }

  if (mappings.length > 0) {
    await TopicTextbookMapping.insertMany(mappings);
  }
  return mappings;
}

module.exports = {
  cosineSimilarity,
  searchApprovedTextbooks,
  mapSyllabusToApprovedTextbooks,
};
