const QuizAttempt = require('../models/QuizAttempt');
const Question = require('../models/Question');
const Concept = require('../models/Concept');
const Subject = require('../models/Subject');
const StudyMaterial = require('../models/StudyMaterial');
const StudentAnswer = require('../models/StudentAnswer');
const TeacherApproval = require('../models/TeacherApproval');
const { generateQuizQuestions } = require('../services/aiService');
const { retrieveTextbookContext } = require('../services/textbookService');
const { updateTopicMastery } = require('../services/bktService');
const { recordMisconception } = require('../services/misconceptionService');
const { tracePrerequisiteGap } = require('../services/prerequisiteService');
const { generateOrAdaptStudyPlan } = require('../services/plannerService');
const { recordStudyActivity, extractTimezoneOffset } = require('../services/streakService');

function sanitizeQuestionForAssessment(q) {
  const obj = q.toObject ? q.toObject() : { ...q };
  return {
    _id: obj._id,
    subjectId: obj.subjectId,
    conceptId: obj.conceptId,
    conceptName: obj.conceptName,
    questionText: obj.questionText,
    difficulty: obj.difficulty,
    sourceCitation: obj.sourceCitation || '',
    figure: obj.figure?.imageUrl ? obj.figure : undefined,
    options: (obj.options || []).map((o) => ({ key: o.key, text: o.text })),
  };
}

async function generateQuiz(req, res, next) {
  try {
    const {
      subjectId,
      conceptId,
      materialId,
      difficulty = 'Intermediate',
      mode = 'topic',
      quizType = 'practice',
      count = 10,
    } = req.body;

    const requestedCount = Number(count);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 50) {
      return res.status(400).json({ error: 'Number of questions must be a whole number between 1 and 50.' });
    }

    let subject = subjectId ? await Subject.findById(subjectId) : await Subject.findOne({});
    if (!subject) {
      return res.status(400).json({ error: 'No subject found. Please upload study material or load demo data.' });
    }

    let concept = conceptId
      ? await Concept.findById(conceptId)
      : await Concept.findOne({ subjectId: subject._id }).sort({ level: -1 });

    if (!concept) {
      concept = await Concept.create({
        subjectId: subject._id,
        subjectName: subject.name,
        name: `${subject.name} Core`,
        slug: `${subject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-core`,
      });
    }

    // Gather strictly-scoped textbook + syllabus context (max 2 locked textbooks)
    let materialText = '';
    let selectedMaterial = null;
    let lockedTextbooks = [];
    let matchedFigures = [];

    if (materialId) {
      selectedMaterial = await StudyMaterial.findById(materialId).lean();
      if (selectedMaterial) {
        materialText = selectedMaterial.extractedText || '';
        matchedFigures = (selectedMaterial.figures || []).map((f) => ({
          ...f,
          textbookTitle: selectedMaterial.title,
        }));
      }
    } else {
      const retrieved = await retrieveTextbookContext({
        userId: req.user._id,
        subjectId: subject._id,
        query: `${concept.name} ${subject.name}`,
        strictMode: true,
      });
      materialText = retrieved.contextText;
      lockedTextbooks = retrieved.lockedTextbooks;
      matchedFigures = retrieved.figures;
      if (!materialText) {
        const mats = await StudyMaterial.find({ subjectId: subject._id }).limit(2).lean();
        materialText = mats.map((m) => m.extractedText).join('\n\n');
      }
    }

    let questions = [];
    let generationSource = 'gemini';

    const aiResult = await generateQuizQuestions({
      subjectName: subject.name,
      conceptName: concept.name,
      materialText,
      difficulty,
      count: requestedCount,
      lockedTextbooks,
    });

    if (aiResult.questions && aiResult.questions.length > 0) {
      const docs = aiResult.questions
        .filter((q) => q.questionText && Array.isArray(q.options) && q.options.length === 4)
        .map((q, idx) => {
          const fig = matchedFigures.length > 0 ? matchedFigures[idx % matchedFigures.length] : null;
          return {
            subjectId: subject._id,
            conceptId: concept._id,
            conceptName: concept.name,
            materialId: selectedMaterial?._id || lockedTextbooks[0]?._id,
            questionText: q.questionText,
            options: q.options,
            correctAnswer: q.correctAnswer,
            explanation: q.explanation || 'Review the core concept definition.',
            difficulty: q.difficulty || difficulty,
            sourceCitation:
              q.sourceCitation ||
              (selectedMaterial
                ? selectedMaterial.title
                : lockedTextbooks[0]?.title || 'Standard curriculum'),
            figure: fig
              ? {
                  imageUrl: fig.imageUrl,
                  caption: fig.caption,
                  textbookTitle: fig.textbookTitle,
                  pageNumber: fig.pageNumber || 1,
                }
              : undefined,
          };
        });
      if (docs.length > 0) {
        questions = await Question.insertMany(docs);
      }
    }

    if (questions.length > requestedCount) {
      questions = questions.slice(0, requestedCount);
    }

    // Fallback to existing DB questions for this concept/subject if Gemini didn't produce enough questions
    if (questions.length < requestedCount) {
      generationSource = questions.length === 0 ? 'material-fallback' : 'gemini';
      const needed = requestedCount - questions.length;
      const existingIds = questions.map((q) => q._id);
      const query = mode === 'subject'
        ? { subjectId: subject._id, _id: { $nin: existingIds } }
        : { conceptId: concept._id, _id: { $nin: existingIds } };
      let extra = await Question.find(query).limit(needed);
      if (extra.length < needed) {
        const more = await Question.find({
          subjectId: subject._id,
          _id: { $nin: [...existingIds, ...extra.map((e) => e._id)] },
        }).limit(needed - extra.length);
        extra = [...extra, ...more];
      }
      questions = [...questions, ...extra].slice(0, requestedCount);
    }

    if (questions.length === 0) {
      return res.status(400).json({ error: 'No questions available for this topic yet.' });
    }

    const timeLimitSeconds = mode === 'timed' ? questions.length * 60 : 0;

    const attempt = await QuizAttempt.create({
      userId: req.user._id,
      subjectId: subject._id,
      subjectName: subject.name,
      conceptId: concept._id,
      topicName: mode === 'subject' ? `Full Subject: ${subject.name}` : concept.name,
      mode,
      quizType: quizType === 'assessment' ? 'assessment' : 'practice',
      difficulty,
      timeLimitSeconds,
      questionIds: questions.map((q) => q._id),
      totalQuestions: questions.length,
      generationSource,
    });

    const safeQuestions =
      attempt.quizType === 'assessment'
        ? questions.map(sanitizeQuestionForAssessment)
        : questions;

    res.status(201).json({
      quiz: attempt,
      questions: safeQuestions,
    });
  } catch (err) {
    next(err);
  }
}

async function getQuizzes(req, res, next) {
  try {
    const quizzes = await QuizAttempt.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    res.json({ quizzes });
  } catch (err) {
    next(err);
  }
}

async function getQuizById(req, res, next) {
  try {
    const quiz = await QuizAttempt.findById(req.params.id).populate('questionIds').lean();
    if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
    res.json({ quiz, questions: quiz.questionIds });
  } catch (err) {
    next(err);
  }
}

async function submitAnswer(req, res, next) {
  try {
    const quiz = await QuizAttempt.findById(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz attempt not found.' });

    const { questionId, selectedAnswer, confidenceLevel = 3, timeSpentSeconds = 0 } = req.body;
    if (!questionId || !selectedAnswer) {
      return res.status(400).json({ error: 'questionId and selectedAnswer are required.' });
    }

    const alreadyAnswered = await StudentAnswer.findOne({
      userId: req.user._id,
      quizAttemptId: quiz._id,
      questionId,
    }).lean();
    if (alreadyAnswered) {
      return res.status(409).json({ error: 'This question has already been submitted for this quiz attempt.' });
    }

    const question = await Question.findById(questionId);
    if (!question) return res.status(404).json({ error: 'Question not found.' });

    const isCorrect = question.correctAnswer === selectedAnswer;
    const chosenOption = question.options.find((o) => o.key === selectedAnswer);
    const misconceptionLabel = isCorrect ? '' : chosenOption?.misconceptionLabel || 'Conceptual misunderstanding';

    // 1. Update BKT Mastery
    const bktResult = await updateTopicMastery({
      userId: req.user._id,
      subjectId: question.subjectId,
      conceptId: question.conceptId,
      isCorrect,
      confidence: Number(confidenceLevel),
    });

    // 2. Save StudentAnswer
    const answerRecord = await StudentAnswer.create({
      userId: req.user._id,
      quizAttemptId: quiz._id,
      questionId: question._id,
      conceptId: question.conceptId,
      selectedAnswer,
      correctAnswer: question.correctAnswer,
      isCorrect,
      confidenceLevel: Number(confidenceLevel),
      misconceptionLabel,
      masteryBefore: bktResult.masteryBefore,
      masteryAfter: bktResult.masteryAfter,
    });

    // 3. Misconception detection & Prerequisite gap tracing if incorrect
    let misconceptionRecord = null;
    let prerequisiteTrace = null;

    if (!isCorrect) {
      misconceptionRecord = await recordMisconception({
        userId: req.user._id,
        subjectId: question.subjectId,
        conceptId: question.conceptId,
        conceptName: question.conceptName,
        questionId: question._id,
        selectedAnswer,
        correctAnswer: question.correctAnswer,
        misconceptionLabel,
        confidenceLevel: Number(confidenceLevel),
      });

      prerequisiteTrace = await tracePrerequisiteGap(req.user._id, question.conceptId);

      // Queue for teacher review if not already queued
      const existingApproval = await TeacherApproval.findOne({
        conceptName: question.conceptName,
        proposedMisconception: misconceptionLabel,
      });
      if (!existingApproval) {
        await TeacherApproval.create({
          itemType: 'misconception_mapping',
          subjectName: quiz.subjectName,
          conceptName: question.conceptName,
          questionText: question.questionText,
          incorrectOption: `${selectedAnswer}. ${chosenOption?.text || ''}`,
          proposedMisconception: misconceptionLabel,
          status: 'pending',
        });
      }
    }

    // 4. Update QuizAttempt progress
    quiz.answeredCount += 1;
    if (isCorrect) quiz.correctCount += 1;
    if (timeSpentSeconds) quiz.timeSpentSeconds = Number(timeSpentSeconds);
    quiz.scorePercentage = Math.round((quiz.correctCount / Math.max(1, quiz.answeredCount)) * 100);

    let adaptedPlan = null;
    if (quiz.answeredCount >= quiz.totalQuestions) {
      quiz.status = 'completed';
      quiz.completedAt = new Date();
      adaptedPlan = await generateOrAdaptStudyPlan(
        req.user._id,
        `Adapted after ${quiz.topicName} quiz (${quiz.scorePercentage}% score)`
      );
    }
    await quiz.save();

    // Update daily study streak for meaningful quiz activity
    const streakResult = await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);

    res.json({
      answer: answerRecord,
      isCorrect,
      correctAnswer: question.correctAnswer,
      explanation: question.explanation,
      misconceptionDetected: misconceptionRecord,
      prerequisiteTrace,
      masteryUpdate: {
        conceptName: question.conceptName,
        masteryBefore: bktResult.masteryBefore,
        masteryAfter: bktResult.masteryAfter,
        bktDetails: bktResult.bktDetails,
      },
      quizProgress: {
        answeredCount: quiz.answeredCount,
        totalQuestions: quiz.totalQuestions,
        correctCount: quiz.correctCount,
        scorePercentage: quiz.scorePercentage,
        status: quiz.status,
      },
      planAdapted: Boolean(adaptedPlan),
    });
  } catch (err) {
    next(err);
  }
}

async function submitAssessment(req, res, next) {
  try {
    const quiz = await QuizAttempt.findById(req.params.id);
    if (!quiz) return res.status(404).json({ error: 'Quiz attempt not found.' });
    if (String(quiz.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Not authorized to submit this assessment.' });
    }
    if (quiz.status === 'completed') {
      return res.status(409).json({ error: 'This assessment has already been submitted.' });
    }

    const { answers = [], timeSpentSeconds = 0 } = req.body || {};
    const questions = await Question.find({ _id: { $in: quiz.questionIds } });
    const questionMap = new Map(questions.map((q) => [String(q._id), q]));
    const answerByQId = new Map(
      (Array.isArray(answers) ? answers : []).map((a) => [String(a.questionId), a])
    );

    const results = [];
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    let answeredCount = 0;

    const confBuckets = {
      4: { label: 'Very Confident', correct: 0, total: 0 },
      3: { label: 'Somewhat Confident', correct: 0, total: 0 },
      2: { label: 'Not Sure', correct: 0, total: 0 },
      1: { label: 'Guessing', correct: 0, total: 0 },
    };
    const learningInsights = [];

    for (const q of questions) {
      const submitted = answerByQId.get(String(q._id));
      if (!submitted || !submitted.selectedAnswer) {
        unansweredCount += 1;
        results.push({
          questionId: q._id,
          questionText: q.questionText,
          conceptName: q.conceptName,
          selectedAnswer: null,
          correctAnswer: q.correctAnswer,
          isCorrect: false,
          unanswered: true,
          explanation: q.explanation,
        });
        continue;
      }

      answeredCount += 1;
      const isCorrect = q.correctAnswer === submitted.selectedAnswer;
      if (isCorrect) correctCount += 1;
      else incorrectCount += 1;

      const confidence = Math.min(4, Math.max(1, Number(submitted.confidenceLevel) || 3));
      confBuckets[confidence].total += 1;
      if (isCorrect) confBuckets[confidence].correct += 1;

      if (confidence >= 3 && !isCorrect) {
        learningInsights.push({
          type: 'potential_misconception',
          conceptName: q.conceptName,
          message: `High confidence + incorrect on "${q.conceptName}": potential misconception or overconfidence.`,
        });
      } else if (confidence <= 2 && isCorrect) {
        learningInsights.push({
          type: 'needs_reinforcement',
          conceptName: q.conceptName,
          message: `Low confidence + correct on "${q.conceptName}": knowledge may need reinforcement.`,
        });
      } else if (confidence >= 3 && isCorrect) {
        learningInsights.push({
          type: 'demonstrated_strength',
          conceptName: q.conceptName,
          message: `High confidence + correct on "${q.conceptName}": demonstrated strength.`,
        });
      } else {
        learningInsights.push({
          type: 'knowledge_gap',
          conceptName: q.conceptName,
          message: `Low confidence + incorrect on "${q.conceptName}": possible knowledge gap.`,
        });
      }
      const chosenOption = q.options.find((o) => o.key === submitted.selectedAnswer);
      const misconceptionLabel = isCorrect ? '' : chosenOption?.misconceptionLabel || 'Conceptual misunderstanding';

      const bktResult = await updateTopicMastery({
        userId: req.user._id,
        subjectId: q.subjectId,
        conceptId: q.conceptId,
        isCorrect,
        confidence,
      });

      await StudentAnswer.create({
        userId: req.user._id,
        quizAttemptId: quiz._id,
        questionId: q._id,
        conceptId: q.conceptId,
        selectedAnswer: submitted.selectedAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        confidenceLevel: confidence,
        misconceptionLabel,
        masteryBefore: bktResult.masteryBefore,
        masteryAfter: bktResult.masteryAfter,
      });

      if (!isCorrect) {
        await recordMisconception({
          userId: req.user._id,
          subjectId: q.subjectId,
          conceptId: q.conceptId,
          conceptName: q.conceptName,
          questionId: q._id,
          selectedAnswer: submitted.selectedAnswer,
          correctAnswer: q.correctAnswer,
          misconceptionLabel,
          confidenceLevel: confidence,
        });
      }

      results.push({
        questionId: q._id,
        questionText: q.questionText,
        conceptName: q.conceptName,
        selectedAnswer: submitted.selectedAnswer,
        correctAnswer: q.correctAnswer,
        isCorrect,
        unanswered: false,
        confidenceLevel: confidence,
        misconceptionLabel,
        explanation: q.explanation,
        masteryBefore: bktResult.masteryBefore,
        masteryAfter: bktResult.masteryAfter,
      });
    }

    quiz.answeredCount = answeredCount;
    quiz.correctCount = correctCount;
    quiz.scorePercentage = Math.round((correctCount / Math.max(1, quiz.totalQuestions)) * 100);
    if (timeSpentSeconds) quiz.timeSpentSeconds = Number(timeSpentSeconds);
    quiz.status = 'completed';
    quiz.completedAt = new Date();
    await quiz.save();

    await generateOrAdaptStudyPlan(
      req.user._id,
      `Adapted after ${quiz.topicName} assessment (${quiz.scorePercentage}% score)`
    );
    await recordStudyActivity(req.user._id, extractTimezoneOffset(req)).catch(() => null);

    const confidenceAnalytics = [4, 3, 2, 1].map((lvl) => {
      const b = confBuckets[lvl];
      return {
        level: lvl,
        label: b.label,
        correctAnswers: b.correct,
        incorrectAnswers: b.total - b.correct,
        totalAnswers: b.total,
        accuracyPercentage: b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0,
      };
    });

    res.json({
      quizProgress: {
        answeredCount: quiz.answeredCount,
        totalQuestions: quiz.totalQuestions,
        correctCount: quiz.correctCount,
        incorrectCount,
        unansweredCount,
        scorePercentage: quiz.scorePercentage,
        status: quiz.status,
      },
      confidenceAnalytics,
      learningInsights,
      results,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  generateQuiz,
  getQuizzes,
  getQuizById,
  submitAnswer,
  submitAssessment,
};
