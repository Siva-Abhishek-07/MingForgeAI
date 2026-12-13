require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { connectDB, getDbMode } = require('./config/db');
const { isGeminiConfigured, getGeminiModel } = require('./config/gemini');
const { errorHandler } = require('./middleware/errorHandler');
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

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL ? [process.env.FRONTEND_URL, 'http://localhost:3000'] : '*',
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));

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

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/mastery', masteryRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/demo', demoRoutes);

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
