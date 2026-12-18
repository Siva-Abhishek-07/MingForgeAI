require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { connectDB, getDbMode } = require('./config/db');
const { isGeminiConfigured, getGeminiModel } = require('./config/gemini');
const { errorHandler } = require('./middleware/errorHandler');
const { createRateLimiter } = require('./middleware/rateLimit');
const { seedDemoData } = require('./services/demoSeedService');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const materialRoutes = require('./routes/materialRoutes');
const quizRoutes = require('./routes/quizRoutes');
const masteryRoutes = require('./routes/masteryRoutes');
const aiRoutes = require('./routes/aiRoutes');
const plannerRoutes = require('./routes/plannerRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const demoRoutes = require('./routes/demoRoutes');
const mindMapRoutes = require('./routes/mindMapRoutes');
const videoRoutes = require('./routes/videoRoutes');
const syllabusRoutes = require('./routes/syllabusRoutes');
const previousPaperRoutes = require('./routes/previousPaperRoutes');
const textbookRoutes = require('./routes/textbookRoutes');

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

const allowedOrigins = process.env.FRONTEND_URL
  ? [process.env.FRONTEND_URL.trim(), 'http://localhost:3000']
  : process.env.NODE_ENV === 'production'
  ? []
  : '*';

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));

app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MindForge AI Backend',
    health: '/api/health',
  });
});

app.get('/api', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MindForge AI Backend',
    health: '/api/health',
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'MindForge AI Backend',
    dbMode: getDbMode(),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: getGeminiModel(),
    timestamp: new Date().toISOString(),
  });
});

const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 40 });
const aiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 20 });

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/quizzes', aiLimiter, quizRoutes);
app.use('/api/mastery', masteryRoutes);
app.use('/api/ai', aiLimiter, aiRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/demo', authLimiter, demoRoutes);
app.use('/api/mindmaps', aiLimiter, mindMapRoutes);
app.use('/api/videos', aiLimiter, videoRoutes);
app.use('/api/syllabus', aiLimiter, syllabusRoutes);
app.use('/api/textbook-library', textbookRoutes);
app.use('/api/previous-papers', aiLimiter, previousPaperRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 5000;

async function start() {
  await connectDB();
  // Seed demo data automatically if empty so first-time hackathon judges can explore immediately
  await seedDemoData({ reset: false });
  app.listen(PORT, () => {
    console.log(`MindForge AI Backend running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
