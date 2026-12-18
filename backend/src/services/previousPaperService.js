const { getGeminiClient, isAnyAiConfigured, generateWithTimeout } = require('../config/gemini');
const { safeParseJson } = require('./aiService');
const { retrieveTextbookContextForSubtopic } = require('./syllabusLibraryService');
const {
  retrieveOrExtractTextbookDiagram,
  generateTechnicalDiagram,
} = require('./technicalDiagramService');
const { searchApprovedTextbooks } = require('./knowledgeRetrievalService');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'using', 'based',
  'what', 'are', 'how', 'why', 'explain', 'discuss', 'define', 'write', 'short',
  'notes', 'briefly', 'suitable', 'example', 'examples', 'neat', 'diagram', 'list',
  'compare', 'contrast', 'describe', 'illustrate', 'various', 'different', 'types',
  'of', 'in', 'to', 'on', 'a', 'an', 'is', 'its', 'their', 'with',
]);

function tokenizeQuestion(text) {
  let normalized = String(text || '').toLowerCase();
  // Normalize common academic conceptual aliases without merging distinct topics
  normalized = normalized
    .replace(/\bfour properties of (?:database )?transactions?\b/g, 'acid properties transaction')
    .replace(/\b3[- ]?tier schema\b/g, 'three schema architecture')
    .replace(/\b3[- ]?schema\b/g, 'three schema architecture')
    .replace(/\be-?r model\b/g, 'entity relationship model')
    .replace(/\bdbms\b/g, 'database management system');

  return normalized
    .replace(/[^a-z0-9+]+/g, ' ')
    .split(/\s+/)
    .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function classifyMarks(rawMarks) {
  const num = Number(rawMarks);
  if (!Number.isFinite(num) || num <= 0) {
    return { marks: null, marksUncertain: true, category: 'uncertain' };
  }
  if (num === 2) {
    return { marks: 2, marksUncertain: false, category: '2_mark' };
  }
  return { marks: num, marksUncertain: false, category: 'essay' };
}

function findQuestionPage(pages, snippet) {
  if (!Array.isArray(pages) || pages.length === 0 || !snippet) return 1;
  const probe = String(snippet).trim().slice(0, 36).toLowerCase();
  for (const p of pages) {
    if (String(p.text || '').toLowerCase().includes(probe)) {
      return p.pageNumber || 1;
    }
  }
  return 1;
}

function heuristicExtractQuestions(text, pages = []) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const questions = [];
  let currentSection = '';
  let currentUnit = '';
  let orCounter = 0;
  let lastOrGroup = '';

  const marksRegex = /(?:\(|\[)\s*(\d{1,2})\s*(?:marks?|m)\s*(?:\)|\])\s*$/i;
  const trailingNumRegex = /\b(\d{1,2})\s*M\s*$/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^SECTION\s*[-\s]*[A-Z]/i.test(line) || /^PART\s*[-\s]*[A-Z]/i.test(line)) {
      currentSection = line;
      continue;
    }

    const unitMatch = line.match(/^(UNIT\s*[-\s]*[IVX\d]+)/i);
    if (unitMatch && line.length < 40) {
      currentUnit = unitMatch[1].toUpperCase();
      continue;
    }

    if (/^(?:\(?OR\)?|OR)$/i.test(line)) {
      if (questions.length > 0 && !questions[questions.length - 1].orGroupId) {
        orCounter += 1;
        lastOrGroup = `or-${orCounter}`;
        questions[questions.length - 1].orGroupId = lastOrGroup;
      }
      continue;
    }

    const qStart = line.match(/^(\d{1,2}(?:\.[a-z])?|[a-z]\))\s*[.)]?\s+(.+)$/i);
    if (qStart && qStart[2].length >= 6) {
      let qText = qStart[2].trim();
      let extractedMarks = null;

      const m1 = qText.match(marksRegex);
      const m2 = qText.match(trailingNumRegex);
      if (m1) {
        extractedMarks = Number(m1[1]);
        qText = qText.replace(marksRegex, '').trim();
      } else if (m2) {
        extractedMarks = Number(m2[1]);
        qText = qText.replace(trailingNumRegex, '').trim();
      } else if (/section\s*a|short\s*answer|part\s*a/i.test(currentSection)) {
        // Only mark uncertain if marks aren't explicitly written on the line
        extractedMarks = null;
      }

      const { marks, marksUncertain, category } = classifyMarks(extractedMarks);
      const isOrChoice = Boolean(lastOrGroup && questions.length > 0 && questions[questions.length - 1].orGroupId === lastOrGroup);
      const orGroupId = isOrChoice ? lastOrGroup : '';
      if (!isOrChoice) lastOrGroup = '';

      questions.push({
        id: `q-${questions.length + 1}`,
        questionNumber: qStart[1].replace(/[.)]/g, ''),
        sectionName: currentSection,
        mainQuestion: qText,
        subquestions: [],
        orGroupId,
        isOrChoice,
        marks,
        marksUncertain,
        category,
        explicitUnit: currentUnit,
        pageNumber: findQuestionPage(pages, qText),
      });
    }
  }

  return questions;
}

async function extractQuestionsFromPaper({ text, pages = [], subjectName = '', examYear = '' }) {
  const heuristic = heuristicExtractQuestions(text, pages);
  const client = getGeminiClient();
  const snippet = String(text || '').slice(0, 18000);

  if (client && snippet.length >= 20) {
    try {
      const prompt = `You are an academic Question Paper Extractor for MindForge AI.
Extract EVERY real question from the following university question paper for "${subjectName || 'Course'}"${examYear ? ` (${examYear})` : ''}.

STRICT RULES:
1. Preserve the ORIGINAL question wording as closely as possible. Do NOT invent or paraphrase questions.
2. Do NOT fabricate marks or unit numbers. If marks are not explicitly printed for a question, set "marks": null.
3. Preserve subquestions (e.g., (a), (b), (i), (ii)) in "subquestions": [...] under the main question.
4. Preserve OR choices: give both questions in an OR pair the same "orGroupId" (e.g. "or-1") and set "isOrChoice": true on the second choice.
5. Support all mark schemes (2 marks, 5, 8, 10, 12, etc.).

QUESTION PAPER TEXT:
${snippet}

Return ONLY valid JSON:
{
  "subjectCode": "",
  "questions": [
    {
      "questionNumber": "1",
      "sectionName": "SECTION A",
      "mainQuestion": "Exact question text",
      "subquestions": [],
      "orGroupId": "",
      "isOrChoice": false,
      "marks": 2,
      "explicitUnit": "UNIT-I"
    }
  ]
}`;

      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 24000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        const questions = parsed.questions
          .filter((q) => q && q.mainQuestion && String(q.mainQuestion).trim().length >= 4)
          .map((q, idx) => {
            const { marks, marksUncertain, category } = classifyMarks(q.marks);
            const mainQuestion = String(q.mainQuestion).trim();
            return {
              id: `q-${idx + 1}`,
              questionNumber: String(q.questionNumber || idx + 1).trim(),
              sectionName: String(q.sectionName || '').trim(),
              mainQuestion,
              subquestions: Array.isArray(q.subquestions) ? q.subquestions.map(String).filter(Boolean) : [],
              orGroupId: String(q.orGroupId || '').trim(),
              isOrChoice: Boolean(q.isOrChoice),
              marks,
              marksUncertain,
              category,
              explicitUnit: String(q.explicitUnit || '').trim(),
              pageNumber: findQuestionPage(pages, mainQuestion),
            };
          });

        return {
          subjectCode: String(parsed.subjectCode || '').trim(),
          questions,
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('Gemini question paper extraction failed, using heuristic fallback:', err.message);
    }
  }

  return {
    subjectCode: '',
    questions: heuristic,
    source: 'heuristic-fallback',
  };
}

function mapQuestionsToSyllabus({ questions = [], syllabus = null }) {
  if (!syllabus) {
    return questions.map((q) => ({
      ...q,
      mappedUnit: q.explicitUnit || '',
      mappedTopics: [],
      mappedSubtopics: [],
      mappingConfidence: q.explicitUnit ? 0.5 : 0,
      mappingStatus: 'needs_review',
    }));
  }

  const units = syllabus.units || [];
  const candidates = [];

  for (const u of units) {
    const unitLabel = [u.unitNumber, u.unitTitle].filter(Boolean).join(' – ');
    for (const t of u.topics || []) {
      const subTitles = (t.subtopics || []).map((s) => s.title);
      candidates.push({
        unitLabel,
        topicTitle: t.title,
        subtopics: subTitles,
        tokens: tokenizeQuestion(`${u.unitTitle} ${t.title} ${subTitles.join(' ')}`),
      });
    }
  }

  if (candidates.length === 0 && Array.isArray(syllabus.topics)) {
    for (const t of syllabus.topics) {
      candidates.push({
        unitLabel: t.unitLabel || 'Unit',
        topicTitle: t.title,
        subtopics: [],
        tokens: tokenizeQuestion(`${t.unitLabel || ''} ${t.title}`),
      });
    }
  }

  return questions.map((q) => {
    const qText = `${q.mainQuestion} ${(q.subquestions || []).join(' ')}`;
    const qTokens = tokenizeQuestion(qText);
    if (qTokens.length === 0 || candidates.length === 0) {
      return {
        ...q,
        mappedUnit: q.explicitUnit || '',
        mappedTopics: [],
        mappedSubtopics: [],
        mappingConfidence: 0,
        mappingStatus: 'needs_review',
      };
    }

    const qSet = new Set(qTokens);
    const scored = candidates.map((c) => {
      let hits = 0;
      for (const tok of c.tokens) {
        if (qSet.has(tok)) hits += 1;
      }
      // Bonus if exact subtopic phrase appears in the question
      const matchedSubs = c.subtopics.filter((s) => {
        const cleanSub = String(s).toLowerCase().trim();
        return cleanSub.length >= 4 && qText.toLowerCase().includes(cleanSub);
      });
      const score = Math.min(1, (hits / Math.max(2, qTokens.length)) + matchedSubs.length * 0.35);
      return { ...c, matchedSubs, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const best = scored[0];

    if (!best || best.score < 0.3) {
      return {
        ...q,
        mappedUnit: q.explicitUnit || '',
        mappedTopics: [],
        mappedSubtopics: [],
        mappingConfidence: Number((best?.score || 0).toFixed(2)),
        mappingStatus: 'needs_review',
      };
    }

    const topTopics = scored.filter((s) => s.score >= 0.35 && s.unitLabel === best.unitLabel).slice(0, 2);
    const mappedSubtopics = Array.from(
      new Set(topTopics.flatMap((t) => t.matchedSubs))
    );

    return {
      ...q,
      mappedUnit: best.unitLabel,
      mappedTopics: topTopics.map((t) => t.topicTitle),
      mappedSubtopics,
      mappingConfidence: Number(best.score.toFixed(2)),
      mappingStatus: best.score >= 0.45 ? 'mapped' : 'needs_review',
    };
  });
}

function jaccardSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

function analyzePapersAndQuestions(papers = [], syllabi = []) {
  const allEntries = [];
  for (const paper of papers) {
    for (const q of paper.questions || []) {
      allEntries.push({
        paperId: String(paper._id),
        paperTitle: paper.title,
        subjectName: paper.subjectName,
        examYear: paper.examYear || 'Unknown',
        semester: paper.semester || '',
        examType: paper.examType || '',
        question: q,
        tokens: tokenizeQuestion(q.mainQuestion),
      });
    }
  }

  // Group conceptually similar / repeated questions
  const groups = [];
  for (const entry of allEntries) {
    let matchedGroup = null;
    for (const g of groups) {
      if (g.subjectName.toLowerCase() !== entry.subjectName.toLowerCase()) continue;
      const sim = jaccardSimilarity(g.representativeTokens, entry.tokens);
      if (sim >= 0.52) {
        matchedGroup = g;
        break;
      }
    }

    if (matchedGroup) {
      matchedGroup.items.push(entry);
      if (entry.examYear && !matchedGroup.years.includes(entry.examYear)) {
        matchedGroup.years.push(entry.examYear);
      }
      if (entry.question.marks && !matchedGroup.marksList.includes(entry.question.marks)) {
        matchedGroup.marksList.push(entry.question.marks);
      }
    } else {
      groups.push({
        groupId: `sim-${groups.length + 1}`,
        subjectName: entry.subjectName,
        normalizedConcept: entry.question.mainQuestion,
        representativeTokens: entry.tokens,
        items: [entry],
        years: entry.examYear ? [entry.examYear] : [],
        marksList: entry.question.marks ? [entry.question.marks] : [],
      });
    }
  }

  const currentYear = new Date().getFullYear();
  const groupSummaryMap = new Map();

  const repeatedGroups = groups
    .map((g) => {
      const occurrences = g.items.length;
      const distinctYears = g.years.filter((y) => y !== 'Unknown').length;
      const latestYear = Math.max(
        0,
        ...g.years.map((y) => Number.parseInt(y, 10)).filter((n) => Number.isFinite(n))
      );
      const isRecent = latestYear >= currentYear - 2;
      const hasEssay = g.items.some((i) => i.question.category === 'essay');
      const hasTwoMark = g.items.some((i) => i.question.category === '2_mark');

      let importanceCategory = 'Less Frequently Asked';
      let reasoning = `Appeared ${occurrences} time(s) in uploaded papers.`;

      if (occurrences >= 3 || distinctYears >= 2) {
        importanceCategory = 'Frequently Asked';
        reasoning = `Asked ${occurrences} times across ${Math.max(1, distinctYears)} exam year(s).`;
      } else if (occurrences === 2) {
        importanceCategory = 'Repeated Questions';
        reasoning = `Repeated in ${Math.max(1, distinctYears)} exam year(s) with similar phrasing.`;
      } else if (hasEssay && (g.marksList[0] || 0) >= 8) {
        importanceCategory = 'Important Essay Questions';
        reasoning = `High-mark essay question (${g.marksList.join('/')} marks)${isRecent ? ', asked recently' : ''}.`;
      } else if (hasTwoMark && isRecent) {
        importanceCategory = 'Important 2-Mark Questions';
        reasoning = `Recent 2-mark short-answer concept (${latestYear || 'recent paper'}).`;
      } else if (isRecent) {
        importanceCategory = 'Recently Asked';
        reasoning = `Appeared in recent examination (${latestYear}).`;
      }

      const summary = {
        groupId: g.groupId,
        subjectName: g.subjectName,
        normalizedConcept: g.normalizedConcept,
        occurrences,
        years: g.years,
        marksList: g.marksList,
        units: Array.from(new Set(g.items.map((i) => i.question.mappedUnit).filter(Boolean))),
        topics: Array.from(new Set(g.items.flatMap((i) => i.question.mappedTopics || []))),
        variations: g.items.map((i) => ({
          paperId: i.paperId,
          paperTitle: i.paperTitle,
          questionId: i.question.id,
          text: i.question.mainQuestion,
          examYear: i.examYear,
          marks: i.question.marks,
        })),
        importanceCategory,
        reasoning,
      };

      for (const item of g.items) {
        groupSummaryMap.set(`${item.paperId}:${item.question.id}`, summary);
      }
      return summary;
    })
    .sort((a, b) => b.occurrences - a.occurrences);

  // Build analytics
  const unitCounts = new Map();
  const yearCounts = new Map();
  const topicCounts = new Map();
  let twoMarkCount = 0;
  let essayCount = 0;
  let uncertainCount = 0;

  for (const e of allEntries) {
    if (e.question.category === '2_mark') twoMarkCount += 1;
    else if (e.question.category === 'essay') essayCount += 1;
    else uncertainCount += 1;

    const u = e.question.mappedUnit || 'Unmatched / Needs Review';
    unitCounts.set(u, (unitCounts.get(u) || 0) + 1);

    const y = e.examYear || 'Unknown';
    yearCounts.set(y, (yearCounts.get(y) || 0) + 1);

    for (const t of e.question.mappedTopics || []) {
      topicCounts.set(t, (topicCounts.get(t) || 0) + 1);
    }
  }

  // Find syllabus topics with insufficient previous-paper coverage
  const uncoveredTopics = [];
  for (const syl of syllabi) {
    for (const t of syl.topics || []) {
      if (!topicCounts.has(t.title)) {
        uncoveredTopics.push({ subjectName: syl.subjectName, unitLabel: t.unitLabel, topic: t.title });
      }
    }
  }

  return {
    repeatedGroups: repeatedGroups.filter((g) => g.occurrences >= 2),
    allGroups: repeatedGroups,
    groupSummaryMap,
    analytics: {
      totalPapers: papers.length,
      totalQuestions: allEntries.length,
      twoMarkCount,
      essayCount,
      uncertainCount,
      unitDistribution: Array.from(unitCounts.entries()).map(([unit, count]) => ({ unit, count })),
      yearTrends: Array.from(yearCounts.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([year, count]) => ({ year, count })),
      topTopics: Array.from(topicCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([topic, count]) => ({ topic, count })),
      mostRepeated: repeatedGroups.filter((g) => g.occurrences >= 2).slice(0, 6),
      uncoveredTopics: uncoveredTopics.slice(0, 12),
      disclaimer:
        'Historical frequency highlights past examination patterns only and does not guarantee appearance in future exams.',
    },
  };
}

async function generateQuestionAnswer({ question, paper, syllabus, textbookTitle }) {
  const effectiveBook = String(
    textbookTitle ||
      syllabus?.selectedTextbookTitle ||
      syllabus?.textbooks?.find((b) => b.isRecommended)?.title ||
      'Course Textbook / AI-Assisted Mode'
  ).trim();

  const retrieval = syllabus
    ? retrieveTextbookContextForSubtopic({
        syllabus,
        bookTitle: effectiveBook,
        subtopicId: question.mappedSubtopics?.[0] || question.id,
        subtopicTitle: question.mainQuestion,
      })
    : { hasUploadedPdf: false, covered: false, citations: [], groundingMode: 'ai-assisted-bibliographic' };

  const isTwoMark = question.category === '2_mark' || question.marks === 2;
  const centralizedKnowledge = await searchApprovedTextbooks({
    subject: paper.subjectName || '',
    topic: question.mappedTopics?.[0] || '',
    subtopic: question.mainQuestion || '',
    preferredBooks: [effectiveBook],
    limit: 4,
  }).catch(() => ({ verificationStatus: 'not_verified', passages: [], matchedBook: null, missingSupportNote: '' }));

  const pyqVerificationBadge =
    centralizedKnowledge.passages?.length > 0
      ? {
          status: centralizedKnowledge.verificationStatus,
          label: `Verified by: ${centralizedKnowledge.matchedBook.bookTitle}`,
          bookTitle: centralizedKnowledge.matchedBook.bookTitle,
          edition: centralizedKnowledge.matchedBook.edition || '',
          chapterTitle: centralizedKnowledge.matchedBook.chapterTitle || '',
          pageNumbers: centralizedKnowledge.matchedBook.pageNumbers || [],
          supportingPassages: centralizedKnowledge.passages.slice(0, 3),
        }
      : {
          status: 'not_verified',
          label: 'Not Verified in Approved Textbooks',
          missingSupportNote: 'This topic is not sufficiently covered in the currently available approved textbooks.',
          supportingPassages: [],
        };

  if (isAnyAiConfigured()) {
    try {
      const textbookDiagramRef = syllabus
        ? retrieveOrExtractTextbookDiagram({
            syllabus,
            bookTitle: effectiveBook,
            subtopicTitle: question.mainQuestion,
            topicTitle: question.mappedTopics?.[0] || '',
          })
        : null;

      const citationContext = retrieval.covered
        ? `\nVerified Uploaded Textbook Excerpts:\n${retrieval.citations
            .map((c) => `[${c.chapterTitle}, p. ${c.pageNumber}]: ${c.excerpt}`)
            .join('\n')}`
        : '';

      const prompt = `You are MindForge AI's University Exam Answer Tutor.
Generate a ${isTwoMark ? 'concise, exam-ready 2-mark answer' : `structured ${question.marks || 10}-mark essay answer`} for this previous exam question:
Subject: ${paper.subjectName}
Question: "${question.mainQuestion}"
${question.subquestions?.length ? `Subquestions: ${question.subquestions.join('; ')}` : ''}
Target Textbook Style: "${effectiveBook}"
${citationContext}

RULES:
- Do NOT fabricate page numbers or textbook quotes.
- ${isTwoMark ? 'Keep it crisp: definition, 2-3 key points, and a 1-line example.' : 'Include introduction, formal definition, construction/working principle if applicable, detailed explanation with clear points, example, pros/cons if applicable, conclusion, and a clean Mermaid.js flowchart (flowchart TD) if helpful.'}

Return ONLY valid JSON:
{
  "introduction": "...",
  "definition": "...",
  "detailedExplanation": "...",
  "keyPoints": ["..."],
  "example": "...",
  "advantagesDisadvantages": "...",
  "conclusion": "...",
  "mermaidCode": ""
}`;

      const [response, technicalDiagram] = await Promise.all([
        generateWithTimeout({
          contents: prompt,
          config: { responseMimeType: 'application/json' },
          timeoutMs: 28000,
        }),
        generateTechnicalDiagram({
          subject: paper.subjectName,
          topic: question.mappedTopics?.[0] || paper.subjectName,
          subtopic: '',
          questionText: question.mainQuestion,
          textbookTitle: effectiveBook,
          textbookRef: textbookDiagramRef,
        }).catch(() => ({ requiresDiagram: false })),
      ]);

      const parsed = safeParseJson(response.text);
      if (parsed && (parsed.definition || parsed.detailedExplanation)) {
        return {
          textbookTitle: effectiveBook,
          groundingMode: retrieval.covered ? 'uploaded-textbook-pdf' : 'ai-assisted-bibliographic',
          citations: retrieval.citations || [],
          introduction: String(parsed.introduction || ''),
          definition: String(parsed.definition || ''),
          detailedExplanation: String(parsed.detailedExplanation || ''),
          keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.map(String) : [],
          example: String(parsed.example || ''),
          advantagesDisadvantages: String(parsed.advantagesDisadvantages || ''),
          conclusion: String(parsed.conclusion || ''),
          mermaidCode: String(parsed.mermaidCode || ''),
          technicalDiagram: technicalDiagram?.requiresDiagram ? technicalDiagram : null,
          verificationBadge: pyqVerificationBadge,
          sourceNote: retrieval.covered
            ? `Grounded in uploaded "${effectiveBook}" (${retrieval.citations.map((c) => `p. ${c.pageNumber}`).join(', ')}).`
            : `AI-generated exam answer aligned with "${effectiveBook}" (no textbook PDF uploaded; no page citations fabricated).`,
          generatedAt: new Date(),
        };
      }
    } catch (err) {
      console.warn('Gemini question answer generation failed, using fallback:', err.message);
    }
  }

  return {
    textbookTitle: effectiveBook,
    groundingMode: retrieval.covered ? 'uploaded-textbook-pdf' : 'ai-assisted-bibliographic',
    citations: retrieval.citations || [],
    introduction: `${question.mainQuestion} is a ${isTwoMark ? 'short-answer' : 'long-answer'} question from ${paper.subjectName}.`,
    definition: `Refer to the core definition in ${effectiveBook}${question.mappedUnit ? ` under ${question.mappedUnit}` : ''}.`,
    detailedExplanation: `Live AI generation is temporarily unavailable. Review the key steps, notation, and examples for this question in ${effectiveBook}.`,
    keyPoints: [
      'State the formal definition clearly first',
      'Include key properties, rules, or syntax',
      'Add a neat example or diagram where applicable',
    ],
    example: 'Include one standard worked example in your answer.',
    advantagesDisadvantages: '',
    conclusion: 'Summarize the main takeaway in 1-2 lines.',
    mermaidCode: '',
    sourceNote: `Fallback outline for "${effectiveBook}".`,
    generatedAt: new Date(),
  };
}

async function generateExamPractice({ papers = [], syllabus = null, subjectName = '', unitFilter = '', category = 'all', count = 5, mode = 'previous_papers' }) {
  const safeCount = Math.max(1, Math.min(25, Number(count) || 5));

  if (mode === 'previous_papers') {
    const pool = [];
    for (const p of papers) {
      if (subjectName && p.subjectName.toLowerCase() !== subjectName.toLowerCase()) continue;
      for (const q of p.questions || []) {
        if (unitFilter && q.mappedUnit !== unitFilter) continue;
        if (category !== 'all' && q.category !== category) continue;
        pool.push({
          id: `${p._id}-${q.id}`,
          sourceType: 'previous_paper',
          paperTitle: p.title,
          examYear: p.examYear,
          marks: q.marks,
          category: q.category,
          mappedUnit: q.mappedUnit,
          mainQuestion: q.mainQuestion,
          subquestions: q.subquestions || [],
        });
      }
    }
    return { mode: 'previous_papers', questions: pool.slice(0, safeCount) };
  }

  // AI-generated practice questions clearly marked as ai_generated
  const topicsList = (syllabus?.topics || [])
    .filter((t) => !unitFilter || t.unitLabel === unitFilter)
    .slice(0, 8)
    .map((t) => t.title)
    .join(', ');

  const client = getGeminiClient();
  if (client) {
    try {
      const prompt = `Generate ${safeCount} ${category === '2_mark' ? '2-mark short-answer' : category === 'essay' ? '10-mark essay' : 'mixed 2-mark and essay'} practice exam questions for "${subjectName || syllabus?.subjectName || 'Course'}" based on syllabus topics: ${topicsList || 'core syllabus topics'}.
Return ONLY valid JSON:
{
  "questions": [
    { "mainQuestion": "...", "marks": 2, "category": "2_mark", "mappedUnit": "" }
  ]
}`;
      const response = await generateWithTimeout({
        contents: prompt,
        config: { responseMimeType: 'application/json' },
        timeoutMs: 18000,
      });
      const parsed = safeParseJson(response.text);
      if (parsed && Array.isArray(parsed.questions)) {
        return {
          mode: 'ai_practice',
          questions: parsed.questions.slice(0, safeCount).map((q, idx) => ({
            id: `ai-prac-${idx + 1}`,
            sourceType: 'ai_generated',
            paperTitle: 'AI Practice Generator',
            examYear: 'Practice',
            marks: q.marks || (category === '2_mark' ? 2 : 10),
            category: q.category || (category === '2_mark' ? '2_mark' : 'essay'),
            mappedUnit: unitFilter || q.mappedUnit || '',
            mainQuestion: String(q.mainQuestion || ''),
            subquestions: [],
          })),
        };
      }
    } catch (err) {
      console.warn('Gemini practice generation failed:', err.message);
    }
  }

  return { mode: 'ai_practice', questions: [] };
}

module.exports = {
  tokenizeQuestion,
  classifyMarks,
  extractQuestionsFromPaper,
  mapQuestionsToSyllabus,
  analyzePapersAndQuestions,
  generateQuestionAnswer,
  generateExamPractice,
};
