# StudySync (MindForge AI) — Fixes Checklist

## Security
1. **[PARTIALLY FIXED]** Rotate all exposed environment secrets (database password, JWT secret, Gemini API key, and deployment tokens) and exclude environment files from the project archive.
   - *Evidence*: `.gitignore` excludes `.env` and `.env.local`; actual secret rotation in Render/Atlas/AI Studio is an external manual action.
2. **[COMPLETED]** Prevent non-owners from deleting shared demo study materials.
   - *Evidence*: `deleteMaterial` in `backend/src/controllers/materialController.js` blocks deletion if `material.isDemo || String(material.userId) !== String(req.user._id)`.
3. **[COMPLETED]** Block public registration from creating teacher accounts so new signups are always students.
   - *Evidence*: Both `register` and `sendOtp`/`verifyOtp` in `backend/src/controllers/authController.js` force `role: 'student'`.
4. **[COMPLETED]** Remove the hardcoded fallback JWT secret and require a configured secret in production.
   - *Evidence*: `getJwtSecret()` in `backend/src/middleware/auth.js` throws if `NODE_ENV === 'production'` and `JWT_SECRET` is missing.
5. **[COMPLETED]** Escape special characters in subject name searches and scope subjects and concepts to the current user or demo data.
   - *Evidence*: `uploadMaterial` escapes regex characters; `getSubjectsAndConcepts` scopes to `{ $or: [{ userId: req.user._id }, { isDemo: true }] }`.
6. **[COMPLETED]** Restrict CORS to the configured frontend URL in production instead of allowing all origins.
   - *Evidence*: `backend/src/server.js` restricts `origin` to `FRONTEND_URL` in production.
7. **[COMPLETED]** Add rate limiting on authentication, demo login, quiz generation, and AI explanation requests.
   - *Evidence*: `backend/src/middleware/rateLimit.js` mounted on `/api/auth`, `/api/demo`, `/api/quizzes`, and `/api/ai`.
8. **[COMPLETED]** Disable the server framework header and add standard HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
   - *Evidence*: `backend/src/server.js` disables `x-powered-by` and sets all 4 headers; `frontend/next.config.mjs` sets `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Content-Security-Policy-Report-Only`.
9. **[COMPLETED]** Validate teacher approval statuses and user preference updates (language, daily study hours, exam date).
   - *Evidence*: `reviewApproval` (`teacherController.js`) and `updatePreferences` (`authController.js`) validate enums and bounds.
10. **[PENDING]** Upgrade vulnerable backend and frontend packages flagged by `npm audit`.

## Bugs
11. **[PARTIALLY FIXED]** Stop student pages from firing API requests before authentication finishes, eliminating unauthorized console errors when redirecting to login.
    - *Evidence*: `teacher/page.tsx` waits for `user?.role === 'teacher'`; student pages (`dashboard/page.tsx`, `materials/page.tsx`, `quiz/page.tsx`, `planner/page.tsx`, `knowledge-graph/page.tsx`, `flashcards/page.tsx`) still fire `useEffect` on mount.
12. **[COMPLETED]** Return a 400 validation error instead of a 500 server crash when an unreadable or corrupt PDF is uploaded.
    - *Evidence*: `extractTextFromPdfBuffer` in `backend/src/services/pdfService.js` catches parse errors with `statusCode = 400`.
13. **[COMPLETED]** Clear the selected file input after a PDF is uploaded.
    - *Evidence*: `fileInputRef.current.value = ''` in `frontend/src/app/materials/page.tsx`.
14. **[COMPLETED]** Use local calendar dates instead of UTC dates for the Focus timer history and registration exam date minimum, and separate timer completion from the countdown tick.
    - *Evidence*: `focus/page.tsx` and `register/page.tsx` use `toLocaleDateString('en-CA')`.
15. **[COMPLETED]** Reject placeholder Gemini API keys in the health check so demo fallback status is reported accurately.
    - *Evidence*: `isGeminiConfigured()` in `backend/src/config/gemini.js` rejects `your_google_gemini_api_key`.

## UX, Accessibility & Cleanup
16. **[COMPLETED]** Add an app icon so the browser does not log a missing favicon error.
    - *Evidence*: `frontend/src/app/icon.tsx` added.
17. **[PARTIALLY FIXED]** Darken the primary orange button color and lighten muted text on dark backgrounds to meet WCAG AA contrast.
    - *Evidence*: `globals.css` updated Light/Dark CSS variables; `.btn-primary` uses `#F97316` with `#FFFFFF` text.
18. **[COMPLETED]** Add proper labels to all form inputs and fix skipped heading levels on the materials page.
    - *Evidence*: Added `aria-label` on `materials/page.tsx` file input.
19. **[COMPLETED]** Increase mobile button and navigation link heights to at least 44px.
    - *Evidence*: `min-h-[44px]` added to nav links in `frontend/src/components/AppShell.tsx`.
20. **[COMPLETED]** Remove decorative glowing shadows, heavy backdrop blur, gradient navigation pills, technical jargon ("telemetry"), and unused email dependencies.
    - *Evidence*: `globals.css` and `page.tsx` updated to flat `#121216`/`#FFFFFF` cards; `emailService.js` migrated from Nodemailer to Google Apps Script.

## Newly Discovered Issues
21. **[COMPLETED]** Duplicate subjects in the AI Quiz dropdown.
    - *Evidence*: Fixed in `backend/src/controllers/materialController.js` (`getSubjectsAndConcepts`) and `frontend/src/app/quiz/page.tsx`.
22. **[COMPLETED]** Duplicate Number of Questions selectors in the AI Quiz form.
    - *Evidence*: Fixed in `frontend/src/app/quiz/page.tsx` (single selector in Row 3).

## SEO & GEO Audit Findings
23. **[COMPLETED]** Missing `sitemap.xml` and `robots.txt` (`frontend/src/app/sitemap.ts`, `frontend/src/app/robots.ts`).
24. **[COMPLETED]** Missing JSON-LD Structured Data (`SoftwareApplication`) on `frontend/src/app/page.tsx`.
25. **[COMPLETED]** Public landing page (`frontend/src/app/page.tsx`) updated with semantic `<section>`/`<h2>` headings, FAQ block, and contextual internal links.
26. **[PENDING] [Medium]** Authenticated/auth routes (`/login`, `/register`) lack page-specific `metadata` titles/descriptions.
27. **[EXTERNAL] [Low/External]** Backlinks (`Links: F` in SEOoptimer) — requires external off-page submissions (GitHub README link, hackathon showcase, Product Hunt, Devpost, LinkedIn) rather than code changes.

## New Features Added & Verified
28. **[COMPLETED]** AI Mind Map Generator (`/mind-maps`, `POST /api/mindmaps/generate`, `POST /api/mindmaps/expand`, `POST/GET/DELETE /api/mindmaps`).
    - *Evidence*: Interactive pan/zoom/drag/collapse SVG canvas (`MindMapCanvas.tsx`) with PNG export, AI branch expansion, and user-scoped MongoDB persistence (`MindMap.js`, verified `403` cross-user isolation).
29. **[COMPLETED]** AI Animated Video Overview Generator (`/video-overviews`, `POST /api/videos/generate`, `POST/GET/DELETE /api/videos`).
    - *Evidence*: Template-driven HTML/CSS/SVG animation player (`VideoOverviewPlayer.tsx`) with Play/Pause/Restart, `0.5x–2x` speed, browser `speechSynthesis` narration, synchronized captions, fullscreen, HTML export, and user-scoped MongoDB persistence (`VideoOverview.js`).
30. **[COMPLETED]** Syllabus Explorer & Multi-Page Study Hub (`/syllabus`, `/syllabus/[syllabusId]/select-topics`, `/syllabus/[syllabusId]/selected`, `/syllabus/[syllabusId]/topics/[topicId]`, `/syllabus/[syllabusId]/topics/[topicId]/subtopics/[subtopicId]`).
    - *Backend*: Added `backend/src/models/Syllabus.js`, `backend/src/services/syllabusService.js`, `backend/src/controllers/syllabusController.js`, `backend/src/routes/syllabusRoutes.js`, and mounted `/api/syllabus` in `backend/src/server.js`. Extended PDF upload limits in `backend/src/middleware/upload.js` and `errorHandler.js` (50 MB for syllabus PDFs, 200 MB for study materials).
    - *Frontend*: Implemented multi-page workflow (PDF upload -> paginated Unit/Topic checkboxes -> Selected Topics -> paginated Auto-expanded/Custom Sub-topics -> Full MindForge AI Action Hub with Explanation, Quizzes + BKT, Flashcards, Mind Map, Animation, and Planner).
    - *Manual Test Steps*: Upload a Syllabus PDF on `/syllabus` -> check topics across pages on `/select-topics` -> click Continue -> open a topic on `/selected` -> paginate/add custom sub-topics -> open a sub-topic to test Explanation, Quiz, Flashcards, Mind Map, Animation, and Planner tabs.
31. **[COMPLETED]** Interactive Syllabus & Textbook-Based Learning System (`/syllabus/[syllabusId]`, `/syllabus/[syllabusId]/learn`, `POST /api/syllabus/:id/textbooks/upload`, `PATCH /api/syllabus/:id/review`, `PATCH /api/syllabus/:id/selections`, `PATCH /api/syllabus/:id/progress`).
    - *Backend*: Extended `pdfService.js` with page-by-page extraction + Gemini OCR fallback (`ocr-gemini`), `Syllabus.js` with `metadata`, `units[]` (Unit -> Topic -> Subtopic), `eResources[]`, `uploadedTextbooks[]`, and `learningProgress[]`, implemented `syllabusLibraryService.js` for Textbook PDF chapter/page indexing and retrieval citations, and upgraded `syllabusService.js` for full R23/university syllabus parsing.
    - *Frontend*: Added `/syllabus/[syllabusId]` (Review/Edit metadata, Prescribed Textbooks + Reference Books + E-Resources, Upload Textbook PDF, 3-level hierarchical `Unit -> Topic -> Subtopic` checkbox tree) and `/syllabus/[syllabusId]/learn` (Left sidebar navigator + Main Content with Textbook Explanations, Diagrams, Handwritten Notes + Mermaid Flowcharts, Quizzes, Flashcards, Mind Map, Animation, Personal Notes, and PDF Print/Export).
    - *Verified*: Tested against `B.Tech_R23 II_Year_ AIDS_ Syllabus_ FINAL.pdf` (`B23IT2101`, Database Management Systems, 5 units, 2 prescribed textbooks, 3 reference books, 2 e-resources).
32. **[COMPLETED]** Previous Question Papers Analyzer (`/previous-papers`, `/api/previous-papers/*`).
    - *Backend*: Added `PreviousPaper.js`, `previousPaperService.js`, `previousPaperController.js`, `previousPaperRoutes.js`, and mounted `/api/previous-papers` in `server.js`. Supports multi-PDF upload with OCR fallback, 2-mark/essay/uncertain classification, OR choices, syllabus unit/topic/subtopic mapping, semantic repeat detection across years, importance classification with disclaimer, textbook-grounded answer generation, and Exam Practice.
    - *Frontend*: Added `/previous-papers` with Upload panel, 6 Question Bank tabs, filters, inline marks/mapping correction, bookmark/prepared toggles, Answer Modal with Mermaid diagrams, Exam Practice mode, Recharts Analytics dashboard, and PDF print export.
33. **[COMPLETED]** Syllabus Explorer Upgrade: Round-Robin AI (`Gemini ↔ OpenAI`), Deep Beginner-Friendly Explanations (14 Sections, 3 Levels), Interactive Diagrams & Topic-Specific Multi-Scene Animations.
    - *Backend*: Updated `backend/src/config/gemini.js` with `OPENAI_API_KEY` round-robin alternation (`Gemini ↔ OpenAI`) and automatic billing/rate-limit cooldown failover. Upgraded `backend/src/models/Syllabus.js` (`explanationCacheSchema` with `level` + 14 deep-learning sections + `sourceAttribution`; `learningProgressSchema` with `bookmarked` + `lastAnimationScene`), `backend/src/services/syllabusService.js` (`generateStudentFriendlyExplanation` with `Beginner | Intermediate | Advanced` caching), `backend/src/controllers/syllabusController.js`, and `backend/src/services/aiService.js` (`generateVideoOverview` producing 8+ topic-specific scenes with `visualType`, `visualData`, `terms`, and `quizQuestion`).
    - *Frontend*: Upgraded `frontend/src/components/TextbookDiagram.tsx` (zoom/pan/fullscreen/PNG+SVG export + component breakdown), `frontend/src/components/VideoOverviewPlayer.tsx` (topic-specific canvas renderers `table_split`, `queue_gantt`, `packet_network`, `tree_graph`, `formula_plot`, `process_flow`, volume slider, scene list, terms panel, interactive Knowledge Check, and resume support), and `frontend/src/app/syllabus/[syllabusId]/learn/page.tsx` (Level selector `Beginner | Intermediate | Advanced`, 14-section textbook explanation, dedicated Interactive Diagrams tab, Bookmark & animation resume persistence).
    - *Verified*: All backend test suites passed (`syllabus.test.js` 10/10 including real DBMS R23 PDF `B23IT2101`, `previousPaper.test.js` 5/5, `planner.test.js` 3/3, `bkt.test.js` 4/4, `streak.test.js` 7/7) and `cd frontend; npm run build` compiled all 21 routes with zero errors.
34. **[COMPLETED]** MindForge AI – Centralized Textbook Knowledge Engine (`/textbooks`, `/api/textbooks/*`).
    - *Phase 1 (Submissions & Security)*: Extended `User.js` (`role: ['student', 'teacher', 'admin']`), added `Textbook.js`, `TextbookAuditLog.js`, `textbookSecurityService.js` (PDF `%PDF-` signature check, SHA-256 duplicate detection, SSRF-protected URL downloader, private storage directory), `textbookController.js`, and `textbookRoutes.js` mounted at `/api/textbooks`.
    - *Phase 2–3 (Async PDF Ingestion & Hybrid Knowledge Database)*: Added `TextbookProcessingJob.js`, `TextbookChapter.js`, `TextbookChunk.js`, `textbookIngestionService.js` (background job queue, page-by-page extraction + OCR fallback, chapter detection, definitions/formulas extraction, 64-dim embeddings), and `knowledgeRetrievalService.js` (hybrid keyword + cosine similarity search).
    - *Phase 4–5 (Syllabus Mapping & Verified AI Grounding)*: Added `TopicTextbookMapping.js`, wired `searchApprovedTextbooks` into `syllabusService.js` (`v13-knowledge-engine`) and `previousPaperService.js` (`generateQuestionAnswer`), returning honest `verificationBadge` (`textbook_verified` | `partially_verified` | `not_verified`) and supporting passages.
    - *Frontend*: Added `/textbooks` (Approved Library, Student Contributions, Admin Management with Approve/Reject/Retry/Archive/Delete & Job Logs), `Textbook Library` link in `AppShell.tsx`, and evidence-based Verification Badge + Supporting Passages modal in `/syllabus/[syllabusId]/learn` and `SyllabusPreviousPapersPanel.tsx`.
    - *Also Completed*: Added Configurable Check Your Understanding (choose question count + stop when strong + View Solution / 3-Line Concept Info + clean math formatting), Exam-Ready Labelled Diagrams (`ExamLabelledDiagram.tsx`), Technical Diagram Engine (`technicalDiagramService.js` + `TechnicalDiagramViewer.tsx`), 4x Ultra-HD PNG exports, strict `Beginner < Intermediate < Advanced` depth progression, and Dark Theme soft slate-blue background refinement (`globals.css`).
35. **[ROLLED BACK DUPLICATES]** Removed duplicate Phase 1–2 files outside `backend/src/` (`backend/models/textbookModels.js`, `backend/services/pdfSecurityService.js`, `backend/services/privateStorageService.js`, `backend/routes/textbooks.js`, `backend/workers/textbookWorker.js`) and removed `require('../routes/textbooks')` from `backend/src/server.js`, keeping the canonical `backend/src/` Textbook Knowledge Engine (`textbookRoutes` at `/api/textbook-library`) intact.
36. **[COMPLETED]** Aligned `frontend/src/app/textbooks/page.tsx` with `/api/textbook-library/*`, added `GET /api/textbook-library/jobs/:jobId` (owner/admin-scoped 404/403), and restricted admin textbook approval/rejection/edit/archive/delete/retry endpoints and UI to `'admin'` role only.
37. **[COMPLETED]** Reusable Textbook Link-Storage & Ingestion Seed Pipeline (`backend/src/scripts/seedTextbooks.js`, `seedTextbooks.data.json`, `seedTextbooks.example.json`, `npm run seed:textbooks` in `backend/package.json`).
    - *Commands for adding links later*: Copy the template from `backend/src/scripts/seedTextbooks.example.json` into `backend/src/scripts/seedTextbooks.data.json` with real open-access/permitted PDF URLs, ensure `MONGODB_URI` points to Atlas and an `admin` user exists in `users`, then run `cd backend && npm run seed:textbooks -- --dry-run` followed by `cd backend && npm run seed:textbooks` (or `-- --admin-email <admin@domain>`).
38. **[COMPLETED]** Complete Textbook-Based Topic Learning with Original Textbook Diagram Extraction (`ExtractedDiagram.js`, `textbookDiagramExtractorService.js`, `GET /api/textbook-library/diagrams/:diagramId/image`, `OriginalTextbookDiagramCard.tsx`, and 19-section + Table of Contents UI in `/syllabus/[syllabusId]/learn`).
    - *Verified*: Rendered real stored textbook PDF page 10 to `967x1322` PNG (`516,139` bytes) using `pdfjs-dist` + `@napi-rs/canvas`, `node tests/knowledgeEngine.test.js` passed, and `cd frontend; npx tsc --noEmit` exited with code `0`.
39. **[COMPLETED]** Unified Comprehensive Textbook Learning Level (`v17-unified-deep-lesson`), Gun-Shot 3-Line Concept Info (`v16-gunshot-3line`), and New 1080p HD Educational Video Generator (`VideoJob.js`, `videoOrchestratorService.js`, `POST/GET /api/videos/jobs`, `GET /api/videos/assets/:filename`, `VideoOverviewPlayer.tsx`, `/video-overviews`, and `/syllabus/[syllabusId]/learn` Animation tab).
    - *Features*: Prompt-driven video planning, compact "Use default duration" toggle (with 2m / 5m / 10m / custom presets), optional textbook PDF/image uploads, 3 orchestration modes (`textbook_diagram` pan/zoom compositing, step-by-step `animated_flowchart`, and write-pause-explain `board_teacher`), 1080p 16:9 WebM export, and live job status polling.
40. **[COMPLETED]** Textbook-Grounded AI Animated Video Generator (`VideoOverview.js`, `VideoJob.js`, `videoOrchestratorService.js`, `videoController.js`, `VideoOverviewPlayer.tsx`, `/video-overviews`, `/syllabus/[syllabusId]/learn`).
    - *Backend*: Extended `VideoOverview` and `VideoJob` with per-scene textbook provenance (`sourceTextbookId`, `chapterReference`, `pageReference`, `supportingPassageIds[]`), `verificationStatus` (`Textbook verified` | `Partially verified` | `Not verified`), `matchedBook`, `(topic, textbookId, edition, language, duration)` `cacheKey`, and 9 granular progress states (`Retrieving textbook content` → `Completed`). Added strict Gemini 2.5 Flash textbook-passage grounding, `ExtractedDiagram` compositing, optional OpenAI supporting-illustration adapter with automatic SVG/Canvas fallback on billing/quota exhaustion, and honest insufficient-coverage handling.
    - *Frontend*: Added verification badge (`Textbook verified` / `Partially verified` / `Not verified`), matched textbook header, expandable **Sources & Transcript** drawer with scene jumping in `VideoOverviewPlayer.tsx`, 9-step stage progress in `/video-overviews` and `/syllabus/[syllabusId]/learn`, and `syllabusId` + `preferredBooks` forwarding.
    - *Verified*: `node tests/knowledgeEngine.test.js` passed, `cd frontend; npx tsc --noEmit` exited with code `0`, and end-to-end MongoDB Atlas test on DBMS `B+ Trees` verified 5 grounded scenes, `VideoOverview` cache hit (`6b25b693da56839e057d057a`), and `Not verified` insufficient-coverage handling for uncovered topics.
41. **[COMPLETED]** Prompt-Driven & Topic-Adaptive Video Generation Engine (`VideoOverview.js`, `videoOrchestratorService.js`, `VideoOverviewPlayer.tsx`).
    - *Root Cause*: `VideoOverviewPlayer.tsx` rendered every video on a fixed `#132a20` chalkboard with only 3 static layouts (`board_teacher`, `animated_flowchart`, `textbook_diagram`) and ignored `visualDescription` / `assetUrl`, while `planScriptAndScenes` constrained Gemini to those 3 `sceneType`s and fixed scene counts.
    - *Changes*: Added dynamic `animationStyle` (`table_transform`, `array_simulation`, `magnetic_flux`, `process_cycle`, `circuit_flow`, `formula_derivation`, `animated_flowchart`, `textbook_diagram`, `board_teacher`), `theme` (`chalkboard`, `blueprint`, `lab_dark`, `bio_emerald`, `matrix_code`, `clean_studio`), `cameraMotion`, `transition`, and structured `visualData` to `VideoOverview.js` and `videoOrchestratorService.js`; updated `buildVideoCacheKey` to include `userPrompt` hash so changing prompts regenerates; built all 9 audio-beat-synced Canvas renderers + dynamic themes/transitions in `VideoOverviewPlayer.tsx` (also compositing OpenAI `assetUrl` when available).
    - *Verified (4-Prompt Comparison)*:
      1. DBMS Normalization → 5 scenes (`board_teacher`, `table_transform`), themes `blueprint, clean_studio, lab_dark`, keys `beforeTitle, beforeHeaders, beforeRows, afterTitle, afterTables, steps`.
      2. Electrical Transformer → 4 scenes (`board_teacher`, `magnetic_flux`, `formula_derivation`, `animated_flowchart`), themes `blueprint, lab_dark, clean_studio`, keys `primaryTurns, secondaryTurns, formula, steps`.
      3. Binary Search → `array_simulation`, theme `matrix_code`, transition `slide`, keys `array, target, frames`.
      4. Photosynthesis → 3 scenes (`process_cycle`, `animated_flowchart`), theme `bio_emerald`, `Not verified` (honest unindexed handling), keys `equation, stages`.
      - `cd frontend; npx tsc --noEmit` exited with code `0`.
