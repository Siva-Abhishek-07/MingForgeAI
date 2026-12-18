const crypto = require('crypto');
const { getGeminiClient, generateWithTimeout } = require('../config/gemini');
const {
  safeParseJson,
  generateQuizQuestions,
  generateMindMap,
  generateVideoOverview,
} = require('./aiService');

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

function heuristicExtractSyllabus(text, fallbackSubjectName) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const topics = [];
  const textbooks = [];
  let inBooksSection = false;

  for (const line of lines) {
    if (/^(text\s*books?|reference\s*books?|references|suggested\s*readings?)\b/i.test(line)) {
      inBooksSection = true;
      continue;
    }

    if (inBooksSection) {
      if (line.length >= 8 && line.length <= 180 && textbooks.length < 10) {
        const cleaned = line.replace(/^[\d.\-\•●▪\)\s]+/, '').trim();
        if (cleaned.length >= 6) {
          textbooks.push({
            title: cleaned,
            author: '',
            publisher: '',
            edition: '',
            category: /reference/i.test(line) ? 'reference' : 'textbook',
            isRecommended: textbooks.length === 0,
            recommendationReason:
              textbooks.length === 0
                ? 'Listed first as a primary syllabus textbook (fallback extraction).'
                : '',
          });
        }
      }
      continue;
    }

    const unitMatch = line.match(/^(Unit\s*[-\dIVX]+|Module\s*[-\dIVX]+|Chapter\s*[-\dIVX]+)\s*[:\-–.]?\s*(.+)$/i);
    if (unitMatch && topics.length < 20) {
      const title = unitMatch[2].trim();
      if (title.length >= 3) {
        topics.push({
          id: slugId(title, topics.length),
          unitLabel: unitMatch[1].trim(),
          title: title.slice(0, 120),
          order: topics.length + 1,
          source: 'pdf',
        });
      }
    }
  }

  if (topics.length === 0) {
    const candidateLines = lines
      .map((l) => l.replace(/^[\d.\-\•●▪\)\s]+/, '').trim())
      .filter((l) => l.length >= 5 && l.length <= 90 && !/^(syllabus|course|credits|objectives|outcomes)$/i.test(l))
      .slice(0, 8);
    candidateLines.forEach((title, idx) => {
      topics.push({
        id: slugId(title, idx),
        unitLabel: `Topic ${idx + 1}`,
        title,
        order: idx + 1,
        source: 'pdf',
      });
    });
  }

  if (topics.length === 0) {
    topics.push({
      id: 'core-syllabus-1',
      unitLabel: 'Unit 1',
      title: `${fallbackSubjectName || 'Course'} Fundamentals`,
      order: 1,
      source: 'pdf',
    });
  }

  return {
    subjectName: fallbackSubjectName || 'General Course',
    topics,
    textbooks,
    source: 'heuristic-fallback',
  };
}

async function parseSyllabusWithAI(text, fallbackSubjectName = '') {
  const client = getGeminiClient();
  const snippet = String(text || '').slice(0, 16000);

  if (client && snippet.length >= 20) {
    try {
      const prompt = `You are an academic syllabus parser for MindForge AI.
Analyze the following university/course Syllabus PDF text (which may have multi-column or noisy formatting).
Extract:
1. "subjectName": The course/subject name (fallback to "${fallbackSubjectName || 'Course'}" if unclear).
2. "topics": Array of units/chapters/topics ACTUALLY present in the syllabus (4-20 items), each with:
   { "unitLabel": string (e.g. "Unit 1" or "Module 2"), "title": string (concise topic title) }
3. "textbooks": Array of ALL textbooks AND reference books listed in the syllabus (empty array [] if none are listed), each with:
   { "title": string, "author": string, "publisher": string, "edition": string, "category": "textbook" | "reference", "isRecommended": boolean, "recommendationReason": string }
   Rules for textbooks:
   - Pick EXACTLY ONE single BEST textbook as "isRecommended": true (preferring student-friendliness, standard curriculum alignment, and clarity) and give a concise 1-2 sentence "recommendationReason".
   - All other books must have "isRecommended": false and "recommendationReason": "".
   - Do NOT invent books that are not in the PDF.

SYLLABUS TEXT:
${snippet}

Return ONLY valid JSON:
{
  "subjectName": "...",
  "topics": [{ "unitLabel": "...", "title": "..." }],
  "textbooks": [{ "title": "...", "author": "...", "publisher": "...", "edition": "...", "category": "textbook", "isRecommended": false, "recommendationReason": "" }]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 18000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.topics) && parsed.topics.length > 0) {
        const topics = parsed.topics
          .filter((t) => t && t.title && String(t.title).trim().length > 1)
          .slice(0, 24)
          .map((t, idx) => ({
            id: slugId(t.title, idx),
            unitLabel: String(t.unitLabel || `Unit ${idx + 1}`).trim().slice(0, 40),
            title: String(t.title).trim().slice(0, 140),
            order: idx + 1,
            source: 'pdf',
          }));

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
          : [];

        // Guarantee at most one recommended textbook, and at least one if textbooks exist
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
            textbooks[0].isRecommended = true;
            textbooks[0].recommendationReason =
              'Primary recommended textbook for clear concepts and exam-aligned examples.';
          }
        }

        return {
          subjectName: String(parsed.subjectName || fallbackSubjectName || 'General Course').trim(),
          topics,
          textbooks,
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini syllabus parsing failed, using heuristic fallback:', err.message);
    }
  }

  return heuristicExtractSyllabus(text, fallbackSubjectName);
}

async function inferSubtopicsForTopic({ syllabus, topic, textbookTitle }) {
  const effectiveBook = String(textbookTitle || 'Standard Curriculum / General Syllabus Mode').trim();
  const cacheKey = makeCacheKey(syllabus._id, topic.id, effectiveBook);

  const cached = (syllabus.inferredSubtopicsCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached && Array.isArray(cached.subtopics) && cached.subtopics.length > 0) {
    return {
      subtopics: cached.subtopics,
      cached: true,
      source: cached.source,
      textbookTitle: effectiveBook,
    };
  }

  const client = getGeminiClient();
  let subtopics = null;
  let source = 'fallback';

  if (client) {
    try {
      const prompt = `You are a curriculum designer helping a student study "${syllabus.subjectName}".
Selected Syllabus Topic: "${topic.unitLabel ? `${topic.unitLabel}: ` : ''}${topic.title}"
Reference Textbook Style: "${effectiveBook}"

Even though the short syllabus PDF may not list granular sub-topics, infer 5 to 8 logical, exam-oriented sub-topics that belong under this topic according to standard curriculum coverage and "${effectiveBook}".

Return ONLY valid JSON:
{
  "subtopics": [
    { "title": "Concise sub-topic name" }
  ]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 14000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.subtopics) && parsed.subtopics.length > 0) {
        subtopics = parsed.subtopics
          .filter((s) => s && s.title && String(s.title).trim().length > 1)
          .slice(0, 8)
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

    const [gbRes, olRes] = await Promise.allSettled([
      fetch(gbUrl, { signal: controller.signal }),
      fetch(olUrl, { signal: controller.signal }),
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

    if (sourcesUsed.length === 0) return null;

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
}) {
  const validLang = ['English', 'Telugu', 'Hindi'].includes(language) ? language : 'English';
  const effectiveBook = String(textbookTitle || 'Standard Curriculum / General Syllabus Mode').trim();
  const cacheKey = makeCacheKey(syllabus._id, topic.id, subtopicTitle, effectiveBook, validLang, 'v4-textbook-only');

  // Gather or reuse online textbook metadata (Google Books, Open Library, GitHub) without requiring PDF upload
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

  const cached = (syllabus.explanationCache || []).find((c) => c.cacheKey === cacheKey);
  if (cached && cached.source === 'gemini' && cached.textbookExplanation) {
    cached.hitCount = (cached.hitCount || 1) + 1;
    await syllabus.save();
    return { explanation: cached, cached: true, onlineSource };
  }

  const client = getGeminiClient();
  let payload = null;
  let source = 'fallback';

  if (client) {
    try {
      const onlineContextBlock = onlineSource
        ? `\nOnline Textbook Reference (${onlineSource.fetchedFrom}):\n${onlineSource.summary}${onlineSource.topics?.length ? `\nBook Topics: ${onlineSource.topics.join(', ')}` : ''}`
        : '';

      const prompt = `You are MindForge AI's Academic Textbook Tutor.
Explain the sub-topic "${subtopicTitle}" (under "${topic.title}" in "${syllabus.subjectName}") using ONLY the terminology, formal definitions, notation, examples, and structure of the selected textbook: "${effectiveBook}".${onlineContextBlock}
Respond ENTIRELY in ${validLang} (keep standard technical terms, formulas, and diagram labels in English if standard in "${effectiveBook}").

STRICT TEXTBOOK-ONLY RULES:
1. SOURCE RESTRICTION: Base every definition, formula, example, and diagram strictly on "${effectiveBook}". Do NOT introduce unrelated external frameworks, alternate notation from other textbooks, or outside blog concepts.
2. "diagram": ONLY set "hasDiagram": true if "${subtopicTitle}" has a standard diagram in "${effectiveBook}" (architecture, tree/graph, schema/table, state/process, or timeline). If it does NOT have a diagram in "${effectiveBook}", set "hasDiagram": false with empty "nodes": [] and "edges": [].
   When "hasDiagram": true, provide 3-6 topic-specific "nodes" and directed "edges" that match "${effectiveBook}"'s diagram.
3. "handwrittenNotes.bullets": Must be DIFFERENT from "textbookExplanation". Write 8 to 12 short, high-yield exam notebook bullet points (definitions, formulas, rules, comparisons, mnemonics, and edge cases) strictly from "${effectiveBook}".

Return ONLY valid JSON:
{
  "headline": "One concise summary sentence",
  "textbookExplanation": "Formal textbook-style explanation matching ${effectiveBook} (definitions, properties, steps, and notation in 2-3 paragraphs)",
  "intuition": "Relatable real-world analogy",
  "coreExplanation": "Simple student-friendly explanation",
  "keyPoints": ["3 to 5 core takeaways"],
  "formulaOrExample": "Concrete worked example or formula breakdown",
  "commonMistake": "One typical exam trap and how to avoid it",
  "examTip": "How this appears in exams",
  "diagram": {
    "hasDiagram": true,
    "title": "Figure title (e.g. Fig: ...)",
    "caption": "1-sentence caption",
    "type": "architecture | tree | table | timeline | flowchart",
    "nodes": [
      { "id": "n1", "label": "Topic-specific node (2-5 words)", "sublabel": "Optional detail" }
    ],
    "edges": [
      { "from": "n1", "to": "n2", "label": "Optional arrow label" }
    ]
  },
  "handwrittenNotes": {
    "title": "Short notebook heading",
    "marginNote": "Quick side-margin cue",
    "bullets": ["8 to 12 crisp, high-yield exam bullet points"],
    "diagramSketchNote": "1-line annotation if hasDiagram is true, else empty string"
  },
  "quickCheckQuestion": {
    "question": "1 short self-check question",
    "answer": "Correct answer",
    "reason": "1-2 sentence explanation"
  }
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 22000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.headline && (parsed.textbookExplanation || parsed.coreExplanation)) {
        const rawNodes = Array.isArray(parsed.diagram?.nodes) ? parsed.diagram.nodes.slice(0, 6) : [];
        const rawEdges = Array.isArray(parsed.diagram?.edges) ? parsed.diagram.edges.slice(0, 8) : [];
        const hasDiagram = Boolean(parsed.diagram?.hasDiagram && rawNodes.length >= 2);
        payload = {
          headline: String(parsed.headline),
          textbookExplanation: String(parsed.textbookExplanation || parsed.coreExplanation || ''),
          intuition: String(parsed.intuition || ''),
          coreExplanation: String(parsed.coreExplanation || parsed.textbookExplanation || ''),
          keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 6).map(String) : [],
          formulaOrExample: String(parsed.formulaOrExample || ''),
          commonMistake: String(parsed.commonMistake || ''),
          examTip: String(parsed.examTip || ''),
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
            title: String(parsed.handwrittenNotes?.title || `${subtopicTitle} — Quick Notes`),
            marginNote: String(parsed.handwrittenNotes?.marginNote || 'Revise key rules before exam!'),
            bullets: Array.isArray(parsed.handwrittenNotes?.bullets)
              ? parsed.handwrittenNotes.bullets.slice(0, 12).map(String)
              : [],
            diagramSketchNote: hasDiagram ? String(parsed.handwrittenNotes?.diagramSketchNote || '') : '',
          },
          quickCheckQuestion: {
            question: String(parsed.quickCheckQuestion?.question || ''),
            answer: String(parsed.quickCheckQuestion?.answer || ''),
            reason: String(parsed.quickCheckQuestion?.reason || ''),
          },
        };
        source = 'gemini';
      }
    } catch (err) {
      console.warn('Gemini syllabus explanation failed, using fallback:', err.message);
    }
  }

  if (!payload) {
    payload = {
      headline: `${subtopicTitle} is a key concept within ${topic.title}.`,
      textbookExplanation: `In ${effectiveBook}, ${subtopicTitle} is covered under ${topic.title}. Live AI generation timed out or is temporarily rate-limited—click a language tab or refresh to retry for the full textbook explanation.`,
      intuition: `Connect ${subtopicTitle} back to the core problem ${topic.title} solves in ${syllabus.subjectName}.`,
      coreExplanation: `AI explanation is temporarily unavailable right now. Please retry in a few seconds for the complete ${validLang} breakdown.`,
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
    source,
    hitCount: 1,
  };

  // Only persist genuine Gemini responses in cache so transient timeouts/rate-limits can recover cleanly
  if (source === 'gemini') {
    syllabus.explanationCache = (syllabus.explanationCache || []).filter((c) => c.cacheKey !== cacheKey);
    syllabus.explanationCache.push(entry);
    await syllabus.save();
  }

  return { explanation: entry, cached: false, onlineSource };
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
  const textbookExcerpt = bookRecord?.onlineSource?.summary || (syllabus.extractedText || '').slice(0, 1200) || 'Not provided';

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
        timeoutMs: 22000,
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

module.exports = {
  makeCacheKey,
  paginateItems,
  parseSyllabusWithAI,
  inferSubtopicsForTopic,
  generateStudentFriendlyExplanation,
  getOrGenerateSubtopicAction,
  getOrGenerateTextbookPreview,
  getOrGenerateShortNotes,
};
