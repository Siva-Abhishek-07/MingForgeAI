const { extractTextFromPdfBuffer } = require('./pdfService');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'using', 'based',
  'introduction', 'overview', 'basic', 'basics', 'concepts', 'system', 'systems',
  'model', 'models', 'data', 'management', 'of', 'in', 'to', 'on', 'a', 'an', 'vs',
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function detectChaptersFromPages(pages) {
  const chapters = [];
  const chapterRegex = /^(?:chapter\s+\d+|unit\s+[ivx\d]+|\d+\.\s+[A-Z][^\n]{3,70})\s*[:\-–.]?\s*(.*)$/i;

  for (const page of pages) {
    const lines = String(page.text || '').split('\n').slice(0, 12);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.length < 6 || line.length > 90) continue;
      if (/^(?:chapter|unit)\s+[ivx\d]+/i.test(line) || chapterRegex.test(line)) {
        // Avoid duplicate consecutive entries on the same page
        if (!chapters.some((c) => c.startPage === page.pageNumber)) {
          chapters.push({
            title: line,
            startPage: page.pageNumber,
            endPage: page.pageNumber,
          });
        }
        break;
      }
    }
  }

  if (chapters.length === 0) {
    return [
      {
        title: 'Full Textbook Content',
        startPage: 1,
        endPage: Math.max(1, pages.length),
      },
    ];
  }

  for (let i = 0; i < chapters.length; i++) {
    chapters[i].endPage =
      i < chapters.length - 1
        ? Math.max(chapters[i].startPage, chapters[i + 1].startPage - 1)
        : Math.max(chapters[i].startPage, pages.length);
  }

  return chapters;
}

function findChapterForPage(chapters, pageNumber) {
  for (const ch of chapters) {
    if (pageNumber >= ch.startPage && pageNumber <= ch.endPage) {
      return ch.title;
    }
  }
  return chapters[0]?.title || 'Textbook';
}

function collectAllSubtopics(syllabus) {
  const items = [];
  for (const unit of syllabus.units || []) {
    for (const topic of unit.topics || []) {
      if (Array.isArray(topic.subtopics) && topic.subtopics.length > 0) {
        for (const sub of topic.subtopics) {
          items.push({ id: sub.id, title: sub.title, topicTitle: topic.title });
        }
      } else {
        items.push({ id: topic.id, title: topic.title, topicTitle: topic.title });
      }
    }
  }
  return items;
}

function scoreChunkMatch(subtopicTokens, subtopicPhrase, chunkText) {
  const lower = String(chunkText || '').toLowerCase();
  if (!lower || subtopicTokens.length === 0) return 0;

  let score = 0;
  if (subtopicPhrase.length >= 4 && lower.includes(subtopicPhrase)) {
    score += 5;
  }
  for (const tok of subtopicTokens) {
    if (lower.includes(tok)) {
      score += 1;
    }
  }
  return score / Math.max(1, subtopicTokens.length);
}

async function indexUploadedTextbookPdf({ syllabus, bookTitle, fileName, buffer }) {
  const extracted = await extractTextFromPdfBuffer(buffer);
  const pages = extracted.pages?.length
    ? extracted.pages
    : [{ pageNumber: 1, text: extracted.text }];

  const chapters = detectChaptersFromPages(pages);

  // Build searchable chunks (cap per chunk at ~2000 chars and total stored chunks at 400 pages for MongoDB document safety)
  const chunks = [];
  for (const page of pages.slice(0, 400)) {
    const clean = String(page.text || '').trim();
    if (clean.length < 20) continue;
    chunks.push({
      chapterTitle: findChapterForPage(chapters, page.pageNumber),
      pageNumber: page.pageNumber,
      text: clean.slice(0, 2200),
    });
  }

  // Map syllabus subtopics to relevant textbook chapters and page numbers
  const subtopics = collectAllSubtopics(syllabus);
  const mappings = [];
  for (const sub of subtopics) {
    const tokens = tokenize(`${sub.title} ${sub.topicTitle}`);
    const phrase = String(sub.title || '').toLowerCase().trim();
    const scored = chunks
      .map((c) => ({
        chapterTitle: c.chapterTitle,
        pageNumber: c.pageNumber,
        score: scoreChunkMatch(tokens, phrase, c.text),
      }))
      .filter((m) => m.score >= 0.45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    if (scored.length > 0) {
      mappings.push({
        subtopicId: sub.id,
        chapterTitle: scored[0].chapterTitle,
        pageNumbers: scored.map((s) => s.pageNumber),
        score: Number(scored[0].score.toFixed(2)),
      });
    }
  }

  const entry = {
    bookTitle: String(bookTitle || fileName.replace(/\.pdf$/i, '')).trim(),
    fileName,
    totalPages: extracted.numPages || pages.length,
    uploadedAt: new Date(),
    chapters,
    chunks,
    mappings,
  };

  syllabus.uploadedTextbooks = (syllabus.uploadedTextbooks || []).filter(
    (b) => b.bookTitle.toLowerCase() !== entry.bookTitle.toLowerCase()
  );
  syllabus.uploadedTextbooks.push(entry);
  await syllabus.save();

  return {
    bookTitle: entry.bookTitle,
    fileName: entry.fileName,
    totalPages: entry.totalPages,
    chaptersCount: chapters.length,
    chapters: chapters.slice(0, 30),
    chunksCount: chunks.length,
    mappedSubtopicsCount: mappings.length,
    mappings,
  };
}

function retrieveTextbookContextForSubtopic({ syllabus, bookTitle, subtopicId, subtopicTitle }) {
  const uploaded = (syllabus.uploadedTextbooks || []).find(
    (b) => b.bookTitle.toLowerCase() === String(bookTitle || '').toLowerCase()
  );

  if (!uploaded) {
    return {
      hasUploadedPdf: false,
      covered: false,
      citations: [],
      groundingMode: 'bibliographic-only',
      message: 'Bibliographic metadata only (no textbook PDF uploaded yet).',
    };
  }

  const mapping = (uploaded.mappings || []).find((m) => m.subtopicId === subtopicId);
  let matchedChunks = [];

  if (mapping && mapping.pageNumbers?.length) {
    const pageSet = new Set(mapping.pageNumbers);
    matchedChunks = (uploaded.chunks || []).filter((c) => pageSet.has(c.pageNumber)).slice(0, 3);
  } else {
    const tokens = tokenize(subtopicTitle);
    const phrase = String(subtopicTitle || '').toLowerCase().trim();
    matchedChunks = (uploaded.chunks || [])
      .map((c) => ({ chunk: c, score: scoreChunkMatch(tokens, phrase, c.text) }))
      .filter((x) => x.score >= 0.45)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.chunk);
  }

  if (matchedChunks.length === 0) {
    return {
      hasUploadedPdf: true,
      covered: false,
      citations: [],
      groundingMode: 'uploaded-textbook-pdf',
      message: `No direct coverage of "${subtopicTitle}" was found in "${uploaded.bookTitle}". Try another textbook or AI-assisted explanation.`,
    };
  }

  return {
    hasUploadedPdf: true,
    covered: true,
    groundingMode: 'uploaded-textbook-pdf',
    citations: matchedChunks.map((c) => ({
      chapterTitle: c.chapterTitle,
      pageNumber: c.pageNumber,
      excerpt: c.text.slice(0, 900),
    })),
    message: `Grounded in "${uploaded.bookTitle}" (${matchedChunks.map((c) => `p. ${c.pageNumber}`).join(', ')}).`,
  };
}

module.exports = {
  tokenize,
  findChapterForPage,
  detectChaptersFromPages,
  indexUploadedTextbookPdf,
  retrieveTextbookContextForSubtopic,
};
