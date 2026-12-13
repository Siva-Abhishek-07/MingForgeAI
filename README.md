# MindForge AI — Learn Smarter. Understand Deeper. Master Everything.

> **HACKOVERFLOW 2K26** • Team **StudySync**
> *"Others show what you got wrong. MindForge AI shows why, and what to study next."*

MindForge AI is an adaptive AI learning platform inspired by **Bloom's 2-Sigma Tutoring**. It diagnoses misconceptions, traces mistakes back to missing prerequisite concepts, generates personalized multilingual explanations via Google Gemini, tracks mastery with Bayesian Knowledge Tracing (BKT), and adapts daily study schedules automatically.

---

## Core Capabilities

1. **Diagnose** — Generates misconception-mapped MCQs from uploaded PDF syllabi, notes, and previous papers, paired with a 1–5 confidence scale.
2. **Trace** — Traverses a MongoDB prerequisite concept graph (e.g., `Data Structures → Trees → Binary Trees → Binary Search Trees`) to pinpoint the earliest missing foundation and run diagnostic checks.
3. **Explain** — Delivers 9-part personalized explanations via Google Gemini (`@google/genai`) in **English**, **Telugu**, and **Hindi**, with MongoDB explanation caching.
4. **Plan** — Computes topic priority using `Priority = (1 - Mastery) × (Dependents + 1) × Exam Weight ÷ Time` and builds a spaced-revision daily schedule.
5. **Adapt** — Updates topic mastery via Bayesian Knowledge Tracing (`P(L | correct) = P(L)(1-s) / [P(L)(1-s) + (1-P(L))g]`) and automatically regenerates future study plans after every quiz.

---

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, Tailwind CSS v4, Lucide React, Recharts
- **Backend**: Node.js, Express.js, Multer, `pdf-parse`, JWT, `bcryptjs`
- **Database**: MongoDB Atlas + Mongoose (with automatic `mongodb-memory-server` fallback for zero-config local/demo runs)
- **AI**: Google Gemini API (`@google/genai`, `gemini-2.5-flash`) with transparent demo fallback when `GEMINI_API_KEY` is not set

---

## Local Setup

### 1. Backend
```bash
cd backend
cp .env.example .env
# Edit .env with your MONGODB_URI and GEMINI_API_KEY (optional for demo mode)
npm install
npm run dev
```
The backend runs on `http://localhost:5000` and automatically seeds sample hackathon demo data if the database is empty.

### 2. Frontend
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```
Open `http://localhost:3000`.

### One-Click Hackathon Demo
Click **One-Click Student Demo** or **One-Click Teacher Demo** on the homepage (`/`) or `/login`:
- **Demo Student**: `aarav@mindforge.ai` / `demo123`
- **Demo Teacher**: `prof.sharma@mindforge.ai` / `demo123`

---

## Deployment

- **Database**: Create a MongoDB Atlas M0 cluster, whitelist network access, and copy the connection string into `MONGODB_URI`.
- **Backend (Render)**: Deploy `backend/` as a Node Web Service (`npm install`, `npm start`), setting `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `FRONTEND_URL`, and `USE_IN_MEMORY_DB_FALLBACK=false`.
- **Frontend (Vercel)**: Deploy `frontend/` with `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api`.
