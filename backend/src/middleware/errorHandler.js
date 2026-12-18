function errorHandler(err, req, res, next) {
  console.error('[API Error]', err.message);

  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const limitMsg = req.uploadMaxMb
        ? `File size exceeds ${req.uploadMaxMb} MB limit.`
        : 'File size exceeds the maximum allowed limit.';
      return res.status(400).json({ error: limitMsg });
    }
    return res.status(400).json({ error: err.message });
  }

  if (err.message && err.message.includes('Only PDF files')) {
    return res.status(400).json({ error: err.message });
  }

  const status = err.statusCode || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
  });
}

module.exports = { errorHandler };
