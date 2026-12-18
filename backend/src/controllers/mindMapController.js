const MindMap = require('../models/MindMap');
const { generateMindMap, expandMindMapBranch } = require('../services/aiService');

async function createGeneratedMindMap(req, res, next) {
  try {
    const { subject, topic, instructions = '' } = req.body || {};
    if (!subject || !String(subject).trim() || !topic || !String(topic).trim()) {
      return res.status(400).json({ error: 'Subject and topic are required.' });
    }
    if (String(topic).length > 120 || String(instructions).length > 400) {
      return res.status(400).json({ error: 'Topic or instructions exceed maximum length.' });
    }

    const result = await generateMindMap({
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      instructions: String(instructions).trim(),
    });

    res.json({
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      instructions: String(instructions).trim(),
      tree: result.tree,
      source: result.source,
    });
  } catch (err) {
    next(err);
  }
}

async function expandBranch(req, res, next) {
  try {
    const { subject, topic, nodeLabel } = req.body || {};
    if (!nodeLabel || !String(nodeLabel).trim()) {
      return res.status(400).json({ error: 'nodeLabel is required.' });
    }
    const result = await expandMindMapBranch({
      subject: String(subject || 'General').trim(),
      topic: String(topic || nodeLabel).trim(),
      nodeLabel: String(nodeLabel).trim(),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function saveMindMap(req, res, next) {
  try {
    const { subject, topic, instructions = '', tree, source = 'gemini' } = req.body || {};
    if (!subject || !topic || !tree) {
      return res.status(400).json({ error: 'subject, topic, and tree are required.' });
    }
    const saved = await MindMap.create({
      userId: req.user._id,
      subject: String(subject).trim(),
      topic: String(topic).trim(),
      instructions: String(instructions).trim(),
      tree,
      source: source === 'fallback' ? 'fallback' : 'gemini',
    });
    res.status(201).json({ mindMap: saved });
  } catch (err) {
    next(err);
  }
}

async function getSavedMindMaps(req, res, next) {
  try {
    const mindMaps = await MindMap.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();
    res.json({ mindMaps });
  } catch (err) {
    next(err);
  }
}

async function deleteMindMap(req, res, next) {
  try {
    const item = await MindMap.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Mind map not found.' });
    if (String(item.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Not authorized to delete this mind map.' });
    }
    await item.deleteOne();
    res.json({ message: 'Mind map deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createGeneratedMindMap,
  expandBranch,
  saveMindMap,
  getSavedMindMaps,
  deleteMindMap,
};
