const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const ExtractedDiagram = require('../models/ExtractedDiagram');
const Textbook = require('../models/Textbook');
const { readPrivatePdf } = require('./textbookSecurityService');
const { isAnyAiConfigured, generateWithTimeout, getGeminiClient } = require('../config/gemini');
const { safeParseJson } = require('./aiService');

const DIAGRAM_STORAGE_DIR = process.env.DIAGRAM_STORAGE_DIR
  ? path.resolve(process.env.DIAGRAM_STORAGE_DIR)
  : path.resolve(__dirname, '../../storage/diagrams');

function ensureDiagramDir() {
  if (!fs.existsSync(DIAGRAM_STORAGE_DIR)) {
    fs.mkdirSync(DIAGRAM_STORAGE_DIR, { recursive: true });
  }
}

function readPrivateDiagramImage(storageKey) {
  if (!storageKey) return null;
  const safeName = path.basename(storageKey);
  const fullPath = path.join(DIAGRAM_STORAGE_DIR, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

/**
 * Renders a specific 1-based page from a PDF buffer to a high-resolution PNG using pdfjs-dist + @napi-rs/canvas.
 */
async function renderPdfPageToPng(pdfBuffer, pageNumber, scale = 2.0) {
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDoc = await loadingTask.promise;

  try {
    const safePage = Math.max(1, Math.min(pdfDoc.numPages, Number(pageNumber) || 1));
    const page = await pdfDoc.getPage(safePage);
    const viewport = page.getViewport({ scale });

    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext('2d');

    // Fill white background so transparent PDFs render crisply
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: context,
      viewport,
    }).promise;

    const pngBuffer = canvas.toBuffer('image/png');
    return {
      pngBuffer,
      width: canvas.width,
      height: canvas.height,
      pageNumber: safePage,
    };
  } finally {
    if (typeof pdfDoc.destroy === 'function') {
      await pdfDoc.destroy().catch(() => {});
    }
  }
}

function extractFigureCaptionFromText(text) {
  const match = String(text || '').match(/(?:Fig\.?|Figure|Diagram|Circuit|Table)\s*\d+(?:\.\d+)*\s*[:\-–.]?\s*([^\n]{4,120})/i);
  if (!match) return { figureLabel: '', caption: '' };
  return {
    figureLabel: match[0].split(/[:\-–]/)[0].trim().slice(0, 32),
    caption: match[0].trim().slice(0, 140),
  };
}

async function explainRenderedTextbookDiagram({ pngBuffer, bookTitle, chapterTitle, pageNumber, pageExcerpt, topicTitle }) {
  const client = getGeminiClient();
  if (client && pngBuffer && isAnyAiConfigured()) {
    try {
      const prompt = `You are explaining an ORIGINAL textbook page/diagram from "${bookTitle}" (${chapterTitle}, Page ${pageNumber}) for topic "${topicTitle}".
Page text excerpt:
${String(pageExcerpt || '').slice(0, 1200)}

STRICT RULES:
1. Explain ONLY diagrams, labels, symbols, and components actually visible on this page/diagram.
2. Do NOT invent components or labels not present in the source.
3. Explain in simple, beginner-friendly English.

Return ONLY valid JSON:
{
  "figureLabel": "e.g. Fig. 2.1 (or Page ${pageNumber} Diagram)",
  "caption": "Short descriptive caption of the diagram",
  "summary": "What the diagram represents and why it is important",
  "importance": "Why students must understand this diagram",
  "components": [
    {
      "name": "Component name shown in diagram",
      "meaning": "What its label/symbol means",
      "function": "What it does",
      "interaction": "How it connects to other parts"
    }
  ],
  "processExplanation": "How the complete process or relationship shown in the diagram works",
  "studentTakeaway": "What a student should remember for exams"
}`;

      const response = await generateWithTimeout({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: 'image/png', data: pngBuffer.toString('base64') } },
              { text: prompt },
            ],
          },
        ],
        config: { responseMimeType: 'application/json' },
        timeoutMs: 24000,
      });

      const parsed = safeParseJson(response.text);
      if (parsed && parsed.summary) {
        return {
          figureLabel: String(parsed.figureLabel || `Page ${pageNumber}`),
          caption: String(parsed.caption || ''),
          componentExplanation: {
            summary: String(parsed.summary || ''),
            importance: String(parsed.importance || ''),
            components: Array.isArray(parsed.components)
              ? parsed.components.slice(0, 10).map((c) => ({
                  name: String(c.name || ''),
                  meaning: String(c.meaning || ''),
                  function: String(c.function || ''),
                  interaction: String(c.interaction || ''),
                }))
              : [],
            processExplanation: String(parsed.processExplanation || ''),
            studentTakeaway: String(parsed.studentTakeaway || ''),
          },
        };
      }
    } catch (err) {
      console.warn('Gemini Vision diagram explanation failed:', err.message);
    }
  }

  const parsedCaption = extractFigureCaptionFromText(pageExcerpt);
  return {
    figureLabel: parsedCaption.figureLabel || `Page ${pageNumber}`,
    caption: parsedCaption.caption || `Original textbook illustration from ${bookTitle}, Page ${pageNumber}`,
    componentExplanation: {
      summary: `Original textbook figure/page from "${bookTitle}" (${chapterTitle}, Page ${pageNumber}).`,
      importance: `Shows the authentic textbook notation and layout for ${topicTitle}.`,
      components: [],
      processExplanation: String(pageExcerpt || '').slice(0, 350),
      studentTakeaway: `Compare the labels on Page ${pageNumber} with the step-by-step explanation above.`,
    },
  };
}

/**
 * Extracts and caches original textbook page/diagram PNGs for matched passages.
 * Never re-renders a page that is already cached in ExtractedDiagram.
 */
async function extractAndCacheDiagramsForPassages({ passages = [], topicTitle = '' }) {
  if (!Array.isArray(passages) || passages.length === 0) return [];

  // Prioritize passages that mention Fig./Figure/Diagram/Circuit/Table, then top-scoring passages
  const sorted = [...passages].sort((a, b) => {
    const aFig = /\b(fig\.?|figure|diagram|circuit|architecture|table|graph|chart)\b/i.test(a.excerpt || '') ? 1 : 0;
    const bFig = /\b(fig\.?|figure|diagram|circuit|architecture|table|graph|chart)\b/i.test(b.excerpt || '') ? 1 : 0;
    if (aFig !== bFig) return bFig - aFig;
    return (b.score || 0) - (a.score || 0);
  });

  // Deduplicate by (textbookId, pageNumber) and limit to top 3 pages per topic
  const targets = [];
  const seen = new Set();
  for (const p of sorted) {
    if (!p.textbookId || !p.pageNumber) continue;
    const key = `${String(p.textbookId)}-${p.pageNumber}`;
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push(p);
    if (targets.length >= 3) break;
  }

  ensureDiagramDir();
  const results = [];
  const pdfCache = new Map();

  for (const target of targets) {
    try {
      let existing = await ExtractedDiagram.findOne({
        textbookId: target.textbookId,
        pageNumber: target.pageNumber,
      }).lean();

      if (existing && readPrivateDiagramImage(existing.storageKey)) {
        results.push(existing);
        continue;
      }

      const tb = await Textbook.findById(target.textbookId).select('title edition subject storageKey accessLevel').lean();
      if (!tb || !tb.storageKey) continue;

      let pdfBuffer = pdfCache.get(String(tb._id));
      if (!pdfBuffer) {
        pdfBuffer = readPrivatePdf(tb.storageKey);
        if (!pdfBuffer) continue;
        pdfCache.set(String(tb._id), pdfBuffer);
      }

      const rendered = await renderPdfPageToPng(pdfBuffer, target.pageNumber, 2.0);
      const storageKey = `tb-${String(tb._id)}-p${rendered.pageNumber}.png`;
      fs.writeFileSync(path.join(DIAGRAM_STORAGE_DIR, storageKey), rendered.pngBuffer);

      const explained = await explainRenderedTextbookDiagram({
        pngBuffer: rendered.pngBuffer,
        bookTitle: tb.title,
        chapterTitle: target.chapterTitle || '',
        pageNumber: rendered.pageNumber,
        pageExcerpt: target.excerpt || '',
        topicTitle,
      });

      const doc = await ExtractedDiagram.findOneAndUpdate(
        { textbookId: tb._id, pageNumber: rendered.pageNumber },
        {
          $set: {
            bookTitle: tb.title,
            edition: tb.edition || '',
            subject: tb.subject,
            chapterTitle: target.chapterTitle || '',
            figureLabel: explained.figureLabel,
            caption: explained.caption,
            storageKey,
            width: rendered.width,
            height: rendered.height,
            mimeType: 'image/png',
            accessLevel: tb.accessLevel || 'public_indexed',
            componentExplanation: explained.componentExplanation,
          },
        },
        { upsert: true, new: true }
      ).lean();

      results.push(doc);
    } catch (err) {
      console.warn(`Diagram extraction failed for page ${target.pageNumber}:`, err.message);
    }
  }

  return results;
}

module.exports = {
  DIAGRAM_STORAGE_DIR,
  readPrivateDiagramImage,
  renderPdfPageToPng,
  extractAndCacheDiagramsForPassages,
};
