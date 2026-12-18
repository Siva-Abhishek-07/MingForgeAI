const VideoOverview = require('../models/VideoOverview');
const { generateVideoOverview } = require('../services/aiService');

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

module.exports = {
  createGeneratedVideo,
  saveVideoOverview,
  getSavedVideos,
  deleteVideo,
};
