const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const StudyMaterial = require('../models/StudyMaterial');

const FIGURES_ROOT = path.join(__dirname, '..', '..', 'uploads', 'figures');

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function tokenize(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

/**
 * Search Open Library & Google Books APIs for textbooks by title/author.
 */
async function searchTextbooksOnline(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=6`;
    const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=6`;

    const [olRes, gbRes] = await Promise.allSettled([
      fetch(olUrl, { signal: controller.signal }),
      fetch(gbUrl, { signal: controller.signal }),
    ]);

    const results = [];
    const seen = new Set();

    if (olRes.status === 'fulfilled' && olRes.value.ok) {
      const data = await olRes.value.json();
      for (const doc of data.docs || []) {
        const title = doc.title;
        if (!title) continue;
        const key = title.toLowerCase().trim();
        if (seen.has(key)) continue;
        seen.add(key);

        const isbn = Array.isArray(doc.isbn) && doc.isbn.length > 0 ? doc.isbn[0] : '';
        const coverUrl = doc.cover_i
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
          : '';
        const iaId = Array.isArray(doc.ia) && doc.ia.length > 0 ? doc.ia[0] : '';
        const openAccessPdfUrl =
          doc.ebook_access === 'public' && iaId
            ? `https://archive.org/download/${iaId}/${iaId}.pdf`
            : '';

        results.push({
          title,
          authors: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 3) : [],
          publishYear: doc.first_publish_year || null,
          isbn,
          coverUrl,
          description: Array.isArray(doc.subject) ? `Topics: ${doc.subject.slice(0, 8).join(', ')}` : '',
          subjects: Array.isArray(doc.subject) ? doc.subject.slice(0, 10) : [],
          previewUrl: doc.key ? `https://openlibrary.org${doc.key}` : '',
          openAccessPdfUrl,
          source: 'openlibrary',
        });
      }
    }

    if (gbRes.status === 'fulfilled' && gbRes.value.ok) {
      const data = await gbRes.value.json();
      for (const item of data.items || []) {
        const info = item.volumeInfo || {};
        if (!info.title) continue;
        const key = info.title.toLowerCase().trim();
        if (seen.has(key)) continue;
        seen.add(key);

        const isbnObj = (info.industryIdentifiers || []).find((i) => i.type === 'ISBN_13' || i.type === 'ISBN_10');
        results.push({
          title: info.title,
          authors: Array.isArray(info.authors) ? info.authors.slice(0, 3) : [],
          publishYear: info.publishedDate ? Number(String(info.publishedDate).slice(0, 4)) || null : null,
          isbn: isbnObj ? isbnObj.identifier : '',
          coverUrl: info.imageLinks?.thumbnail ? info.imageLinks.thumbnail.replace(/^http:/, 'https:') : '',
          description: info.description ? String(info.description).slice(0, 360) : '',
          subjects: Array.isArray(info.categories) ? info.categories : [],
          previewUrl: info.previewLink || info.infoLink || '',
          openAccessPdfUrl: item.accessInfo?.pdf?.acsTokenLink || '',
          source: 'google-books',
        });
      }
    }

    return results.slice(0, 8);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extract per-page chunks and embedded JPEG figures from a PDF buffer.
 */
async function extractPagesAndFiguresFromPdf(buffer, folderKey) {
  const pageTexts = [];
  const options = {
    pagerender: async (pageData) => {
      const textContent = await pageData.getTextContent();
      const strings = textContent.items.map((it) => it.str || '');
      const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
      pageTexts.push({
        pageNumber: pageTexts.length + 1,
        text: pageText,
      });
      return pageText + '\n';
    },
  };

  const parsed = await pdfParse(buffer, options);
  const fullText = (parsed.text || '').trim();

  // Build chunks (1 chunk per page, or split long pages)
  const chunks = [];
  const chapters = [];
  let currentChapter = 'Introduction';

  for (const p of pageTexts) {
    if (!p.text || p.text.length < 20) continue;
    const chapMatch = p.text.match(/(?:Chapter|Unit|Module)\s+\d+[:.\s-]+([A-Za-z0-9 &,-]{3,50})/i);
    if (chapMatch) {
      currentChapter = chapMatch[0].trim();
      chapters.push({ title: currentChapter, pageStart: p.pageNumber });
    }
    chunks.push({
      pageNumber: p.pageNumber,
      chapter: currentChapter,
      text: p.text.slice(0, 2200),
    });
  }

  // Extract Figure captions from text
  const figureCaptions = [];
  const captionRegex = /(?:Fig(?:ure)?\.?\s*\d+(?:\.\d+)?)[:.\s-]+([^\n.]{8,110})/gi;
  let match;
  while ((match = captionRegex.exec(fullText)) !== null && figureCaptions.length < 25) {
    figureCaptions.push({
      label: match[0].trim().slice(0, 120),
      caption: match[1].trim(),
    });
  }

  // Extract embedded JPEG images from raw PDF buffer (SOI 0xFFD8FF .. EOI 0xFFD9)
  const figures = [];
  const targetDir = path.join(FIGURES_ROOT, String(folderKey));
  ensureDir(targetDir);

  let offset = 0;
  let figIndex = 0;
  const maxFigures = 12;

  while (offset < buffer.length && figIndex < maxFigures) {
    const start = buffer.indexOf(Buffer.from([0xff, 0xd8, 0xff]), offset);
    if (start === -1) break;
    const end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 3);
    if (end === -1) break;

    const imgSize = end + 2 - start;
    if (imgSize > 3500 && imgSize < 4 * 1024 * 1024) {
      figIndex += 1;
      const fileName = `fig-${figIndex}.jpg`;
      const outPath = path.join(targetDir, fileName);
      fs.writeFileSync(outPath, buffer.subarray(start, end + 2));

      const matchedCaption = figureCaptions[figIndex - 1];
      const title = matchedCaption ? matchedCaption.label.split(/[:.-]/)[0].trim() : `Figure ${figIndex}`;
      const caption = matchedCaption ? matchedCaption.label : `Diagram extracted from textbook (Figure ${figIndex})`;

      figures.push({
        figureId: `${folderKey}-fig-${figIndex}`,
        title,
        caption,
        pageNumber: Math.min(pageTexts.length || 1, figIndex),
        imageUrl: `/uploads/figures/${folderKey}/${fileName}`,
        keywords: tokenize(caption),
        sourceType: 'pdf-extracted',
      });
    }
    offset = end + 2;
  }

  return {
    fullText,
    numPages: parsed.numpages || pageTexts.length || 1,
    chunks: chunks.slice(0, 120),
    chapters: chapters.slice(0, 30),
    figures,
  };
}

/**
 * Generate clean SVG concept figures when a textbook is linked by name (without PDF)
 * or has no embedded raster JPEGs, so quizzes & chat still have textbook-linked visuals.
 */
function generateConceptSvgFigures({ folderKey, textbookTitle, subjectName, topics = [] }) {
  const targetDir = path.join(FIGURES_ROOT, String(folderKey));
  ensureDir(targetDir);

  const selectedTopics = (topics.length > 0 ? topics : [subjectName, 'Core Architecture', 'Key Algorithm']).slice(0, 4);
  const figures = [];

  selectedTopics.forEach((topic, idx) => {
    const figNum = idx + 1;
    const fileName = `concept-${figNum}.svg`;
    const safeTitle = String(topic).replace(/[<>&"']/g, '').slice(0, 36);
    const safeBook = String(textbookTitle).replace(/[<>&"']/g, '').slice(0, 42);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300" viewBox="0 0 640 300">
  <rect width="640" height="300" rx="14" fill="#0f172a"/>
  <rect x="16" y="16" width="608" height="268" rx="10" fill="#1e293b" stroke="#334155"/>
  <text x="36" y="50" fill="#fb923c" font-family="Arial, sans-serif" font-size="13" font-weight="bold">TEXTBOOK REFERENCE DIAGRAM • FIG ${figNum}.1</text>
  <text x="36" y="76" fill="#f8fafc" font-family="Arial, sans-serif" font-size="20" font-weight="bold">${safeTitle}</text>
  <text x="36" y="98" fill="#94a3b8" font-family="Arial, sans-serif" font-size="12">Source: ${safeBook}</text>
  <rect x="44" y="130" width="150" height="58" rx="8" fill="#0f172a" stroke="#f97316" stroke-width="2"/>
  <text x="119" y="164" text-anchor="middle" fill="#f8fafc" font-family="Arial, sans-serif" font-size="13">1. Input / State</text>
  <line x1="194" y1="159" x2="244" y2="159" stroke="#f97316" stroke-width="2"/>
  <polygon points="244,154 254,159 244,164" fill="#f97316"/>
  <rect x="254" y="130" width="150" height="58" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
  <text x="329" y="164" text-anchor="middle" fill="#f8fafc" font-family="Arial, sans-serif" font-size="13">2. ${safeTitle.slice(0, 16)}</text>
  <line x1="404" y1="159" x2="454" y2="159" stroke="#38bdf8" stroke-width="2"/>
  <polygon points="454,154 464,159 454,164" fill="#38bdf8"/>
  <rect x="464" y="130" width="132" height="58" rx="8" fill="#0f172a" stroke="#34d399" stroke-width="2"/>
  <text x="530" y="164" text-anchor="middle" fill="#f8fafc" font-family="Arial, sans-serif" font-size="13">3. Output</text>
  <text x="36" y="258" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="12">Concept Flow: ${safeTitle} (${String(subjectName).replace(/[<>&"']/g, '').slice(0, 32)})</text>
</svg>`;

    fs.writeFileSync(path.join(targetDir, fileName), svg, 'utf8');
    figures.push({
      figureId: `${folderKey}-svg-${figNum}`,
      title: `Figure ${figNum}.1: ${topic}`,
      caption: `${topic} — reference diagram from ${textbookTitle}`,
      pageNumber: figNum * 4,
      imageUrl: `/uploads/figures/${folderKey}/${fileName}`,
      keywords: tokenize(`${topic} ${subjectName}`),
      sourceType: 'diagram-generated',
    });
  });

  return figures;
}

/**
 * Retrieve strictly-scoped context & figures from the subject's syllabus + max 2 locked textbooks.
 */
async function retrieveTextbookContext({ userId, subjectId, query, strictMode = true }) {
  const baseFilter = subjectId
    ? { subjectId }
    : { $or: [{ userId }, { isDemo: true }] };

  // Fetch up to 2 locked textbooks for this subject/user + syllabus
  const textbooks = await StudyMaterial.find({
    ...baseFilter,
    materialType: 'textbook',
  })
    .sort({ createdAt: 1 })
    .limit(2)
    .lean();

  const syllabi = await StudyMaterial.find({
    ...baseFilter,
    materialType: 'syllabus',
  })
    .sort({ createdAt: -1 })
    .limit(1)
    .lean();

  let activeMaterials = [...textbooks, ...syllabi];
  if (activeMaterials.length === 0 && !strictMode) {
    activeMaterials = await StudyMaterial.find(baseFilter).sort({ createdAt: -1 }).limit(2).lean();
  }

  const queryTokens = tokenize(query);
  const scoredChunks = [];
  const scoredFigures = [];

  for (const mat of activeMaterials) {
    const chunks = Array.isArray(mat.chunks) && mat.chunks.length > 0
      ? mat.chunks
      : mat.extractedText
        ? [{ pageNumber: 1, chapter: mat.subjectName, text: mat.extractedText.slice(0, 2200) }]
        : [];

    for (const ch of chunks) {
      const chTokens = new Set(tokenize(ch.text));
      let hits = 0;
      for (const qt of queryTokens) {
        if (chTokens.has(qt)) hits += 1;
      }
      if (hits > 0 || !strictMode || textbooks.length === 0) {
        scoredChunks.push({
          score: hits,
          textbookTitle: mat.title,
          materialType: mat.materialType,
          pageNumber: ch.pageNumber || 1,
          chapter: ch.chapter || '',
          text: ch.text,
        });
      }
    }

    for (const fig of mat.figures || []) {
      const figTokens = new Set([...(fig.keywords || []), ...tokenize(fig.caption), ...tokenize(fig.title)]);
      let hits = 0;
      for (const qt of queryTokens) {
        if (figTokens.has(qt)) hits += 1;
      }
      scoredFigures.push({
        score: hits,
        textbookTitle: mat.title,
        title: fig.title,
        caption: fig.caption,
        pageNumber: fig.pageNumber || 1,
        imageUrl: fig.imageUrl,
        sourceType: fig.sourceType || 'pdf-extracted',
      });
    }
  }

  scoredChunks.sort((a, b) => b.score - a.score);
  scoredFigures.sort((a, b) => b.score - a.score);

  const topChunks = scoredChunks.slice(0, 4);
  const topFigures = scoredFigures.filter((f) => f.score > 0).slice(0, 2);
  if (topFigures.length === 0 && scoredFigures.length > 0) {
    topFigures.push(scoredFigures[0]);
  }

  const contextText = topChunks
    .map((c) => `[${c.textbookTitle}, p.${c.pageNumber}${c.chapter ? ` (${c.chapter})` : ''}]: ${c.text}`)
    .join('\n\n');

  const citations = topChunks.map((c) => ({
    textbookTitle: c.textbookTitle,
    pageNumber: c.pageNumber,
    chapter: c.chapter,
    snippet: c.text.slice(0, 160),
  }));

  const hasLockedTextbooks = textbooks.length > 0;
  const outOfScope = strictMode && hasLockedTextbooks && queryTokens.length > 0 && topChunks.every((c) => c.score === 0);

  return {
    contextText,
    citations,
    figures: topFigures,
    lockedTextbooks: textbooks.map((t) => ({ _id: t._id, title: t.title, authors: t.authors || [] })),
    hasLockedTextbooks,
    outOfScope,
  };
}

module.exports = {
  searchTextbooksOnline,
  extractPagesAndFiguresFromPdf,
  generateConceptSvgFigures,
  retrieveTextbookContext,
};
