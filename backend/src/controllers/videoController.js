const VideoOverview = require('../models/VideoOverview');
const VideoJob = require('../models/VideoJob');
const { generateVideoOverview } = require('../services/aiService');
const {
  storeUploadedVideoAssets,
  readVideoAsset,
  runVideoPipelineJob,
} = require('../services/videoOrchestratorService');

async function createGeneratedVideo(req, res, next) {
  try {
    const {
      subject,
      topic,
      level = 'Intermediate',
      durationMinutes = 2,
      language = 'English',
    } = req.body || {};

    if (!subject || !String(subject).trim() || !topic || !String(topic).trim()) {
      return res.status(400).json({ error: 'Subject and topic are required.' });
    }
    const dur = Number(durationMinutes);
    if (![1, 2, 3, 5].includes(dur)) {
      return res.status(400).json({ error: 'Duration must be 1, 2, 3, or 5 minutes.' });
    }
    if (!['Beginner', 'Intermediate', 'Advanced'].includes(level)) {
      return res.status(400).json({ error: 'Invalid explanation level.' });
    }
    if (!['English', 'Telugu', 'Hindi'].includes(language)) {
      return res.status(400).json({ error: 'Invalid language.' });
    }

    const generated = await generateVideoOverview({
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      level,
      durationMinutes: dur,
      language,
    });

    res.json({
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      level,
      durationMinutes: dur,
      language,
      ...generated,
    });
  } catch (err) {
    next(err);
  }
}

async function saveVideoOverview(req, res, next) {
  try {
    const {
      subject,
      topic,
      level = 'Intermediate',
      durationMinutes = 2,
      language = 'English',
      title,
      introduction = '',
      objectives = [],
      scenes = [],
      summary = '',
      keyTakeaways = [],
      source = 'gemini',
    } = req.body || {};

    if (!subject || !topic || !title || !Array.isArray(scenes) || scenes.length === 0) {
      return res.status(400).json({ error: 'subject, topic, title, and scenes are required.' });
    }

    const saved = await VideoOverview.create({
      userId: req.user._id,
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      level,
      durationMinutes: Number(durationMinutes) || 2,
      language,
      title: String(title).trim(),
      introduction,
      objectives,
      scenes,
      summary,
      keyTakeaways,
      source: source === 'fallback' ? 'fallback' : 'gemini',
    });

    res.status(201).json({ video: saved });
  } catch (err) {
    next(err);
  }
}

async function getSavedVideos(req, res, next) {
  try {
    const videos = await VideoOverview.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    res.json({ videos });
  } catch (err) {
    next(err);
  }
}

async function deleteVideo(req, res, next) {
  try {
    const item = await VideoOverview.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Video overview not found.' });
    if (String(item.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Not authorized to delete this video overview.' });
    }
    await item.deleteOne();
    res.json({ message: 'Video overview deleted.' });
  } catch (err) {
    next(err);
  }
}

async function createVideoJob(req, res, next) {
  try {
    const {
      subject = 'General',
      topic = '',
      chapter = '',
      syllabusId = null,
      preferredBooks = [],
      userPrompt = '',
      useDefaultDuration = 'true',
      durationMinutes = 2,
      language = 'English',
    } = req.body || {};

    const cleanPrompt = String(userPrompt || '').trim();
    const cleanTopic = String(topic || cleanPrompt.slice(0, 80) || '').trim();
    if (!cleanPrompt && !cleanTopic) {
      return res.status(400).json({ error: 'Please provide a video prompt or topic.' });
    }

    const defaultDur = useDefaultDuration === true || useDefaultDuration === 'true';
    const safeDur = defaultDur ? 2 : Math.max(1, Math.min(30, Number(durationMinutes) || 2));
    const safeLang = ['English', 'Telugu', 'Hindi'].includes(language) ? language : 'English';
    let parsedPreferred = [];
    if (Array.isArray(preferredBooks)) {
      parsedPreferred = preferredBooks.map(String).filter(Boolean);
    } else if (typeof preferredBooks === 'string' && preferredBooks.trim()) {
      try {
        const j = JSON.parse(preferredBooks);
        parsedPreferred = Array.isArray(j) ? j.map(String).filter(Boolean) : [preferredBooks.trim()];
      } catch {
        parsedPreferred = preferredBooks.split(',').map((s) => s.trim()).filter(Boolean);
      }
    }

    const uploadedAssets = req.files?.length ? await storeUploadedVideoAssets(req.files) : [];

    const job = await VideoJob.create({
      userId: req.user._id,
      syllabusId: syllabusId || null,
      subject: String(subject || 'General').trim(),
      topic: cleanTopic,
      chapter: String(chapter || '').trim(),
      preferredBooks: parsedPreferred,
      userPrompt: cleanPrompt || `Explain ${cleanTopic} using the approved textbook`,
      useDefaultDuration: defaultDur,
      durationMinutes: safeDur,
      language: safeLang,
      status: 'queued',
      stageLabel: 'Queued',
      progressPct: 5,
      uploadedAssets,
    });

    setImmediate(() => {
      runVideoPipelineJob(job._id).catch((e) => console.error('Video pipeline error:', e));
    });

    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
}

async function getVideoJobStatus(req, res, next) {
  try {
    const job = await VideoJob.findById(req.params.jobId).lean();
    if (!job) return res.status(404).json({ error: 'Video job not found.' });
    if (String(job.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    res.json({ job });
  } catch (err) {
    next(err);
  }
}

async function getVideoAsset(req, res, next) {
  try {
    const buf = readVideoAsset(req.params.filename);
    if (!buf) return res.status(404).json({ error: 'Asset not found.' });
    const ext = req.params.filename.split('.').pop()?.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(buf);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createGeneratedVideo,
  saveVideoOverview,
  getSavedVideos,
  deleteVideo,
  createVideoJob,
  getVideoJobStatus,
  getVideoAsset,
};
