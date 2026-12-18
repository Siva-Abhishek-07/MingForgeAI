const crypto = require('crypto');
const { getGeminiClient, isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');
const {
  safeParseJson,
  generateQuizQuestions,
  generateMindMap,
  generateVideoOverview,
} = require('./aiService');
const { retrieveTextbookContextForSubtopic } = require('./syllabusLibraryService');
const {
  retrieveOrExtractTextbookDiagram,
  generateTechnicalDiagram,
} = require('./technicalDiagramService');
const { searchApprovedTextbooks } = require('./knowledgeRetrievalService');
const { extractAndCacheDiagramsForPassages } = require('./textbookDiagramExtractorService');

function paginateItems(items = [], page = 1, limit = 10) {
  const safeLimit = Math.max(1, Math.min(50, Number.parseInt(limit, 10) || 10));
  const totalItems = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeLimit));
  const safePage = Math.max(1, Math.min(totalPages, Number.parseInt(page, 10) || 1));
  const start = (safePage - 1) * safeLimit;
  return {
    items: (items || []).slice(start, start + safeLimit),
    page: safePage,
    limit: safeLimit,
    totalItems,
    totalPages,
  };
}

function makeCacheKey(...parts) {
  return crypto
    .createHash('sha256')
    .update(parts.map((p) => String(p || '').trim().toLowerCase()).join('|'))
    .digest('hex')
    .slice(0, 24);
}

function slugId(text, index) {
  const base = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return base ? `${base}-${index + 1}` : `item-${index + 1}`;
}

function findPageNumberForSnippet(pages, snippet) {
  if (!Array.isArray(pages) || pages.length === 0 || !snippet) return 1;
  const clean = String(snippet).trim().toLowerCase();
  for (const p of pages) {
    if (String(p.text || '').toLowerCase().includes(clean)) {
      return p.pageNumber || 1;
    }
  }
  return 1;
}

function flattenUnitsToTopics(units = []) {
  const flat = [];
  for (const unit of units) {
    const unitLabel = [unit.unitNumber, unit.unitTitle].filter(Boolean).join(' – ') || 'Unit';
    for (const topic of unit.topics || []) {
      flat.push({
        id: topic.id,
        unitLabel,
        title: topic.title,
        order: flat.length + 1,
        source: 'pdf',
        isSelected: Boolean(topic.isSelected),
      });
    }
  }
  return flat;
}

function parseBookEntry(rawLine, category) {
  const cleaned = String(rawLine || '').replace(/^[\d.\-\•●▪\)\s]+/, '').trim();
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
  const title = parts[0] || cleaned;
  let edition = '';
  let publisher = '';
  const authors = [];

  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    if (/\b\d+(st|nd|rd|th)\s+edition\b/i.test(p)) {
      edition = p;
    } else if (/^(TMH|Pearson|McGraw|Wiley|Oxford|Cengage|Springer|PHI|BPB|S\.?\s*Chand)/i.test(p)) {
      publisher = publisher ? `${publisher}, ${p}` : p;
    } else if (i === parts.length - 1 && !publisher && parts.length >= 3) {
      publisher = p;
    } else {
      authors.push(p);
    }
  }

  return {
    title,
    author: authors.join(', '),
    publisher,
    edition,
    category,
    isRecommended: false,
    recommendationReason: '',
  };
}

function heuristicExtractSyllabus(text, fallbackSubjectName, pages = []) {
  const rawText = String(text || '');
  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);

  // Extract metadata
  const codeMatch = rawText.match(/\b([A-Z]\d{2}[A-Z]{2}\d{4}|[A-Z]{2,4}\d{3,4})\b/);
  const subjectCode = codeMatch ? codeMatch[1] : '';
  const regMatch = rawText.match(/\b(R\d{2})\b/);
  const regulation = regMatch ? regMatch[1] : '';
  const branchMatch = rawText.match(/\(Common to ([^)]+)\)/i);
  const branch = branchMatch ? branchMatch[1].trim() : '';

  let subjectName = String(fallbackSubjectName || '').trim();
  if (!subjectName) {
    const upperHeading = lines.find(
      (l) =>
        l.length >= 5 &&
        l.length <= 75 &&
        l === l.toUpperCase() &&
        /[A-Z]{3}/.test(l) &&
        !/^(SYLLABUS|COURSE|UNIT|PAGE|L T P C|TEXT BOOKS|REFERENCE BOOKS)/i.test(l)
    );
    subjectName = upperHeading
      ? upperHeading
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : 'General Course';
  }

  let credits = '';
  const ltpcLine = lines.find((l) => new RegExp(`^${subjectCode || '[A-Z]\\d{2}'}`).test(l));
  if (ltpcLine) {
    const nums = ltpcLine.match(/\b\d+\b/g);
    if (nums && nums.length >= 4) credits = nums[3];
  }

  // Extract Textbooks, Reference Books, and e-Resources
  const textbooks = [];
  const eResources = [];
  let section = 'header'; // header | objectives | outcomes | syllabus | textbooks | references | eresources
  const courseObjectives = [];
  const courseOutcomes = [];

  let currentUnit = null;
  const units = [];

  const flushUnit = () => {
    if (!currentUnit) return;
    const bodyText = currentUnit.rawLines.join(' ').replace(/\s+/g, ' ').trim();
    const segments = bodyText
      .split(/(?=[A-Z][A-Za-z0-9\s\(\)&\/\-]{2,45}:)/g)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedTopics = [];
    if (segments.length > 0 && segments.some((s) => s.includes(':'))) {
      for (const seg of segments) {
        const colonIdx = seg.indexOf(':');
        if (colonIdx > 1) {
          const topicTitle = seg.slice(0, colonIdx).trim();
          const rest = seg
            .slice(colonIdx + 1)
            .replace(/\[CO\d+[^\]]*\]/gi, '')
            .trim();
          const subItems = rest
            .split(/[,;]+/)
            .map((s) => s.replace(/\.$/, '').trim())
            .filter((s) => s.length >= 2);
          parsedTopics.push({
            id: slugId(topicTitle, parsedTopics.length),
            title: topicTitle,
            isSelected: false,
            subtopics: subItems.map((st, sIdx) => ({
              id: slugId(`${topicTitle}-${st}`, sIdx),
              title: st,
              isSelected: false,
              source: 'pdf',
            })),
          });
        }
      }
    }

    if (parsedTopics.length === 0 && bodyText.length > 3) {
      const parts = bodyText
        .replace(/\[CO\d+[^\]]*\]/gi, '')
        .split(/[.;\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3)
        .slice(0, 8);
      for (const p of parts) {
        parsedTopics.push({
          id: slugId(p, parsedTopics.length),
          title: p.slice(0, 120),
          isSelected: false,
          subtopics: [],
        });
      }
    }

    if (parsedTopics.length === 0 && currentUnit.unitTitle) {
      parsedTopics.push({
        id: slugId(currentUnit.unitTitle, 0),
        title: currentUnit.unitTitle.slice(0, 120),
        isSelected: false,
        subtopics: [],
      });
    }

    const firstTopicTitle = parsedTopics[0]?.title || currentUnit.unitNumber;
    units.push({
      id: slugId(currentUnit.unitNumber, units.length),
      unitNumber: currentUnit.unitNumber,
      unitTitle: currentUnit.unitTitle || firstTopicTitle,
      teachingHours: currentUnit.teachingHours || '',
      pageNumber: findPageNumberForSnippet(pages, currentUnit.unitNumber),
      topics: parsedTopics,
    });
    currentUnit = null;
  };

  // Merge wrapped numbered items in books/e-resources
  let pendingLine = '';
  const flushPendingBookOrUrl = () => {
    if (!pendingLine) return;
    if (section === 'textbooks' || section === 'references') {
      const cat = section === 'references' ? 'reference' : 'textbook';
      if (pendingLine.length >= 8) {
        textbooks.push(parseBookEntry(pendingLine, cat));
      }
    } else if (section === 'eresources') {
      const urlMatch = pendingLine.replace(/\s+/g, '').match(/https?:\/\/[^\s]+/i);
      if (urlMatch) {
        eResources.push({ title: `E-Resource ${eResources.length + 1}`, url: urlMatch[0] });
      }
    }
    pendingLine = '';
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^Page\s+\d+\s+of\s+\d+/i.test(line)) continue;

    if (/^Course Objectives:/i.test(line)) {
      section = 'objectives';
      continue;
    }
    if (/^Course Outcomes:/i.test(line)) {
      section = 'outcomes';
      continue;
    }
    if (/^SYLLABUS$/i.test(line)) {
      section = 'syllabus';
      continue;
    }
    if (/^Text\s*Books?\s*:?$/i.test(line)) {
      flushPendingBookOrUrl();
      flushUnit();
      section = 'textbooks';
      continue;
    }
    if (/^Reference\s*Books?\s*:?$/i.test(line)) {
      flushPendingBookOrUrl();
      flushUnit();
      section = 'references';
      continue;
    }
    if (/^e-?Resources\s*:?$/i.test(line)) {
      flushPendingBookOrUrl();
      flushUnit();
      section = 'eresources';
      continue;
    }

    if (section === 'textbooks' || section === 'references' || section === 'eresources') {
      if (/^\d+\./.test(line)) {
        flushPendingBookOrUrl();
        pendingLine = line;
      } else {
        pendingLine = pendingLine ? `${pendingLine}${section === 'eresources' ? '' : ' '}${line}` : line;
      }
      continue;
    }

    const unitHeading = line.match(/^(UNIT\s*[-\s]*[IVX\d]+|Module\s*[-\s]*[IVX\d]+)\s*[:\-–.]?\s*(.*)$/i);
    if (unitHeading) {
      flushUnit();
      section = 'syllabus';
      let teachingHours = '';
      let restTitle = unitHeading[2] || '';
      if (!restTitle && i + 1 < lines.length && /^\(\d+\s*Hrs\.?\)/i.test(lines[i + 1])) {
        teachingHours = lines[i + 1].replace(/[()]/g, '').trim();
        i += 1;
      }
      const hrsInTitle = restTitle.match(/\(\d+\s*Hrs\.?\)/i);
      if (hrsInTitle) {
        teachingHours = hrsInTitle[0].replace(/[()]/g, '').trim();
        restTitle = restTitle.replace(hrsInTitle[0], '').trim();
      }
      currentUnit = {
        unitNumber: unitHeading[1].replace(/\s+/g, '-').toUpperCase(),
        unitTitle: restTitle,
        teachingHours,
        rawLines: [],
      };
      continue;
    }

    if (currentUnit) {
      if (/^\(\d+\s*Hrs\.?\)/i.test(line) && !currentUnit.teachingHours) {
        currentUnit.teachingHours = line.replace(/[()]/g, '').trim();
      } else {
        currentUnit.rawLines.push(line);
      }
    } else if (section === 'objectives' && line.length > 10 && !/^\d+\.$/.test(line)) {
      courseObjectives.push(line.replace(/^\d+\.\s*/, ''));
    } else if (section === 'outcomes' && /\bK\d\b/.test(line)) {
      courseOutcomes.push(line.replace(/^\d+\.\s*/, ''));
    }
  }

  flushPendingBookOrUrl();
  flushUnit();

  if (textbooks.length > 0 && !textbooks.some((b) => b.isRecommended)) {
    const firstTb = textbooks.find((b) => b.category === 'textbook') || textbooks[0];
    firstTb.isRecommended = true;
    firstTb.recommendationReason = 'Primary prescribed syllabus textbook for clear fundamentals and exam alignment.';
  }

  if (units.length === 0) {
    units.push({
      id: 'unit-1',
      unitNumber: 'UNIT-I',
      unitTitle: `${subjectName} Fundamentals`,
      teachingHours: '',
      pageNumber: 1,
      topics: [
        {
          id: 'core-syllabus-1',
          title: `${subjectName} Core Concepts`,
          isSelected: false,
          subtopics: [],
        },
      ],
    });
  }

  const topics = flattenUnitsToTopics(units);

  return {
    subjectName,
    metadata: {
      university: '',
      regulation,
      branch,
      yearSemester: '',
      subjectName,
      subjectCode,
      credits,
      courseObjectives,
      courseOutcomes,
    },
    units,
    topics,
    textbooks,
    eResources,
    source: 'heuristic-fallback',
  };
}

async function parseSyllabusWithAI(text, fallbackSubjectName = '', pages = []) {
  const heuristic = heuristicExtractSyllabus(text, fallbackSubjectName, pages);
  const snippet = String(text || '').slice(0, 24000);

  if (isAnyAiConfigured() && snippet.length >= 20) {
    try {
      const prompt = `You are an academic syllabus parser for MindForge AI.
Analyze the following university Syllabus PDF text and preserve the EXACT syllabus wording without inventing missing topics, chapters, or textbook details.
IMPORTANT: Extract EVERY single topic and EVERY comma/semicolon-separated subtopic under each unit—do NOT summarize, merge, or skip any subtopics.

Extract:
1. "metadata": { "university": "", "regulation": "", "branch": "", "yearSemester": "", "subjectName": "", "subjectCode": "", "credits": "", "courseObjectives": [], "courseOutcomes": [] }
2. "units": Array of EVERY Unit/Module in the PDF, each with:
   {
     "unitNumber": "UNIT-I",
     "unitTitle": "Unit title or primary theme",
     "teachingHours": "10 Hrs",
     "topics": [
       { "title": "Topic heading", "subtopics": ["exact subtopic 1", "exact subtopic 2"] }
     ]
   }
3. "textbooks": Array of ALL prescribed Textbooks AND Reference Books listed in the PDF (empty [] if none):
   { "title": string, "author": string, "edition": string, "publisher": string, "category": "textbook" | "reference", "isRecommended": boolean, "recommendationReason": string }
   - Mark EXACTLY ONE best prescribed textbook as "isRecommended": true with a 1-2 sentence "recommendationReason".
4. "eResources": Array of { "title": string, "url": string } for any URLs listed.

SYLLABUS TEXT:
${snippet}

Return ONLY valid JSON.`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 32000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.units) && parsed.units.length > 0) {
        const units = parsed.units.slice(0, 16).map((u, uIdx) => {
          const uNum = String(u.unitNumber || `UNIT-${uIdx + 1}`).trim();
          const uTopics = (Array.isArray(u.topics) ? u.topics : [])
            .filter((t) => t && t.title)
            .map((t, tIdx) => ({
              id: slugId(`${uNum}-${t.title}`, tIdx),
              title: String(t.title).trim().slice(0, 140),
              isSelected: false,
              subtopics: (Array.isArray(t.subtopics) ? t.subtopics : [])
                .filter(Boolean)
                .map((s, sIdx) => ({
                  id: slugId(`${t.title}-${s}`, sIdx),
                  title: String(s).trim().slice(0, 140),
                  isSelected: false,
                  source: 'pdf',
                })),
            }));
          return {
            id: slugId(uNum, uIdx),
            unitNumber: uNum,
            unitTitle: String(u.unitTitle || uTopics[0]?.title || uNum).trim().slice(0, 140),
            teachingHours: String(u.teachingHours || '').trim(),
            pageNumber: findPageNumberForSnippet(pages, uNum),
            topics: uTopics,
          };
        });

        let textbooks = Array.isArray(parsed.textbooks)
          ? parsed.textbooks
              .filter((b) => b && b.title && String(b.title).trim().length > 1)
              .slice(0, 15)
              .map((b) => ({
                title: String(b.title).trim(),
                author: String(b.author || '').trim(),
                publisher: String(b.publisher || '').trim(),
                edition: String(b.edition || '').trim(),
                category: b.category === 'reference' ? 'reference' : 'textbook',
                isRecommended: Boolean(b.isRecommended),
                recommendationReason: String(b.recommendationReason || '').trim(),
              }))
          : heuristic.textbooks;

        if (textbooks.length > 0) {
          let foundRec = false;
          textbooks = textbooks.map((b) => {
            if (b.isRecommended && !foundRec) {
              foundRec = true;
              return {
                ...b,
                recommendationReason:
                  b.recommendationReason ||
                  'Best overall balance of clear student-friendly explanations and syllabus coverage.',
              };
            }
            return { ...b, isRecommended: false, recommendationReason: '' };
          });
          if (!foundRec) {
            const firstTb = textbooks.find((b) => b.category === 'textbook') || textbooks[0];
            firstTb.isRecommended = true;
            firstTb.recommendationReason =
              'Primary recommended textbook for clear concepts and exam-aligned examples.';
          }
        }

        const subjectName = String(
          fallbackSubjectName || parsed.metadata?.subjectName || heuristic.subjectName || 'General Course'
        ).trim();

        const eResources =
          Array.isArray(parsed.eResources) && parsed.eResources.length > 0
            ? parsed.eResources
                .filter((e) => e && e.url)
                .map((e, i) => ({
                  title: String(e.title || `E-Resource ${i + 1}`).trim(),
                  url: String(e.url).replace(/\s+/g, '').trim(),
                }))
            : heuristic.eResources;

        return {
          subjectName,
          metadata: {
            university: String(parsed.metadata?.university || heuristic.metadata.university || '').trim(),
            regulation: String(parsed.metadata?.regulation || heuristic.metadata.regulation || '').trim(),
            branch: String(parsed.metadata?.branch || heuristic.metadata.branch || '').trim(),
            yearSemester: String(parsed.metadata?.yearSemester || heuristic.metadata.yearSemester || '').trim(),
            subjectName,
            subjectCode: String(parsed.metadata?.subjectCode || heuristic.metadata.subjectCode || '').trim(),
            credits: String(parsed.metadata?.credits || heuristic.metadata.credits || '').trim(),
            courseObjectives: Array.isArray(parsed.metadata?.courseObjectives)
              ? parsed.metadata.courseObjectives.map(String)
              : heuristic.metadata.courseObjectives,
            courseOutcomes: Array.isArray(parsed.metadata?.courseOutcomes)
              ? parsed.metadata.courseOutcomes.map(String)
              : heuristic.metadata.courseOutcomes,
          },
          units,
          topics: flattenUnitsToTopics(units),
          textbooks,
          eResources,
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini syllabus parsing failed, using heuristic fallback:', err.message);
    }
  }

  return heuristic;
}

async function inferSubtopicsForTopic({ syllabus, topic, textbookTitle }) {
  const effectiveBook = String(textbookTitle || 'Standard Curriculum / General Syllabus Mode').trim();
  const cacheKey = makeCacheKey(syllabus._id, topic.id, effectiveBook, 'v2-rich');

  const cached = (syllabus.inferredSubtopicsCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached && Array.isArray(cached.subtopics) && cached.subtopics.length >= 8 && cached.source !== 'fallback') {
    return {
      subtopics: cached.subtopics,
      cached: true,
      source: cached.source,
      textbookTitle: effectiveBook,
    };
  }

  let subtopics = null;
  let source = 'fallback';

  if (isAnyAiConfigured()) {
    try {
      const prompt = `You are a curriculum designer helping a student study "${syllabus.subjectName}".
Selected Syllabus Topic: "${topic.unitLabel ? `${topic.unitLabel}: ` : ''}${topic.title}"
Reference Textbook Style: "${effectiveBook}"

Even though the short syllabus PDF may not list granular sub-topics, break this topic down into **10 to 15** logical, granular, exam-oriented sub-topics that belong under this topic according to standard curriculum coverage and "${effectiveBook}".
Cover fundamentals, core concepts, step-by-step mechanisms, worked problem types, comparisons, edge cases, and real-world applications.

Return ONLY valid JSON:
{
  "subtopics": [
    { "title": "Concise sub-topic name" }
  ]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 25000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.subtopics) && parsed.subtopics.length > 0) {
        subtopics = parsed.subtopics
          .filter((s) => s && s.title && String(s.title).trim().length > 1)
          .slice(0, 15)
          .map((s, idx) => ({
            id: slugId(s.title, idx),
            title: String(s.title).trim().slice(0, 120),
            order: idx + 1,
            source: 'inferred',
          }));
        source = 'gemini';
      }
    } catch (err) {
      console.warn('Gemini sub-topic inference failed, using fallback:', err.message);
    }
  }

  if (!subtopics || subtopics.length === 0) {
    const base = topic.title;
    subtopics = [
      `Introduction & Core Definition of ${base}`,
      `Key Principles & Architecture of ${base}`,
      `Working Mechanism & Step-by-Step Flow`,
      `Worked Examples & Problem Solving in ${base}`,
      `Advantages, Limitations & Exam Applications`,
    ].map((title, idx) => ({
      id: slugId(title, idx),
      title,
      order: idx + 1,
      source: 'inferred',
    }));
  }

  syllabus.inferredSubtopicsCache.push({
    cacheKey,
    topicId: topic.id,
    textbookTitle: effectiveBook,
    subtopics,
    source,
  });
  await syllabus.save();

  return {
    subtopics,
    cached: false,
    source,
    textbookTitle: effectiveBook,
  };
}

async function fetchOnlineTextbookContext(bookTitle, author = '', subjectName = '') {
  const cleanTitle = String(bookTitle || '').trim();
  if (!cleanTitle || cleanTitle.toLowerCase().includes('standard curriculum')) {
    return null;
  }

  const query = [cleanTitle, author].filter(Boolean).join(' ').trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=2`;
    const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=2`;
    const doabUrl = `https://directory.doabooks.org/rest/search?query=${encodeURIComponent(cleanTitle)}&expand=metadata`;
    const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`title:(${cleanTitle}) AND mediatype:texts`)}&fl[]=identifier,title,creator,description&rows=2&output=json`;
    const wbUrl = `https://en.wikibooks.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanTitle)}&srlimit=2&format=json`;

    const [gbRes, olRes, doabRes, iaRes, wbRes] = await Promise.allSettled([
      fetch(gbUrl, { signal: controller.signal }),
      fetch(olUrl, { signal: controller.signal }),
      fetch(doabUrl, { signal: controller.signal, headers: { Accept: 'application/json' } }),
      fetch(iaUrl, { signal: controller.signal }),
      fetch(wbUrl, { signal: controller.signal }),
    ]);

    const sourcesUsed = [];
    let sourceUrl = '';
    let coverUrl = '';
    const snippets = [];
    const topics = [];

    if (gbRes.status === 'fulfilled' && gbRes.value.ok) {
      const data = await gbRes.value.json();
      const info = data.items?.[0]?.volumeInfo;
      if (info) {
        sourcesUsed.push('Google Books');
        sourceUrl = sourceUrl || info.previewLink || info.infoLink || '';
        coverUrl = coverUrl || (info.imageLinks?.thumbnail ? info.imageLinks.thumbnail.replace(/^http:/, 'https:') : '');
        if (info.description) snippets.push(`Google Books synopsis: ${String(info.description).slice(0, 600)}`);
        if (Array.isArray(info.categories)) topics.push(...info.categories.slice(0, 5));
      }
    }

    if (olRes.status === 'fulfilled' && olRes.value.ok) {
      const data = await olRes.value.json();
      const doc = data.docs?.[0];
      if (doc) {
        sourcesUsed.push('Open Library');
        if (!sourceUrl && doc.key) sourceUrl = `https://openlibrary.org${doc.key}`;
        if (!coverUrl && doc.cover_i) coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`;
        if (Array.isArray(doc.first_sentence) && doc.first_sentence[0]) {
          snippets.push(`Opening excerpt: ${doc.first_sentence[0]}`);
        }
        if (Array.isArray(doc.subject)) {
          topics.push(...doc.subject.slice(0, 6));
        }
      }
    }

    if (doabRes.status === 'fulfilled' && doabRes.value.ok) {
      const doabList = await doabRes.value.json().catch(() => null);
      const book = Array.isArray(doabList) ? doabList[0] : null;
      if (book) {
        sourcesUsed.push('DOAB Open Access');
        if (!sourceUrl && book.handle) sourceUrl = `https://directory.doabooks.org/handle/${book.handle}`;
        const desc = (book.metadata || []).find((m) => m.key === 'dc.description.abstract')?.value;
        if (desc) snippets.push(`DOAB Open Textbook: ${String(desc).slice(0, 450)}`);
      }
    }

    if (iaRes.status === 'fulfilled' && iaRes.value.ok) {
      const iaData = await iaRes.value.json().catch(() => null);
      const doc = iaData?.response?.docs?.[0];
      if (doc) {
        sourcesUsed.push('Internet Archive');
        if (!sourceUrl && doc.identifier) sourceUrl = `https://archive.org/details/${doc.identifier}`;
        if (doc.description) {
          const descStr = Array.isArray(doc.description) ? doc.description[0] : doc.description;
          snippets.push(`Archive.org: ${String(descStr).slice(0, 400)}`);
        }
      }
    }

    if (wbRes.status === 'fulfilled' && wbRes.value.ok) {
      const wbData = await wbRes.value.json().catch(() => null);
      const hit = wbData?.query?.search?.[0];
      if (hit) {
        sourcesUsed.push('Wikibooks');
        if (!sourceUrl && hit.title) {
          sourceUrl = `https://en.wikibooks.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
        }
        if (hit.snippet) {
          snippets.push(`Wikibooks: ${String(hit.snippet).replace(/<[^>]+>/g, '').slice(0, 350)}`);
        }
      }
    }

    if (sourcesUsed.length === 0) {
      return {
        fetchedFrom: 'Not Found',
        sourceUrl: '',
        coverUrl: '',
        topics: [],
        summary: "Sorry, we can't find the book. I will give important topics if you have conceptual data.",
        notFound: true,
        fetchedAt: new Date(),
      };
    }

    const uniqueTopics = Array.from(new Set(topics)).slice(0, 8);
    const summary =
      snippets.join('\n') ||
      (uniqueTopics.length ? `Topics covered in ${cleanTitle}: ${uniqueTopics.join(', ')}` : `Verified metadata for ${cleanTitle}`);

    return {
      fetchedFrom: sourcesUsed.join(' + '),
      sourceUrl,
      coverUrl,
      summary: summary.slice(0, 900),
      topics: uniqueTopics,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeSvgMarkup(rawSvg) {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  const match = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) return '';
  return match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/javascript:/gi, '');
}

async function generateStudentFriendlyExplanation({
  syllabus,
  topic,
  subtopicTitle,
  textbookTitle,
  language = 'English',
  level = 'Beginner',
}) {
  const validLang = ['English', 'Telugu', 'Hindi'].includes(language) ? language : 'English';
  const validLevel = ['Beginner', 'Intermediate', 'Advanced'].includes(level) ? level : 'Beginner';
  const effectiveBook = String(textbookTitle || 'Standard Curriculum / General Syllabus Mode').trim();
  const cacheKey = makeCacheKey(
    syllabus._id,
    topic.id,
    subtopicTitle,
    effectiveBook,
    validLang,
    validLevel,
    'v16-gunshot-3line'
  );

  // Gather or reuse online textbook metadata without requiring PDF upload
  const bookRecord = (syllabus.textbooks || []).find(
    (b) => b.title?.toLowerCase() === effectiveBook.toLowerCase()
  );
  let onlineSource = bookRecord?.onlineSource?.fetchedFrom ? bookRecord.onlineSource : null;
  if (!onlineSource && !effectiveBook.toLowerCase().includes('standard curriculum')) {
    onlineSource = await Promise.race([
      fetchOnlineTextbookContext(effectiveBook, bookRecord?.author || '', syllabus.subjectName),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (onlineSource && bookRecord) {
      bookRecord.onlineSource = onlineSource;
      await syllabus.save().catch(() => null);
    }
  }

  const retrieval = retrieveTextbookContextForSubtopic({
    syllabus,
    bookTitle: effectiveBook,
    subtopicId: topic.id,
    subtopicTitle,
  });

  const centralizedKnowledge = await searchApprovedTextbooks({
    subject: syllabus.subjectName || '',
    topic: topic.title || '',
    subtopic: subtopicTitle,
    preferredBooks: [effectiveBook, ...(syllabus.textbooks || []).map((b) => b.title)].filter(Boolean),
    limit: 12,
  }).catch(() => ({
    verificationStatus: 'not_verified',
    passages: [],
    matchedBook: null,
    missingSupportNote: 'This topic is not sufficiently covered in the currently available approved textbooks.',
  }));

  const extractedDocs =
    centralizedKnowledge.passages && centralizedKnowledge.passages.length > 0
      ? await extractAndCacheDiagramsForPassages({
          passages: centralizedKnowledge.passages,
          topicTitle: subtopicTitle,
        }).catch(() => [])
      : [];

  const originalDiagrams = extractedDocs.map((d) => ({
    diagramId: String(d._id),
    imagePath: `/textbook-library/diagrams/${d._id}/image`,
    bookTitle: d.bookTitle,
    edition: d.edition || '',
    chapterTitle: d.chapterTitle || '',
    pageNumber: d.pageNumber,
    figureLabel: d.figureLabel || `Page ${d.pageNumber}`,
    caption: d.caption || '',
    width: d.width || 0,
    height: d.height || 0,
    componentExplanation: d.componentExplanation || null,
  }));

  const sourceMap = new Map();
  for (const p of centralizedKnowledge.passages || []) {
    const key = `${p.bookTitle}::${p.chapterTitle}`;
    if (!sourceMap.has(key)) {
      sourceMap.set(key, {
        bookTitle: p.bookTitle,
        edition: p.edition || '',
        chapterTitle: p.chapterTitle || '',
        pageNumbers: [],
      });
    }
    const entry = sourceMap.get(key);
    if (p.pageNumber && !entry.pageNumbers.includes(p.pageNumber)) {
      entry.pageNumbers.push(p.pageNumber);
    }
  }
  const multipleTextbookSources = Array.from(sourceMap.values());

  const hasCentralizedPassages = centralizedKnowledge.passages && centralizedKnowledge.passages.length > 0;
  const verificationBadge = hasCentralizedPassages
    ? {
        status: centralizedKnowledge.verificationStatus,
        label: `Verified by: ${centralizedKnowledge.matchedBook.bookTitle}`,
        bookTitle: centralizedKnowledge.matchedBook.bookTitle,
        edition: centralizedKnowledge.matchedBook.edition || '',
        chapterTitle: centralizedKnowledge.matchedBook.chapterTitle || '',
        pageNumbers: centralizedKnowledge.matchedBook.pageNumbers || [],
        supportingPassages: centralizedKnowledge.passages.slice(0, 4).map((p) => ({
          bookTitle: p.bookTitle,
          edition: p.edition,
          chapterTitle: p.chapterTitle,
          pageNumber: p.pageNumber,
          excerpt: p.excerpt,
          score: p.score,
        })),
        missingSupportNote: centralizedKnowledge.missingSupportNote || '',
      }
    : retrieval.covered
    ? {
        status: 'partially_verified',
        label: `Verified by: ${effectiveBook}`,
        bookTitle: effectiveBook,
        edition: bookRecord?.edition || '',
        chapterTitle: retrieval.citations[0]?.chapterTitle || '',
        pageNumbers: retrieval.citations.map((c) => c.pageNumber).filter(Boolean),
        supportingPassages: retrieval.citations.map((c) => ({
          bookTitle: effectiveBook,
          edition: bookRecord?.edition || '',
          chapterTitle: c.chapterTitle,
          pageNumber: c.pageNumber,
          excerpt: c.excerpt,
          score: 0.7,
        })),
        missingSupportNote: 'Grounded in your uploaded textbook PDF.',
      }
    : {
        status: 'not_verified',
        label: 'Not Verified in Approved Textbooks',
        bookTitle: '',
        edition: '',
        chapterTitle: '',
        pageNumbers: [],
        supportingPassages: [],
        missingSupportNote:
          centralizedKnowledge.missingSupportNote ||
          'This topic is not sufficiently covered in the currently available approved textbooks.',
      };

  const cached = (syllabus.explanationCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached && cached.source === 'gemini' && cached.simpleExplanation) {
    cached.hitCount = (cached.hitCount || 1) + 1;
    await syllabus.save();
    return {
      explanation: cached,
      cached: true,
      onlineSource,
      textbookCitations: retrieval.citations,
      groundingMode: retrieval.groundingMode,
      retrievalMessage: retrieval.message,
      verificationBadge: cached.verificationBadge || verificationBadge,
    };
  }

  let payload = null;
  let source = 'fallback';

  if (isAnyAiConfigured()) {
    try {
      const onlineContextBlock = onlineSource && !onlineSource.notFound
        ? `\nOnline Textbook Reference (${onlineSource.fetchedFrom}):\n${onlineSource.summary}${onlineSource.topics?.length ? `\nBook Topics: ${onlineSource.topics.join(', ')}` : ''}`
        : '';
      const approvedKnowledgeBlock = hasCentralizedPassages
        ? `\nAPPROVED CENTRALIZED TEXTBOOK PASSAGES (STRICT GROUNDING SOURCE — USE THESE FACTS & TERMINOLOGY):\n${centralizedKnowledge.passages
            .map((p) => `[${p.bookTitle} (${p.edition}), ${p.chapterTitle}, p. ${p.pageNumber}]: ${p.excerpt}`)
            .join('\n\n')}`
        : '';
      const verifiedPdfBlock = retrieval.covered
        ? `\nVerified Uploaded Textbook Excerpts:\n${retrieval.citations
            .map((c) => `[${c.chapterTitle}, p. ${c.pageNumber}]: ${c.excerpt}`)
            .join('\n')}`
        : '';

      const levelGuidance =
        validLevel === 'Beginner'
          ? 'BEGINNER LEVEL (CONCISE EXAM BASELINE — SMALLEST DATA VOLUME OF THE 3 LEVELS): Keep all headings populated, but keep explanations crisp, simple, and focused on minimum exam-ready essentials (~130-170 words in simpleExplanation, 4-5 detailedWorking steps, 1-2 simple practicalExamples, 4 terminology terms, 2 advantages/disadvantages, 4 quickRevision bullets, 2 checkYourUnderstanding items).'
          : validLevel === 'Intermediate'
          ? 'INTERMEDIATE LEVEL (MEDIUM TEXTBOOK DEPTH — MORE DATA THAN BEGINNER, LESS THAN ADVANCED): Keep all headings populated with standard university textbook depth, formal terminology, and thorough walkthroughs (~260-340 words in simpleExplanation, 6 detailedWorking steps, 2 full practicalExamples, 6 terminology terms, 3-4 advantages/disadvantages, 5-6 quickRevision bullets, 3 checkYourUnderstanding items).'
          : 'ADVANCED LEVEL (MAXIMUM DEPTH & HIGHEST DATA VOLUME — MORE DATA THAN BOTH BEGINNER AND INTERMEDIATE): Keep all headings populated and provide the most comprehensive, in-depth master coverage including formal invariants, complexity/trade-offs, edge cases, and system design (~420-550+ words in simpleExplanation, 7-9 detailedWorking steps, 3-4 detailed practicalExamples including edge cases, 7-10 terminology terms, 4-5 advantages/disadvantages, 6-8 quickRevision bullets, 4 checkYourUnderstanding items).';

      const prompt = `You are MindForge AI's Master Textbook Teacher.
Teach "${subtopicTitle}" (under "${topic.title}" in "${syllabus.subjectName}") using the terminology, notation, and structure of "${effectiveBook}".${approvedKnowledgeBlock}${verifiedPdfBlock}${onlineContextBlock}
Language: ${validLang}.
${levelGuidance}

TEACHING RULES:
1. CONSISTENT HEADINGS ACROSS ALL 3 LEVELS: Always populate ALL applicable headings in the JSON schema (topicIntroduction, prerequisites, simpleExplanation, realLifeAnalogy, detailedWorking, practicalExamples, terminology, advantages, disadvantages, applications, commonMistakes, examPreparation, quickRevision, checkYourUnderstanding).
2. STRICT DATA VOLUME ORDER: Beginner (concise minimum exam-ready baseline) < Intermediate (medium textbook detail) < Advanced (most detailed & comprehensive). Follow the exact counts and word targets specified in ${validLevel} above.
3. Explain every technical term BEFORE using it, and wrap critical keywords/rules in **bold** (markdown) so students can scan key terms quickly.
4. Do NOT fabricate textbook page numbers or direct quotations.
5. NEVER use raw LaTeX dollar-sign or backslash commands (no $...$ or \\text{} or \\frac{}). Always write clean, readable plain text & Unicode symbols (e.g., 470 Ω, 1 kΩ, 50 mA, I = V / R, P = I²R).
6. For "checkYourUnderstanding": For each question, give a DIRECT, gun-shot answer (never tell the student to "refer/review/check in the notes above"). Specify "type": "problem" (if numerical/calculation/derivation) with "solutionSteps": ["Given: ...", "Formula: ...", "Calculation: ...", "Result: ..."], OR "type": "conceptual" with "explanation" as a direct, self-contained 3-line conceptual explanation (Line 1: core principle, Line 2: why/how it happens, Line 3: exam takeaway).
5. For "diagram": ONLY set "hasDiagram": true if a visual diagram genuinely helps teach "${subtopicTitle}". Provide 3-6 labeled nodes and directed edges, plus "diagramExplanation" explaining every component and arrow.
6. For "examDiagram": In ADDITION to the block diagram, if students are asked to draw a neat labelled diagram in university exams for "${subtopicTitle}" (e.g., ER diagram with entity/attribute/relationship shapes, Three-Schema layered architecture, B+ Tree, process states, network topology), set "hasExamDiagram": true and provide exam-accurate shapes ("rect" | "oval" | "diamond" | "cylinder" | "layer" | "circle"), numbered callout labels, "labelingChecklist" (exact labels needed for full exam marks), and "drawingSteps" (how to draw it neatly on paper).

Return ONLY valid JSON:
{
  "headline": "1 crisp summary sentence",
  "learningObjectives": ["Objective 1", "Objective 2"],
  "topicIntroduction": {
    "whatIsIt": "Clear plain-English definition",
    "whyLearnIt": "Why students need this",
    "problemSolved": "What concrete problem it solves"
  },
  "prerequisites": [{ "term": "Basic term needed first", "explanation": "Simple 1-line explanation" }],
  "basicConcepts": [{ "name": "Fundamental Concept", "explanation": "Beginner-friendly explanation" }],
  "subtopicsCovered": [{ "title": "Subtopic Name", "explanation": "Detailed subtopic explanation" }],
  "formulasAndDerivations": [{ "name": "Formula Name", "formula": "Readable Unicode formula", "explanation": "Logic & symbol meanings" }],
  "comparisonTables": [{ "title": "Comparison Table", "headers": ["Aspect", "Option A", "Option B"], "rows": [["Speed", "Fast", "Moderate"]] }],
  "simpleExplanation": "Thorough, beginner-friendly step-by-step explanation (3-5 paragraphs)",
  "realLifeAnalogy": "Relatable everyday analogy",
  "detailedWorking": ["Step 1: ...", "Step 2: ...", "Step 3: ..."],
  "practicalExamples": [
    {
      "title": "Example 1 title",
      "input": "Starting scenario/data",
      "steps": ["Intermediate step 1", "Intermediate step 2"],
      "result": "Final answer/outcome"
    }
  ],
  "diagram": {
    "hasDiagram": true,
    "title": "Figure title",
    "caption": "1-sentence caption",
    "type": "flowchart | architecture | tree | table | comparison",
    "nodes": [{ "id": "n1", "label": "Component (2-5 words)", "sublabel": "Role" }],
    "edges": [{ "from": "n1", "to": "n2", "label": "Relationship" }]
  },
  "diagramExplanation": "Detailed explanation of every box and arrow in the diagram",
  "examDiagram": {
    "hasExamDiagram": true,
    "title": "Neat Labelled Exam Diagram: ...",
    "diagramKind": "er_diagram | layered_architecture | tree_structure | table_schema | labelled_diagram",
    "elements": [
      { "id": "e1", "shape": "rect | oval | diamond | cylinder | layer | circle", "label": "Exact exam label", "sublabel": "Optional key/detail", "callout": "1" }
    ],
    "connections": [
      { "from": "e1", "to": "e2", "label": "1:N / arrow label", "style": "arrow | solid | dashed" }
    ],
    "labelingChecklist": ["Label 1 to write in exam", "Label 2 to write in exam"],
    "drawingSteps": ["Step 1: Draw ...", "Step 2: Label ..."]
  },
  "terminology": [{ "term": "Technical word", "definition": "Simple definition" }],
  "advantages": ["Advantage 1", "Advantage 2"],
  "disadvantages": ["Limitation 1", "Limitation 2"],
  "applications": ["Real-world system 1", "Real-world system 2"],
  "commonMistakes": [{ "mistake": "Common beginner error", "correction": "Correct understanding" }],
  "examPreparation": {
    "definitions": ["2-mark definition"],
    "shortQuestions": ["Likely 2-mark question"],
    "longQuestions": ["Likely 10-mark essay question"],
    "rememberPoints": ["Key exam point"]
  },
  "quickRevision": ["Bullet 1", "Bullet 2", "Bullet 3"],
  "checkYourUnderstanding": [
    {
      "type": "problem | conceptual",
      "question": "Clear question using plain text & Unicode units (no raw LaTeX)",
      "answer": "Final crisp answer",
      "solutionSteps": ["If problem: Step 1 (Formula)...", "Step 2 (Substitute values)...", "Step 3 (Final result)"],
      "explanation": "If conceptual: MUST be a gun-shot 3-line explanation separated by \\n (Line 1: Direct core principle. \\nLine 2: Exact mechanism/why. \\nLine 3: Exam takeaway). Zero fluff."
    }
  ],
  "textbookExplanation": "Formal textbook-aligned summary",
  "intuition": "Same as realLifeAnalogy",
  "coreExplanation": "Same as simpleExplanation",
  "keyPoints": ["Key point 1", "Key point 2", "Key point 3"],
  "formulaOrExample": "Worked example/formula summary",
  "commonMistake": "Top common mistake",
  "examTip": "Top exam tip",
  "quickCheckQuestion": { "question": "1 check question", "answer": "Answer", "reason": "Why" }
}`;

      const textbookDiagramRef = retrieveOrExtractTextbookDiagram({
        syllabus,
        bookTitle: effectiveBook,
        subtopicTitle,
        topicTitle: topic.title,
      });

      const [response, technicalDiagram] = await Promise.all([
        generateWithTimeout({
          contents: prompt,
          config: { responseMimeType: 'application/json' },
          timeoutMs: 45000,
        }),
        generateTechnicalDiagram({
          subject: syllabus.subjectName,
          topic: topic.title,
          subtopic: subtopicTitle,
          textbookTitle: effectiveBook,
          textbookRef: textbookDiagramRef,
        }).catch(() => ({ requiresDiagram: false })),
      ]);

      const parsed = safeParseJson(response.text);
      if (parsed && (parsed.simpleExplanation || parsed.textbookExplanation || parsed.coreExplanation)) {
        const rawNodes = Array.isArray(parsed.diagram?.nodes) ? parsed.diagram.nodes.slice(0, 6) : [];
        const rawEdges = Array.isArray(parsed.diagram?.edges) ? parsed.diagram.edges.slice(0, 8) : [];
        const hasDiagram = Boolean(parsed.diagram?.hasDiagram && rawNodes.length >= 2);
        const simple = String(parsed.simpleExplanation || parsed.coreExplanation || parsed.textbookExplanation || '');
        const analogy = String(parsed.realLifeAnalogy || parsed.intuition || '');

        const rawExamEls = Array.isArray(parsed.examDiagram?.elements) ? parsed.examDiagram.elements.slice(0, 10) : [];
        const rawExamConns = Array.isArray(parsed.examDiagram?.connections) ? parsed.examDiagram.connections.slice(0, 14) : [];
        const hasExamDiagram = Boolean(parsed.examDiagram?.hasExamDiagram && rawExamEls.length >= 2);
        const allowedShapes = ['rect', 'oval', 'diamond', 'cylinder', 'layer', 'circle'];

        const levelCaps =
          validLevel === 'Beginner'
            ? { objectives: 2, concepts: 2, subtopics: 2, formulas: 1, tables: 1, steps: 4, examples: 1, terms: 4, pros: 2, mistakes: 2, rev: 4, checks: 2 }
            : validLevel === 'Intermediate'
            ? { objectives: 4, concepts: 4, subtopics: 4, formulas: 3, tables: 2, steps: 6, examples: 2, terms: 6, pros: 3, mistakes: 3, rev: 6, checks: 4 }
            : { objectives: 6, concepts: 6, subtopics: 6, formulas: 5, tables: 3, steps: 9, examples: 4, terms: 10, pros: 5, mistakes: 5, rev: 8, checks: 6 };

        payload = {
          level: validLevel,
          headline: String(parsed.headline || `${subtopicTitle} (${validLevel})`),
          learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives.slice(0, levelCaps.objectives).map(String) : [],
          basicConcepts: Array.isArray(parsed.basicConcepts) ? parsed.basicConcepts.slice(0, levelCaps.concepts) : [],
          subtopicsCovered: Array.isArray(parsed.subtopicsCovered) ? parsed.subtopicsCovered.slice(0, levelCaps.subtopics) : [],
          formulasAndDerivations: Array.isArray(parsed.formulasAndDerivations) ? parsed.formulasAndDerivations.slice(0, levelCaps.formulas) : [],
          comparisonTables: Array.isArray(parsed.comparisonTables) ? parsed.comparisonTables.slice(0, levelCaps.tables) : [],
          originalDiagrams,
          multipleTextbookSources,
          topicIntroduction: {
            whatIsIt: String(parsed.topicIntroduction?.whatIsIt || ''),
            whyLearnIt: String(parsed.topicIntroduction?.whyLearnIt || ''),
            problemSolved: String(parsed.topicIntroduction?.problemSolved || ''),
          },
          prerequisites: Array.isArray(parsed.prerequisites) ? parsed.prerequisites.slice(0, levelCaps.pros + 2) : [],
          simpleExplanation: simple,
          realLifeAnalogy: analogy,
          detailedWorking: Array.isArray(parsed.detailedWorking) ? parsed.detailedWorking.slice(0, levelCaps.steps).map(String) : [],
          practicalExamples: Array.isArray(parsed.practicalExamples) ? parsed.practicalExamples.slice(0, levelCaps.examples) : [],
          diagramExplanation: String(parsed.diagramExplanation || ''),
          technicalDiagram: technicalDiagram || null,
          examDiagram: {
            hasExamDiagram,
            title: hasExamDiagram ? String(parsed.examDiagram?.title || `Neat Labelled Diagram: ${subtopicTitle}`) : '',
            diagramKind: String(parsed.examDiagram?.diagramKind || 'labelled_diagram'),
            elements: hasExamDiagram
              ? rawExamEls.map((el, i) => ({
                  id: String(el.id || `e${i + 1}`),
                  shape: allowedShapes.includes(el.shape) ? el.shape : 'rect',
                  label: String(el.label || `Part ${i + 1}`).slice(0, 42),
                  sublabel: String(el.sublabel || '').slice(0, 42),
                  callout: String(el.callout || i + 1),
                }))
              : [],
            connections: hasExamDiagram
              ? rawExamConns.map((c) => ({
                  from: String(c.from || 'e1'),
                  to: String(c.to || 'e2'),
                  label: String(c.label || '').slice(0, 28),
                  style: ['arrow', 'solid', 'dashed'].includes(c.style) ? c.style : 'arrow',
                }))
              : [],
            labelingChecklist: Array.isArray(parsed.examDiagram?.labelingChecklist)
              ? parsed.examDiagram.labelingChecklist.slice(0, 8).map(String)
              : [],
            drawingSteps: Array.isArray(parsed.examDiagram?.drawingSteps)
              ? parsed.examDiagram.drawingSteps.slice(0, 6).map(String)
              : [],
          },
          terminology: Array.isArray(parsed.terminology) ? parsed.terminology.slice(0, levelCaps.terms) : [],
          advantages: Array.isArray(parsed.advantages) ? parsed.advantages.slice(0, levelCaps.pros).map(String) : [],
          disadvantages: Array.isArray(parsed.disadvantages) ? parsed.disadvantages.slice(0, levelCaps.pros).map(String) : [],
          applications: Array.isArray(parsed.applications) ? parsed.applications.slice(0, levelCaps.pros + 1).map(String) : [],
          commonMistakes: Array.isArray(parsed.commonMistakes) ? parsed.commonMistakes.slice(0, levelCaps.mistakes) : [],
          examPreparation: {
            definitions: Array.isArray(parsed.examPreparation?.definitions) ? parsed.examPreparation.definitions.slice(0, levelCaps.pros).map(String) : [],
            shortQuestions: Array.isArray(parsed.examPreparation?.shortQuestions) ? parsed.examPreparation.shortQuestions.slice(0, levelCaps.pros + 1).map(String) : [],
            longQuestions: Array.isArray(parsed.examPreparation?.longQuestions) ? parsed.examPreparation.longQuestions.slice(0, levelCaps.pros).map(String) : [],
            rememberPoints: Array.isArray(parsed.examPreparation?.rememberPoints) ? parsed.examPreparation.rememberPoints.slice(0, levelCaps.rev).map(String) : [],
          },
          quickRevision: Array.isArray(parsed.quickRevision) ? parsed.quickRevision.slice(0, levelCaps.rev).map(String) : [],
          checkYourUnderstanding: Array.isArray(parsed.checkYourUnderstanding) ? parsed.checkYourUnderstanding.slice(0, levelCaps.checks) : [],
          sourceAttribution: {
            syllabusDerived: `${syllabus.subjectName} — ${topic.title} (${subtopicTitle})`,
            textbookDerived: retrieval.covered
              ? `Verified PDF excerpts from ${effectiveBook} (${retrieval.citations.map((c) => `p.${c.pageNumber}`).join(', ')})`
              : `Aligned with ${effectiveBook} (bibliographic reference only)`,
            aiSupplementary: `AI-generated ${validLevel} explanation & examples (${response.provider || 'ai'})`,
          },
          textbookExplanation: String(parsed.textbookExplanation || simple),
          intuition: analogy,
          coreExplanation: simple,
          keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 6).map(String) : [],
          formulaOrExample: String(parsed.formulaOrExample || ''),
          commonMistake: String(parsed.commonMistake || parsed.commonMistakes?.[0]?.mistake || ''),
          examTip: String(parsed.examTip || parsed.examPreparation?.rememberPoints?.[0] || ''),
          diagram: {
            hasDiagram,
            title: hasDiagram ? String(parsed.diagram?.title || `Figure: ${subtopicTitle}`) : '',
            caption: hasDiagram ? String(parsed.diagram?.caption || '') : '',
            type: String(parsed.diagram?.type || 'flowchart'),
            svgMarkup: '',
            nodes: hasDiagram
              ? rawNodes.map((n, i) => ({
                  id: String(n.id || `n${i + 1}`),
                  label: String(n.label || `Step ${i + 1}`).slice(0, 42),
                  sublabel: String(n.sublabel || '').slice(0, 48),
                }))
              : [],
            edges: hasDiagram
              ? rawEdges.map((e) => ({
                  from: String(e.from || 'n1'),
                  to: String(e.to || 'n2'),
                  label: String(e.label || '').slice(0, 28),
                }))
              : [],
          },
          handwrittenNotes: {
            title: `${subtopicTitle} — Quick Notes`,
            marginNote: 'Revise key rules!',
            bullets: Array.isArray(parsed.quickRevision) ? parsed.quickRevision.slice(0, 10).map(String) : [],
            diagramSketchNote: '',
          },
          quickCheckQuestion: {
            question: String(parsed.quickCheckQuestion?.question || parsed.checkYourUnderstanding?.[0]?.question || ''),
            answer: String(parsed.quickCheckQuestion?.answer || parsed.checkYourUnderstanding?.[0]?.answer || ''),
            reason: String(parsed.quickCheckQuestion?.reason || parsed.checkYourUnderstanding?.[0]?.explanation || ''),
          },
        };
        source = 'gemini';
      }
    } catch (err) {
      console.warn('AI deep explanation failed, using fallback:', err.message);
    }
  }

  if (!payload) {
    payload = {
      level: validLevel,
      originalDiagrams,
      multipleTextbookSources,
      headline: `${subtopicTitle} is a core exam concept within ${topic.title} (${syllabus.subjectName}).`,
      topicIntroduction: {
        whatIsIt: `**${subtopicTitle}** is a fundamental topic under **${topic.title}** in **${syllabus.subjectName}**.`,
        whyLearnIt: `Understanding **${subtopicTitle}** is essential for solving both conceptual 2-mark questions and structured 10-mark university exam problems.`,
        problemSolved: `It provides a systematic method to model, analyze, or optimize operations within **${topic.title}**.`,
      },
      prerequisites: [
        { term: topic.title, explanation: `Core foundation required before studying **${subtopicTitle}**.` },
        { term: syllabus.subjectName, explanation: `Basic terminology and notation from **${effectiveBook}**.` },
      ],
      simpleExplanation: `In **${effectiveBook}**, **${subtopicTitle}** is covered under **${topic.title}** (${validLevel} level). Start by identifying the core inputs, the governing rule or invariant, and the expected output.\n\nClick **Regenerate** to fetch the full AI-expanded multi-paragraph walkthrough when the AI service is available.`,
      realLifeAnalogy: `Connect **${subtopicTitle}** back to an everyday structured workflow where clear rules prevent errors and save effort.`,
      detailedWorking: [
        `Identify the input parameters and prerequisites for **${subtopicTitle}**.`,
        `Apply the primary rule or transformation defined in **${topic.title}**.`,
        `Verify intermediate states against constraints and boundary conditions.`,
        `Produce and validate the final result for correctness.`,
      ],
      practicalExamples: [
        {
          title: `Standard Exam Walkthrough: ${subtopicTitle}`,
          input: `Sample problem scenario from ${topic.title}`,
          steps: [`Set up the initial state`, `Apply ${subtopicTitle} step by step`, `Verify the final state`],
          result: `Clean, exam-ready solution`,
        },
      ],
      terminology: [
        { term: subtopicTitle, definition: `Key concept under ${topic.title} in ${syllabus.subjectName}.` },
        { term: topic.title, definition: `Parent unit/topic governing ${subtopicTitle}.` },
      ],
      advantages: [`Improves correctness and clarity in **${topic.title}**`, `Frequently tested in university exams`],
      disadvantages: [`Requires careful attention to prerequisites and boundary cases`],
      applications: [`Core systems and problem-solving in **${syllabus.subjectName}**`],
      commonMistakes: [
        {
          mistake: `Skipping boundary conditions or mixing up **${subtopicTitle}** with adjacent concepts.`,
          correction: `Always state the formal definition and verify constraints first.`,
        },
      ],
      examPreparation: {
        definitions: [`Define **${subtopicTitle}** with its primary purpose in **${topic.title}**.`],
        shortQuestions: [`What is **${subtopicTitle}**? (2 Marks)`, `List two key advantages of **${subtopicTitle}**. (2 Marks)`],
        longQuestions: [`Explain **${subtopicTitle}** in detail with a neat diagram and worked example. (10 Marks)`],
        rememberPoints: [`State formal definition clearly`, `Include at least one worked example and labelled diagram`],
      },
      quickRevision: [
        `**${subtopicTitle}** belongs to **${topic.title}**`,
        `Review prerequisites before applying rules`,
        `Practice at least one worked example and neat labelled diagram for exams`,
      ],
      checkYourUnderstanding: [
        {
          question: `What is the primary purpose of ${subtopicTitle} in ${topic.title}?`,
          answer: `${subtopicTitle} provides a structured mechanism to handle problems in ${topic.title} reliably.`,
          explanation: `Focus on its definition, working steps, and constraints.`,
        },
      ],
      textbookExplanation: `In ${effectiveBook}, ${subtopicTitle} is covered under ${topic.title}. Live AI generation timed out or is temporarily rate-limited—click Regenerate to retry for the full textbook explanation.`,
      intuition: `Connect ${subtopicTitle} back to the core problem ${topic.title} solves in ${syllabus.subjectName}.`,
      coreExplanation: `AI explanation is temporarily unavailable right now. Please click Regenerate in a few seconds for the complete ${validLang} breakdown.`,
      keyPoints: [
        `Definition & role of ${subtopicTitle}`,
        `Key rules and conditions in ${topic.title}`,
        `Worked examples from ${effectiveBook}`,
      ],
      formulaOrExample: `Review one worked example of ${subtopicTitle} in ${effectiveBook}.`,
      commonMistake: `Skipping boundary conditions or mixing up ${subtopicTitle} with related concepts.`,
      examTip: `Expect conceptual definitions, comparisons, or short problem-solving questions.`,
      diagram: {
        hasDiagram: false,
        title: '',
        caption: '',
        type: 'flowchart',
        svgMarkup: '',
        nodes: [],
        edges: [],
      },
      handwrittenNotes: {
        title: `${subtopicTitle} — Key Points`,
        marginNote: `IMP! Revise rules & edge cases`,
        bullets: [
          `Core Idea: ${subtopicTitle} (under ${topic.title})`,
          `Check prerequisites before applying the rule`,
          `Memorize standard definitions & notation from ${effectiveBook}`,
          `Watch out for edge cases & exceptions in exam problems`,
          `Practice at least 2 worked examples step by step`,
          `Compare with neighboring concepts to avoid confusion`,
        ],
        diagramSketchNote: '',
      },
      quickCheckQuestion: {
        question: `What is the primary purpose of ${subtopicTitle} in ${topic.title}?`,
        answer: `It solves a specific sub-problem within ${topic.title} using structured rules.`,
        reason: `Understanding the purpose helps avoid rote memorization mistakes.`,
      },
    };
  }

  const entry = {
    cacheKey,
    topicId: topic.id,
    subtopicTitle,
    textbookTitle: effectiveBook,
    language: validLang,
    ...payload,
    verificationBadge,
    source,
    hitCount: 1,
  };

  // Only persist genuine Gemini responses in cache so transient timeouts/rate-limits can recover cleanly
  if (source === 'gemini') {
    syllabus.explanationCache = (syllabus.explanationCache || []).filter((c) => c.cacheKey !== cacheKey);
    syllabus.explanationCache.push(entry);
    await syllabus.save();
  }

  return {
    explanation: entry,
    cached: false,
    onlineSource,
    textbookCitations: retrieval.citations,
    groundingMode: retrieval.groundingMode,
    retrievalMessage: retrieval.message,
    verificationBadge,
  };
}

async function generateSubtopicFlashcards(subjectName, topicTitle, subtopicTitle, textbookTitle) {
  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Create 6 concise, high-yield study flashcards for "${subtopicTitle}" (under "${topicTitle}" in "${subjectName}", aligned with "${textbookTitle}").
Return ONLY valid JSON:
{
  "cards": [
    { "id": "fc-1", "front": "Question or prompt", "back": "Clear, student-friendly answer", "topic": "${subtopicTitle}" }
  ]
}`;
      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 14000,
      });
      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.cards) && parsed.cards.length > 0) {
        return {
          cards: parsed.cards.slice(0, 8).map((c, idx) => ({
            id: String(c.id || `fc-${idx + 1}`),
            front: String(c.front || ''),
            back: String(c.back || ''),
            topic: subtopicTitle,
          })),
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini subtopic flashcards failed, using fallback:', err.message);
    }
  }

  return {
    cards: [
      {
        id: 'fc-1',
        front: `What is the core definition of ${subtopicTitle}?`,
        back: `${subtopicTitle} is a key sub-topic of ${topicTitle} in ${subjectName}. Review its definition in ${textbookTitle}.`,
        topic: subtopicTitle,
      },
      {
        id: 'fc-2',
        front: `Why is ${subtopicTitle} important in ${topicTitle}?`,
        back: `It connects foundational principles to practical exam problem-solving.`,
        topic: subtopicTitle,
      },
      {
        id: 'fc-3',
        front: `What is a common mistake students make in ${subtopicTitle}?`,
        back: `Confusing edge cases or skipping prerequisite assumptions from ${topicTitle}.`,
        topic: subtopicTitle,
      },
      {
        id: 'fc-4',
        front: `How is ${subtopicTitle} typically tested in exams?`,
        back: `Through short conceptual questions, worked traces, or direct applications.`,
        topic: subtopicTitle,
      },
    ],
    source: 'fallback',
  };
}

async function getOrGenerateSubtopicAction({
  syllabus,
  topic,
  subtopicTitle,
  actionType,
  textbookTitle,
}) {
  const validActions = ['quiz', 'flashcards', 'mindmap', 'animation'];
  if (!validActions.includes(actionType)) {
    const err = new Error(`Unsupported actionType: ${actionType}`);
    err.statusCode = 400;
    throw err;
  }

  const effectiveBook = String(
    textbookTitle || syllabus.selectedTextbookTitle || 'Standard Curriculum / General Syllabus Mode'
  ).trim();
  const cacheKey = makeCacheKey(syllabus._id, topic.id, subtopicTitle, actionType, effectiveBook);

  const cached = (syllabus.subtopicActionsCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached) {
    return { payload: cached.payload, cached: true, source: cached.source };
  }

  let payload = null;
  let source = 'gemini';

  if (actionType === 'quiz') {
    const result = await generateQuizQuestions({
      subjectName: syllabus.subjectName,
      conceptName: subtopicTitle,
      difficulty: 'Intermediate',
      count: 5,
      materialContext: `Syllabus Topic: ${topic.title}. Textbook: ${effectiveBook}.`,
    });
    payload = { questions: result.questions || [] };
    source = result.source || 'gemini';
  } else if (actionType === 'flashcards') {
    const result = await generateSubtopicFlashcards(
      syllabus.subjectName,
      topic.title,
      subtopicTitle,
      effectiveBook
    );
    payload = { cards: result.cards };
    source = result.source;
  } else if (actionType === 'mindmap') {
    const result = await generateMindMap({
      subject: syllabus.subjectName,
      topic: subtopicTitle,
      instructions: `Focus on ${topic.title} as covered in ${effectiveBook}.`,
    });
    payload = { tree: result.tree };
    source = result.source || 'gemini';
  } else if (actionType === 'animation') {
    const result = await generateVideoOverview({
      subject: syllabus.subjectName,
      topic: subtopicTitle,
      level: 'Intermediate',
      durationMinutes: 2,
      language: 'English',
    });
    payload = result;
    source = result.source || 'gemini';
  }

  syllabus.subtopicActionsCache.push({
    cacheKey,
    topicId: topic.id,
    subtopicTitle,
    actionType,
    textbookTitle: effectiveBook,
    payload,
    source,
  });
  await syllabus.save();

  return { payload, cached: false, source };
}

async function getOrGenerateTextbookPreview({ syllabus, book }) {
  const bookTitle = String(book?.title || '').trim();
  const cacheKey = makeCacheKey(syllabus._id, 'preview', bookTitle);
  const cached = (syllabus.textbookPreviewsCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached) {
    return { preview: cached, cached: true };
  }

  const client = getGeminiClient();
  const syllabusTopicsList = (syllabus.topics || [])
    .slice(0, 10)
    .map((t) => t.title)
    .join(', ');

  let data = null;
  let source = 'fallback';

  if (client && bookTitle) {
    try {
      const prompt = `Provide a concise, student-friendly academic preview of the textbook "${bookTitle}"${
        book?.author ? ` by ${book.author}` : ''
      } for the course "${syllabus.subjectName}" (syllabus topics: ${syllabusTopicsList || 'core topics'}).

Return ONLY valid JSON:
{
  "summary": "2-3 sentences describing the book's coverage, depth, and teaching style",
  "strengths": ["3 concise student-friendly strengths"],
  "bestFor": "1 sentence explaining which topics or learning goals this book excels at",
  "chaptersCovered": ["4 to 6 key chapters/sections from this book that match the syllabus"],
  "sampleStudyTip": "1 practical tip on how to study effectively using this textbook"
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 14000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.summary) {
        data = {
          summary: String(parsed.summary),
          strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4).map(String) : [],
          bestFor: String(parsed.bestFor || ''),
          chaptersCovered: Array.isArray(parsed.chaptersCovered)
            ? parsed.chaptersCovered.slice(0, 6).map(String)
            : [],
          sampleStudyTip: String(parsed.sampleStudyTip || ''),
        };
        source = 'gemini';
      }
    } catch (err) {
      console.warn('Gemini textbook preview failed, using fallback:', err.message);
    }
  }

  if (!data) {
    data = {
      summary: `${bookTitle}${book?.author ? ` by ${book.author}` : ''} is a ${
        book?.category === 'reference' ? 'reference book' : 'core textbook'
      } listed in your ${syllabus.subjectName} syllabus.`,
      strengths: [
        'Covers core definitions and foundational theory for exam preparation',
        'Provides structured examples aligned with university units',
        'Useful for building conceptual clarity across syllabus topics',
      ],
      bestFor: `Students studying ${syllabus.subjectName} who want structured chapter-by-chapter coverage.`,
      chaptersCovered: (syllabus.topics || []).slice(0, 5).map((t) => t.title),
      sampleStudyTip: 'Read the chapter summary and worked examples first, then test yourself using MindForge Quizzes.',
    };
  }

  const entry = {
    cacheKey,
    textbookTitle: bookTitle,
    ...data,
    source,
  };
  syllabus.textbookPreviewsCache.push(entry);
  await syllabus.save();

  return { preview: entry, cached: false };
}

async function getOrGenerateShortNotes({
  syllabus,
  topic,
  subtopicTitle,
  textbookTitle,
  language = 'English',
}) {
  const validLang = ['English', 'Telugu', 'Hindi'].includes(language) ? language : 'English';
  const selectedTextbooks = String(
    textbookTitle || syllabus.selectedTextbookTitle || 'Standard Curriculum / General Syllabus Mode'
  ).trim();
  const cacheKey = makeCacheKey(syllabus._id, topic.id, subtopicTitle, selectedTextbooks, validLang, 'short-notes-v2-textbook-only');

  const cached = (syllabus.shortNotesCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached && cached.source === 'gemini') {
    return { shortNotes: cached, cached: true };
  }

  const bookRecord = (syllabus.textbooks || []).find(
    (b) => b.title?.toLowerCase() === selectedTextbooks.toLowerCase()
  );
  const retrieval = retrieveTextbookContextForSubtopic({
    syllabus,
    bookTitle: selectedTextbooks,
    subtopicId: topic.id,
    subtopicTitle,
  });
  const textbookExcerpt = retrieval.covered
    ? retrieval.citations.map((c) => `[${c.chapterTitle}, p.${c.pageNumber}] ${c.excerpt}`).join('\n')
    : bookRecord?.onlineSource?.summary || (syllabus.extractedText || '').slice(0, 1200) || 'Not provided';

  const client = getGeminiClient();
  let data = null;
  let source = 'fallback';

  if (client) {
    try {
      const prompt = `You are an expert study-note creator for MindForge AI.
Generate concise, exam-ready **short notes** for ONE sub-topic, styled to look like neat, student-friendly handwritten notebook notes.

INPUTS:
- Subject: ${syllabus.subjectName}
- Topic: ${topic.title}
- Sub-topic: ${subtopicTitle}
- Selected Textbook(s): ${selectedTextbooks}
- Textbook Excerpt / Notes Context (if available): ${textbookExcerpt}
- Output Language: ${validLang}  (English | Telugu | Hindi)

STRICT CONSTRAINTS:
1. SOURCE RESTRICTION: Pull all definitions, terminology, notation, formulas, and explanations strictly from the **Selected Textbook(s)** (and provided excerpt, if any). Do NOT bring in unrelated external frameworks or contradictory notation from other books. If a detail is not covered in the selected textbook excerpt, keep it brief and consistent with standard coverage of that specific textbook.
2. HANDWRITTEN SHORT-NOTE STYLE:
   - Keep every point crisp, scannable, and easy to memorize—no long paragraphs.
   - Use short cues, arrows (->), key symbols, boxed formulas, and brief memory hooks (e.g., "Remember:", "Imp:", "Ex:").
   - Write all visible notes in ${validLang} while keeping standard formulas/symbols untouched.
3. FLOWCHARTS & DIAGRAMS:
   - If the sub-topic has a process, lifecycle, architecture, comparison, hierarchy, or decision flow typically shown in the selected textbook, include 1-2 clean **Mermaid.js** diagrams (\`flowchart TD\`, \`graph LR\`, or \`sequenceDiagram\`).
   - Keep node labels short (2-5 words) so diagrams render cleanly on mobile screens.
   - If no diagram naturally applies, return an empty \`diagrams\` array.
4. Output strictly valid JSON with NO markdown code fences and NO extra prose outside the JSON.

REQUIRED JSON SCHEMA:
{
  "title": "Sub-topic title in ${validLang}",
  "sourceBook": "${selectedTextbooks}",
  "language": "${validLang}",
  "summaryLine": "1-line crisp definition from the selected textbook",
  "bulletNotes": [
    {
      "tag": "DEF | KEY | RULE | EX | IMP",
      "text": "Short, notebook-style point (max 1-2 short lines)"
    }
  ],
  "formulas": [
    {
      "label": "Formula name",
      "expression": "Exact textbook notation",
      "meaning": "Brief 1-line variable key"
    }
  ],
  "diagrams": [
    {
      "title": "Diagram / Flowchart title",
      "type": "flowchart | diagram | hierarchy",
      "mermaidCode": "flowchart TD\\n  A[Start] --> B[Step]"
    }
  ],
  "quickMemoryTrick": "One short mnemonic or exam tip in ${validLang}",
  "pageStyleHint": "ruled-paper | dot-grid"
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 32000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.summaryLine && Array.isArray(parsed.bulletNotes)) {
        const validTags = new Set(['DEF', 'KEY', 'RULE', 'EX', 'IMP']);
        data = {
          title: String(parsed.title || subtopicTitle),
          sourceBook: String(parsed.sourceBook || selectedTextbooks),
          language: validLang,
          summaryLine: String(parsed.summaryLine),
          bulletNotes: parsed.bulletNotes.slice(0, 12).map((b) => ({
            tag: validTags.has(String(b?.tag || '').toUpperCase()) ? String(b.tag).toUpperCase() : 'KEY',
            text: String(b?.text || ''),
          })),
          formulas: Array.isArray(parsed.formulas)
            ? parsed.formulas.slice(0, 5).map((f) => ({
                label: String(f?.label || ''),
                expression: String(f?.expression || ''),
                meaning: String(f?.meaning || ''),
              }))
            : [],
          diagrams: Array.isArray(parsed.diagrams)
            ? parsed.diagrams
                .filter((d) => d && d.mermaidCode && String(d.mermaidCode).trim().length > 5)
                .slice(0, 2)
                .map((d) => ({
                  title: String(d.title || 'Flowchart'),
                  type: String(d.type || 'flowchart'),
                  mermaidCode: String(d.mermaidCode).trim(),
                }))
            : [],
          quickMemoryTrick: String(parsed.quickMemoryTrick || ''),
          pageStyleHint: parsed.pageStyleHint === 'dot-grid' ? 'dot-grid' : 'ruled-paper',
        };
        source = 'gemini';
      }
    } catch (err) {
      console.warn('Gemini handwritten short notes failed, using fallback:', err.message);
    }
  }

  if (!data) {
    data = {
      title: subtopicTitle,
      sourceBook: selectedTextbooks,
      language: validLang,
      summaryLine: `${subtopicTitle} — core concept under ${topic.title} (${selectedTextbooks}).`,
      bulletNotes: [
        { tag: 'DEF', text: `${subtopicTitle} -> foundational topic in ${topic.title}.` },
        { tag: 'KEY', text: `Follow exact notation & definitions from ${selectedTextbooks}.` },
        { tag: 'RULE', text: `Verify prerequisites and boundary conditions before solving.` },
        { tag: 'IMP', text: `Frequently tested via short derivations, comparisons, or traces.` },
      ],
      formulas: [],
      diagrams: [],
      quickMemoryTrick: `Remember: Definition -> Rule -> Edge Case (${subtopicTitle}).`,
      pageStyleHint: 'ruled-paper',
    };
  }

  const entry = {
    cacheKey,
    topicId: topic.id,
    subtopicTitle,
    ...data,
    source,
  };

  if (source === 'gemini') {
    syllabus.shortNotesCache = (syllabus.shortNotesCache || []).filter((c) => c.cacheKey !== cacheKey);
    syllabus.shortNotesCache.push(entry);
    await syllabus.save();
  }

  return { shortNotes: entry, cached: false };
}

async function generateCheckUnderstandingQuestions({
  syllabus,
  topic,
  subtopicTitle,
  textbookTitle,
  language = 'English',
  level = 'Beginner',
  count = 5,
}) {
  const safeCount = Math.min(15, Math.max(1, Number.parseInt(count, 10) || 5));
  const validLang = ['English', 'Telugu', 'Hindi'].includes(language) ? language : 'English';
  const validLevel = ['Beginner', 'Intermediate', 'Advanced'].includes(level) ? level : 'Beginner';
  const effectiveBook = String(textbookTitle || 'Standard Curriculum / General Syllabus Mode').trim();

  if (isAnyAiConfigured()) {
    try {
      const prompt = `You are a supportive tutor for "${syllabus.subjectName}" (${effectiveBook}).
Generate EXACTLY ${safeCount} progressive "Check Your Understanding" self-test questions in ${validLang} for:
- Topic: ${topic.title}
- Sub-topic: ${subtopicTitle}
- Difficulty Level: ${validLevel}
${
  validLevel === 'Beginner'
    ? 'BEGINNER QUESTION DEPTH: Ask foundational definition, intuition, and simple 1-step conceptual/numerical questions suitable for first-time learners.'
    : validLevel === 'Intermediate'
    ? 'INTERMEDIATE QUESTION DEPTH: Ask standard university exam application, multi-step problem-solving, and comparison questions.'
    : 'ADVANCED QUESTION DEPTH: Ask deep analytical, edge-case, optimization/trade-off, derivation, and multi-concept synthesis questions.'
}

Progress from foundational concept checks to practical application / numerical problem-solving questions.
IMPORTANT FORMATTING & SOLUTION RULES:
1. NEVER use raw LaTeX dollar-sign or backslash commands (no $...$ or \\text{} or \\frac{}). Always write clean, readable plain text & Unicode symbols (e.g., 470 Ω, 1 kΩ, 50 mA, I = V / R, P = I²R).
2. Classify each question as "type": "problem" (numerical/calculation/derivation) or "type": "conceptual".
   - Give a DIRECT, gun-shot answer—NEVER say "check/review the notes or textbook above" as that wastes the student's time.
   - For "problem": provide "solutionSteps" (3–5 clear step-by-step working lines: Given, Formula, Substitution, Final Result).
   - For "conceptual": provide "explanation" as a gun-shot 3-line explanation separated by \\n (Line 1: Direct Principle. \\nLine 2: Exact Reason/Mechanism. \\nLine 3: Exam Takeaway). Zero fluff, zero filler.

Return ONLY valid JSON:
{
  "questions": [
    {
      "type": "problem | conceptual",
      "question": "Clear conceptual or numerical problem question",
      "answer": "Concise final answer",
      "solutionSteps": ["Step 1: ...", "Step 2: ..."],
      "explanation": "Clear 3-line conceptual explanation"
    }
  ]
}`;
      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 25000,
      });
      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        return {
          questions: parsed.questions.slice(0, safeCount).map((q, idx) => ({
            type: q.type === 'problem' ? 'problem' : 'conceptual',
            question: String(q.question || `Question ${idx + 1}`),
            answer: String(q.answer || ''),
            solutionSteps: Array.isArray(q.solutionSteps) ? q.solutionSteps.map(String) : [],
            explanation: String(q.explanation || ''),
          })),
          source: response.provider || 'gemini',
        };
      }
    } catch (err) {
      console.warn('AI check-understanding generation failed:', err.message);
    }
  }

  return {
    questions: Array.from({ length: safeCount }, (_, idx) => ({
      question: `Q${idx + 1}. Explain key aspect #${idx + 1} of ${subtopicTitle} in ${topic.title} with an example.`,
      answer: `Review the definition, working steps, and practical example of ${subtopicTitle} from ${effectiveBook}.`,
      explanation: `Focus on how ${subtopicTitle} solves problems in ${syllabus.subjectName}.`,
    })),
    source: 'fallback',
  };
}

module.exports = {
  makeCacheKey,
  paginateItems,
  parseSyllabusWithAI,
  inferSubtopicsForTopic,
  generateStudentFriendlyExplanation,
  generateCheckUnderstandingQuestions,
  getOrGenerateSubtopicAction,
  getOrGenerateTextbookPreview,
  getOrGenerateShortNotes,
};
