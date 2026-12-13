# MindForge AI — REST API Documentation

Base URL: `http://localhost:5000/api`

Protected routes require `Authorization: Bearer <jwt_token>`.

## Health & Demo
- `GET /health` — Server, database mode, and Gemini configuration status.
- `POST /demo/load` — Seeds sample student, teacher, subjects, concept graph, materials, quizzes, mastery, misconceptions, and study plan.
- `POST /demo/login` — Body `{ "role": "student" | "teacher" }`. Returns JWT token and user profile.

## Authentication
- `POST /auth/register` — Register a student or teacher.
- `POST /auth/login` — Authenticate and receive JWT.
- `GET /auth/me` — Current authenticated user profile.
- `PATCH /auth/preferences` — Update language, exam date, study hours/day, subjects.

## Dashboard
- `GET /dashboard` — Aggregated student KPIs, 4 chart datasets, today's plan, misconceptions, and AI recommendations.

## Study Materials
- `POST /materials/upload` — Multipart `file` (PDF ≤ 10MB), `title`, `subjectName`, `materialType` (`syllabus` | `notes` | `previous_paper`).
- `GET /materials` — List uploaded & sample materials.
- `GET /materials/meta/subjects` — List subjects and concepts.
- `DELETE /materials/:id` — Delete a study material.

## Quizzes & Misconception Diagnosis
- `POST /quizzes/generate` — Generate quiz (`subjectId`, `conceptId`, `materialId`, `difficulty`, `mode`, `count`).
- `GET /quizzes` — List student's quiz attempts.
- `GET /quizzes/:id` — Get quiz attempt & questions.
- `POST /quizzes/:id/submit` — Submit `{ questionId, selectedAnswer, confidenceLevel }`. Runs BKT update, misconception detection, prerequisite gap trace, and auto-adapts study plan upon completion.

## Mastery & Concept Graph
- `GET /mastery` — Topic mastery records & active misconceptions.
- `GET /mastery/graph` — Concept nodes with prerequisites, dependents, and BKT mastery.
- `GET /mastery/:subjectId` — Subject-specific mastery.

## AI Tutor & Diagnostics
- `POST /ai/explain` — Generate/fetch cached 9-part explanation in `English`, `Telugu`, or `Hindi`.
- `POST /ai/diagnose` — Trace prerequisite knowledge gap for `{ conceptId }`.

## Adaptive Study Planner
- `GET /planner` — Get current day-by-day study plan.
- `POST /planner/generate` — Regenerate/adapt study plan from latest mastery and exam weights.
- `PATCH /planner/tasks/:id` — Toggle task completion.

## Teacher Console (`role: "teacher"`)
- `GET /teacher/students` — List students with average mastery and weak topics.
- `GET /teacher/analytics` — Class weak concepts, recurring misconceptions, approval queue, cached explanations.
- `PATCH /teacher/approvals/:id` — Approve, correct, or reject misconception mappings/explanations.
