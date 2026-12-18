const Textbook = require('../models/Textbook');
const TextbookChapter = require('../models/TextbookChapter');
const TextbookChunk = require('../models/TextbookChunk');
const TextbookProcessingJob = require('../models/TextbookProcessingJob');
const TextbookAuditLog = require('../models/TextbookAuditLog');
const { extractTextFromPdfBuffer } = require('./pdfService');
const { detectChaptersFromPages, findChapterForPage, tokenize } = require('./syllabusLibraryService');
const { readPrivatePdf, validateAndFetchPdfUrl, savePrivatePdf, computeSha256 } = require('./textbookSecurityService');

/**
 * Deterministic 64-dimensional normalized feature embedding so semantic similarity works
 * reliably across both Atlas and offline/in-memory environments without API rate limits.
 */
function computeLocalEmbedding(text, dims = 64) {
  const vec = new Array(dims).fill(0);
  const tokens = tokenize(text);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % dims;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => +(v / norm).toFixed(5));
}

function extractDefinitionsAndFormulas(text) {
  const lines = String(text || '').split(/\n+/);
  const definitions = [];
  const formulas = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 10 || trimmed.length > 260) continue;
    if (/\b(is defined as|refers to|means|definition|is a collection of|is the process of)\b/i.test(trimmed)) {
      definitions.push(trimmed);
    }
    if (/[=<>]|→|->|\b[A-Z]\s*\([^)]+\)\s*=/.test(trimmed) && trimmed.length < 160) {
      formulas.push(trimmed);
    }
  }
  return {
    definitions: definitions.slice(0, 5),
    formulas: formulas.slice(0, 5),
  };
}

async function appendJobLog(job, message, progress, level = 'info') {
  job.logs.push({ at: new Date(), level, message });
  if (typeof progress === 'number') job.progress = progress;
  await job.save().catch(() => null);
}

async function runTextbookIngestion(textbookId, jobId, inlineBuffer = null) {
  const textbook = await Textbook.findById(textbookId);
  const job = await TextbookProcessingJob.findById(jobId);
  if (!textbook || !job) return;

  try {
    job.status = 'processing';
    job.startedAt = new Date();
    job.attempts = (job.attempts || 0) + 1;
    await appendJobLog(job, 'Started asynchronous textbook ingestion pipeline.', 10);

    textbook.approvalStatus = 'processing';
    await textbook.save();

    let buffer = inlineBuffer;
    if (!buffer && textbook.storageKey) {
      buffer = readPrivatePdf(textbook.storageKey);
    }
    if (!buffer && textbook.sourceType === 'url' && textbook.sourceUrl) {
      await appendJobLog(job, `Fetching PDF from verified URL: ${textbook.sourceUrl}`, 20);
      const fetched = await validateAndFetchPdfUrl(textbook.sourceUrl);
      buffer = fetched.buffer;
      const hash = computeSha256(buffer);
      textbook.fileHash = hash;
      textbook.fileSizeBytes = buffer.length;
      textbook.storageKey = savePrivatePdf(buffer, hash);
      await textbook.save();
    }

    if (!buffer) {
      throw new Error('No PDF buffer or stored file found for textbook ingestion.');
    }

    await appendJobLog(job, 'Extracting page-by-page text (with OCR fallback if scanned)...', 35);
    const extracted = await extractTextFromPdfBuffer(buffer, { allowOcr: true });
    const pages = Array.isArray(extracted.pages) ? extracted.pages : [];
    if (pages.length === 0) {
      throw new Error('Could not extract readable text pages from the PDF.');
    }

    await appendJobLog(job, `Extracted ${pages.length} page(s). Detecting chapters & headings...`, 55);
    const detectedChapters = detectChaptersFromPages(pages);

    // Clear previous chapters/chunks on re-index
    await Promise.all([
      TextbookChapter.deleteMany({ textbookId: textbook._id }),
      TextbookChunk.deleteMany({ textbookId: textbook._id }),
    ]);

    const chapterDocs = await TextbookChapter.insertMany(
      detectedChapters.map((c, idx) => ({
        textbookId: textbook._id,
        chapterNumber: idx + 1,
        title: c.title,
        startPage: c.startPage,
        endPage: c.endPage,
      }))
    );

    await appendJobLog(job, `Detected ${chapterDocs.length} chapter(s). Chunking & indexing passages...`, 75);

    const chunkDocs = [];
    let chunkCounter = 0;
    for (const page of pages) {
      const pageText = String(page.text || '').trim();
      if (pageText.length < 20) continue;

      const chTitle = findChapterForPage(detectedChapters, page.pageNumber);
      const chDoc = chapterDocs.find((d) => d.title === chTitle) || chapterDocs[0];

      // Split each page into ~1100-char semantic chunks preserving exact page number
      for (let offset = 0; offset < pageText.length; offset += 1000) {
        const slice = pageText.slice(offset, offset + 1200).trim();
        if (slice.length < 25) continue;
        const { definitions, formulas } = extractDefinitionsAndFormulas(slice);
        const keywords = Array.from(new Set(tokenize(slice))).slice(0, 35);
        chunkDocs.push({
          textbookId: textbook._id,
          chapterId: chDoc?._id,
          bookTitle: textbook.title,
          edition: textbook.edition || '',
          subject: textbook.subject,
          chapterTitle: chTitle,
          pageNumber: page.pageNumber,
          chunkIndex: chunkCounter++,
          content: slice,
          definitions,
          formulas,
          keywords,
          embedding: computeLocalEmbedding(`${chTitle} ${slice}`),
        });
      }
    }

    if (chunkDocs.length === 0) {
      throw new Error('No indexable text chunks could be created from this PDF.');
    }

    await TextbookChunk.insertMany(chunkDocs);

    textbook.pageCount = pages.length;
    textbook.chapterCount = chapterDocs.length;
    textbook.chunkCount = chunkDocs.length;
    textbook.approvalStatus = 'indexed';
    textbook.isPublished = true;
    await textbook.save();

    job.status = 'indexed';
    job.completedAt = new Date();
    await appendJobLog(job, `Indexed ${chunkDocs.length} chunks across ${chapterDocs.length} chapters.`, 100);

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: job.triggeredBy || textbook.contributorId,
      actorRole: 'admin',
      action: 'indexed',
      details: `Indexed ${pages.length} pages, ${chapterDocs.length} chapters, ${chunkDocs.length} chunks.`,
    }).catch(() => null);
  } catch (err) {
    textbook.approvalStatus = 'failed';
    textbook.isPublished = false;
    await textbook.save().catch(() => null);

    job.status = 'failed';
    job.errorMessage = err.message;
    job.completedAt = new Date();
    await appendJobLog(job, `Ingestion failed: ${err.message}`, job.progress, 'error');

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: job.triggeredBy || textbook.contributorId,
      actorRole: 'admin',
      action: 'failed',
      details: err.message,
    }).catch(() => null);
  }
}

async function enqueueTextbookIngestion(textbookId, triggeredBy, inlineBuffer = null) {
  const job = await TextbookProcessingJob.create({
    textbookId,
    triggeredBy,
    status: 'queued',
    progress: 5,
    logs: [{ at: new Date(), level: 'info', message: 'Ingestion job queued.' }],
  });

  setImmediate(() => {
    runTextbookIngestion(textbookId, job._id, inlineBuffer).catch((e) => {
      console.error('Background textbook ingestion error:', e);
    });
  });

  return job;
}

module.exports = {
  computeLocalEmbedding,
  extractDefinitionsAndFormulas,
  runTextbookIngestion,
  enqueueTextbookIngestion,
};
