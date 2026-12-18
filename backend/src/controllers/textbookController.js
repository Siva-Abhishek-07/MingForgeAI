const Textbook = require('../models/Textbook');
const TextbookChapter = require('../models/TextbookChapter');
const TextbookChunk = require('../models/TextbookChunk');
const TextbookProcessingJob = require('../models/TextbookProcessingJob');
const TextbookAuditLog = require('../models/TextbookAuditLog');
const ExtractedDiagram = require('../models/ExtractedDiagram');
const { readPrivateDiagramImage } = require('../services/textbookDiagramExtractorService');
const {
  verifyPdfSignature,
  computeSha256,
  validateAndFetchPdfUrl,
  savePrivatePdf,
  readPrivatePdf,
  deletePrivatePdf,
} = require('../services/textbookSecurityService');
const { enqueueTextbookIngestion } = require('../services/textbookIngestionService');

function isAdminRole(user) {
  return Boolean(user && user.role === 'admin');
}

async function submitTextbook(req, res, next) {
  try {
    const {
      title,
      authors,
      edition = '1st Edition',
      isbn = '',
      publisher = '',
      publicationYear,
      subject,
      branch = 'General',
      universityRelevance = '',
      sourceUrl = '',
      licenseType = 'open_access',
    } = req.body || {};

    if (!title || !String(title).trim() || !subject || !String(subject).trim()) {
      return res.status(400).json({ error: 'Book title and subject are required.' });
    }

    const parsedAuthors = Array.isArray(authors)
      ? authors.map(String).filter(Boolean)
      : String(authors || '')
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean);

    let buffer = null;
    let sourceType = 'upload';
    let finalUrl = '';
    let originalFileName = '';

    if (req.file && req.file.buffer) {
      const sig = verifyPdfSignature(req.file.buffer);
      if (!sig.valid) {
        return res.status(400).json({ error: sig.reason });
      }
      buffer = req.file.buffer;
      originalFileName = req.file.originalname || 'textbook.pdf';
    } else if (sourceUrl && String(sourceUrl).trim()) {
      sourceType = 'url';
      const fetched = await validateAndFetchPdfUrl(String(sourceUrl).trim());
      buffer = fetched.buffer;
      finalUrl = fetched.finalUrl;
      originalFileName = finalUrl.split('/').pop()?.split('?')[0] || 'remote-textbook.pdf';
    } else {
      return res.status(400).json({ error: 'Please upload a PDF file or provide a valid PDF URL.' });
    }

    const fileHash = computeSha256(buffer);

    // Duplicate book/edition/file detection
    const dupQuery = [{ fileHash }];
    if (isbn && String(isbn).trim()) {
      dupQuery.push({ isbn: String(isbn).trim(), edition: String(edition).trim() });
    }
    dupQuery.push({
      title: new RegExp(`^${String(title).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      edition: String(edition).trim(),
    });

    const existing = await Textbook.findOne({ $or: dupQuery, approvalStatus: { $ne: 'rejected' } });
    if (existing) {
      return res.status(409).json({
        error: `Duplicate textbook detected: "${existing.title}" (${existing.edition}) already exists with status "${existing.approvalStatus}".`,
      });
    }

    const storageKey = savePrivatePdf(buffer, fileHash);
    const adminDirect = isAdminRole(req.user);

    const textbook = await Textbook.create({
      title: String(title).trim(),
      authors: parsedAuthors,
      edition: String(edition).trim(),
      isbn: String(isbn).trim(),
      publisher: String(publisher).trim(),
      publicationYear: publicationYear ? Number(publicationYear) : undefined,
      subject: String(subject).trim(),
      branch: String(branch).trim(),
      universityRelevance: String(universityRelevance).trim(),
      sourceType,
      sourceUrl: finalUrl,
      originalFileName,
      storageKey,
      fileHash,
      fileSizeBytes: buffer.length,
      licenseType,
      accessLevel: 'public_indexed',
      contributorId: req.user._id,
      contributorRole: req.user.role,
      approvalStatus: adminDirect ? 'approved' : 'pending_approval',
      approvedBy: adminDirect ? req.user._id : undefined,
      approvedAt: adminDirect ? new Date() : undefined,
    });

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: adminDirect ? 'approved' : 'submitted',
      details: `${sourceType.toUpperCase()} submission "${textbook.title}" (${textbook.edition})`,
    });

    let job = null;
    if (adminDirect) {
      job = await enqueueTextbookIngestion(textbook._id, req.user._id, buffer);
    }

    res.status(201).json({
      textbook,
      job,
      message: adminDirect
        ? 'Textbook approved and queued for asynchronous indexing.'
        : 'Textbook submitted! Pending admin approval before indexing.',
    });
  } catch (err) {
    if (err.message && /URL|PDF|Blocked|HTTP|size|signature/i.test(err.message)) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
}

async function listApprovedTextbooks(req, res, next) {
  try {
    const { subject, q } = req.query;
    const filter = { approvalStatus: 'indexed', isPublished: true };
    if (subject) filter.subject = new RegExp(String(subject).trim(), 'i');
    if (q) {
      const rx = new RegExp(String(q).trim(), 'i');
      filter.$or = [{ title: rx }, { subject: rx }, { authors: rx }];
    }
    const textbooks = await Textbook.find(filter)
      .select('-storageKey -fileHash')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ textbooks });
  } catch (err) {
    next(err);
  }
}

async function listMySubmissions(req, res, next) {
  try {
    const submissions = await Textbook.find({ contributorId: req.user._id })
      .select('-storageKey -fileHash')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ submissions });
  } catch (err) {
    next(err);
  }
}

async function listAdminTextbooks(req, res, next) {
  try {
    const textbooks = await Textbook.find({})
      .select('-storageKey -fileHash')
      .populate('contributorId', 'name email role')
      .sort({ createdAt: -1 })
      .lean();
    const jobs = await TextbookProcessingJob.find({})
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const logs = await TextbookAuditLog.find({})
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.json({ textbooks, jobs, logs });
  } catch (err) {
    next(err);
  }
}

async function approveAndIndexTextbook(req, res, next) {
  try {
    const textbook = await Textbook.findById(req.params.id);
    if (!textbook) return res.status(404).json({ error: 'Textbook not found.' });

    textbook.approvalStatus = 'approved';
    textbook.approvedBy = req.user._id;
    textbook.approvedAt = new Date();
    textbook.rejectionReason = '';
    await textbook.save();

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'approved',
      details: `Approved "${textbook.title}" for Knowledge Engine indexing.`,
    });

    const job = await enqueueTextbookIngestion(textbook._id, req.user._id);
    res.json({ textbook, job, message: 'Textbook approved and queued for indexing.' });
  } catch (err) {
    next(err);
  }
}

async function rejectTextbook(req, res, next) {
  try {
    const { reason = 'Did not meet curriculum or licensing requirements.' } = req.body || {};
    const textbook = await Textbook.findById(req.params.id);
    if (!textbook) return res.status(404).json({ error: 'Textbook not found.' });

    textbook.approvalStatus = 'rejected';
    textbook.isPublished = false;
    textbook.rejectionReason = String(reason).trim();
    await textbook.save();

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'rejected',
      details: textbook.rejectionReason,
    });

    res.json({ textbook });
  } catch (err) {
    next(err);
  }
}

async function editTextbookMetadata(req, res, next) {
  try {
    const textbook = await Textbook.findById(req.params.id);
    if (!textbook) return res.status(404).json({ error: 'Textbook not found.' });

    const editable = ['title', 'edition', 'isbn', 'publisher', 'publicationYear', 'subject', 'branch', 'universityRelevance', 'licenseType', 'isPublished'];
    for (const key of editable) {
      if (req.body[key] !== undefined) {
        textbook[key] = req.body[key];
      }
    }
    if (req.body.authors !== undefined) {
      textbook.authors = Array.isArray(req.body.authors)
        ? req.body.authors.map(String)
        : String(req.body.authors).split(',').map((a) => a.trim()).filter(Boolean);
    }
    await textbook.save();

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'edited',
      details: `Updated metadata for "${textbook.title}".`,
    });

    res.json({ textbook });
  } catch (err) {
    next(err);
  }
}

async function archiveOrDeleteTextbook(req, res, next) {
  try {
    const mode = req.query.mode === 'archive' ? 'archive' : 'delete';
    const textbook = await Textbook.findById(req.params.id);
    if (!textbook) return res.status(404).json({ error: 'Textbook not found.' });

    if (mode === 'archive') {
      textbook.approvalStatus = 'archived';
      textbook.isPublished = false;
      await textbook.save();
      await TextbookAuditLog.create({
        textbookId: textbook._id,
        actorId: req.user._id,
        actorRole: req.user.role,
        action: 'archived',
        details: `Archived "${textbook.title}".`,
      });
      return res.json({ textbook });
    }

    deletePrivatePdf(textbook.storageKey);
    await Promise.all([
      TextbookChapter.deleteMany({ textbookId: textbook._id }),
      TextbookChunk.deleteMany({ textbookId: textbook._id }),
      TextbookProcessingJob.deleteMany({ textbookId: textbook._id }),
      Textbook.deleteOne({ _id: textbook._id }),
    ]);

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'deleted',
      details: `Deleted "${textbook.title}" and all indexed chunks.`,
    });

    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
}

async function retryProcessingJob(req, res, next) {
  try {
    const textbook = await Textbook.findById(req.params.id);
    if (!textbook) return res.status(404).json({ error: 'Textbook not found.' });

    await TextbookAuditLog.create({
      textbookId: textbook._id,
      actorId: req.user._id,
      actorRole: req.user.role,
      action: 'retried',
      details: `Retried ingestion for "${textbook.title}".`,
    });

    const job = await enqueueTextbookIngestion(textbook._id, req.user._id);
    res.json({ job, message: 'Re-queued textbook ingestion job.' });
  } catch (err) {
    next(err);
  }
}

async function getJobStatus(req, res, next) {
  try {
    const job = await TextbookProcessingJob.findById(req.params.jobId).lean();
    if (!job) {
      return res.status(404).json({ error: 'Processing job not found.' });
    }

    const textbook = job.textbookId
      ? await Textbook.findById(job.textbookId).select('contributorId title approvalStatus').lean()
      : null;

    const actorId = String(req.user._id);
    const isAllowed =
      isAdminRole(req.user) ||
      (job.triggeredBy && String(job.triggeredBy) === actorId) ||
      (textbook?.contributorId && String(textbook.contributorId) === actorId);

    if (!isAllowed) {
      return res.status(403).json({ error: 'Access denied for this processing job.' });
    }

    res.json({ job, textbook });
  } catch (err) {
    next(err);
  }
}

async function getDiagramImage(req, res, next) {
  try {
    const diagram = await ExtractedDiagram.findById(req.params.diagramId).lean();
    if (!diagram) {
      return res.status(404).json({ error: 'Extracted diagram not found.' });
    }
    if (diagram.accessLevel === 'restricted_private') {
      const tb = await Textbook.findById(diagram.textbookId).select('contributorId').lean();
      const allowed =
        isAdminRole(req.user) ||
        (tb?.contributorId && String(tb.contributorId) === String(req.user._id));
      if (!allowed) {
        return res.status(403).json({ error: 'Restricted textbook diagram access denied.' });
      }
    }
    const pngBuffer = readPrivateDiagramImage(diagram.storageKey);
    if (!pngBuffer) {
      return res.status(404).json({ error: 'Diagram image file not found in storage.' });
    }
    res.setHeader('Content-Type', diagram.mimeType || 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(pngBuffer);
  } catch (err) {
    next(err);
  }
}

async function getTextbookReader(req, res, next) {
  try {
    const textbook = await Textbook.findById(req.params.id).select('-fileHash').lean();
    if (!textbook) {
      return res.status(404).json({ error: 'Textbook not found.' });
    }

    const isOwnerOrAdmin =
      isAdminRole(req.user) ||
      (textbook.contributorId && String(textbook.contributorId) === String(req.user._id));

    if ((!textbook.isPublished || textbook.approvalStatus !== 'indexed') && !isOwnerOrAdmin) {
      return res.status(403).json({ error: 'This textbook is not published for student reading yet.' });
    }

    const canViewPdf = textbook.accessLevel !== 'restricted_private' || isOwnerOrAdmin;
    const hasLocalPdf = Boolean(textbook.storageKey && readPrivatePdf(textbook.storageKey));

    const chapters = await TextbookChapter.find({ textbookId: textbook._id })
      .sort({ chapterNumber: 1, startPage: 1 })
      .lean();

    const { chapterTitle, page, q } = req.query;
    const chunkFilter = { textbookId: textbook._id };
    if (chapterTitle) {
      chunkFilter.chapterTitle = String(chapterTitle);
    } else if (page && Number(page) > 0) {
      chunkFilter.pageNumber = Number(page);
    } else if (q && String(q).trim()) {
      const rx = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      chunkFilter.$or = [{ text: rx }, { chapterTitle: rx }, { definitions: rx }];
    }

    const passages = await TextbookChunk.find(chunkFilter)
      .sort({ pageNumber: 1, chunkIndex: 1 })
      .limit(24)
      .lean();

    const { storageKey, ...safeTextbook } = textbook;
    res.json({
      textbook: safeTextbook,
      chapters,
      passages,
      canViewPdf,
      hasLocalPdf,
      sourceUrl: canViewPdf ? textbook.sourceUrl || '' : '',
    });
  } catch (err) {
    next(err);
  }
}

async function getTextbookPdf(req, res, next) {
  try {
    const textbook = await Textbook.findById(req.params.id).lean();
    if (!textbook) {
      return res.status(404).json({ error: 'Textbook not found.' });
    }

    const isOwnerOrAdmin =
      isAdminRole(req.user) ||
      (textbook.contributorId && String(textbook.contributorId) === String(req.user._id));

    if ((!textbook.isPublished || textbook.approvalStatus !== 'indexed') && !isOwnerOrAdmin) {
      return res.status(403).json({ error: 'This textbook is not published yet.' });
    }
    if (textbook.accessLevel === 'restricted_private' && !isOwnerOrAdmin) {
      return res.status(403).json({ error: 'Restricted textbook PDF download is not permitted.' });
    }

    const pdfBuffer = readPrivatePdf(textbook.storageKey);
    if (!pdfBuffer) {
      return res.status(404).json({
        error: 'Stored PDF binary is not present on this server.',
        sourceUrl: textbook.sourceUrl || '',
      });
    }

    const safeFileName = `${String(textbook.title || 'textbook').replace(/[^a-z0-9._-]+/gi, '_')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  submitTextbook,
  listApprovedTextbooks,
  listMySubmissions,
  listAdminTextbooks,
  approveAndIndexTextbook,
  rejectTextbook,
  editTextbookMetadata,
  archiveOrDeleteTextbook,
  retryProcessingJob,
  getJobStatus,
  getDiagramImage,
  getTextbookReader,
  getTextbookPdf,
};
