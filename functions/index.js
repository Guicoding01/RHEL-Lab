const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const questionBank = require("./question-bank.generated.json");
const { evaluateAnswer, normalizeCommand } = require("./grading");

initializeApp();

const APP_ID = "rhel9-lab-ranking-limpo-20261223";
const db = getFirestore();
const questionsById = new Map(questionBank.map(question => [question.id, question]));
const topics = new Set(questionBank.map(question => question.topic));
const difficultyWeights = { "Básico": 1, "Intermediário": 1.5, "Avançado": 2 };

function normalizeQuestionKey(question) {
  return String(question || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function requirePasswordAccount(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Faça login antes de acessar o ranking.");
  }
  if (request.auth.token.firebase?.sign_in_provider !== "password") {
    throw new HttpsError("permission-denied", "O ranking exige uma conta autenticada por e-mail e senha.");
  }
  return request.auth.uid;
}

async function requireAuthorizedAccount(uid) {
  const allowlistPath = `artifacts/${APP_ID}/private/data/allowedUsers/${uid}`;
  const allowedAccount = await db.doc(allowlistPath).get();
  if (!allowedAccount.exists || allowedAccount.get("enabled") !== true) {
    throw new HttpsError("permission-denied", "Esta conta ainda não foi autorizada pelo administrador.");
  }
}

exports.authorizeAccount = onCall({ cors: true }, async request => {
  const uid = requirePasswordAccount(request);
  await requireAuthorizedAccount(uid);
  return { authorized: true };
});

exports.submitSession = onCall({ cors: true }, async request => {
  const uid = requirePasswordAccount(request);
  await requireAuthorizedAccount(uid);

  const input = request.data || {};
  const incomingAnswers = input.answers;
  if (!Array.isArray(incomingAnswers) || incomingAnswers.length < 1 || incomingAnswers.length > 25) {
    throw new HttpsError("invalid-argument", "O simulado deve conter de 1 a 25 respostas.");
  }

  const difficultyFilter = String(input.difficultyFilter || "ALL");
  const topicFilter = String(input.topicFilter || "ALL");
  if (difficultyFilter !== "ALL" && !Object.hasOwn(difficultyWeights, difficultyFilter)) {
    throw new HttpsError("invalid-argument", "Filtro de dificuldade inválido.");
  }
  if (topicFilter !== "ALL" && !topics.has(topicFilter)) {
    throw new HttpsError("invalid-argument", "Filtro de tópico inválido.");
  }

  const seenQuestionIds = new Set();
  const submittedQuestionKeys = new Set();
  const email = String(request.auth.token.email || "");
  const userName = email.includes("@") ? email.slice(0, email.indexOf("@")) : `Usuário ${uid.slice(0, 8)}`;
  const answers = incomingAnswers.map(inputAnswer => {
    const questionId = String(inputAnswer?.questionId || "");
    const command = String(inputAnswer?.userCmd || "");
    if (!questionId || seenQuestionIds.has(questionId) || command.length > 500) {
      throw new HttpsError("invalid-argument", "A lista de respostas contém dados inválidos ou repetidos.");
    }
    seenQuestionIds.add(questionId);
    const question = questionsById.get(questionId);
    if (!question) throw new HttpsError("invalid-argument", "O simulado contém uma questão desconhecida.");
    const questionKey = normalizeQuestionKey(question.question);
    if (submittedQuestionKeys.has(questionKey)) {
      throw new HttpsError("invalid-argument", "O simulado contém a mesma pergunta mais de uma vez.");
    }
    submittedQuestionKeys.add(questionKey);
    if (difficultyFilter !== "ALL" && question.difficulty !== difficultyFilter) {
      throw new HttpsError("invalid-argument", "As respostas não correspondem ao filtro de dificuldade.");
    }
    if (topicFilter !== "ALL" && question.topic !== topicFilter) {
      throw new HttpsError("invalid-argument", "As respostas não correspondem ao filtro de tópico.");
    }

    const evaluation = evaluateAnswer(question, command);
    return {
      questionId: question.id,
      userName,
      topic: question.topic,
      difficulty: question.difficulty,
      question: question.question,
      userCmd: normalizeCommand(command),
      expectedCommand: question.expectedCommand,
      status: evaluation.status,
      score: evaluation.score,
      feedback: evaluation.feedback,
      method: evaluation.method,
      timestamp: new Date().toISOString()
    };
  });

  const totalQuestions = answers.length;
  const score = answers.reduce((sum, answer) => sum + answer.score, 0);
  const rankingPoints = answers.reduce((sum, answer) => sum + answer.score * difficultyWeights[answer.difficulty], 0);
  const maxRankingPoints = answers.reduce((sum, answer) => sum + difficultyWeights[answer.difficulty], 0);
  const percent = Math.round((score / totalQuestions) * 100);
  const weightedPercent = maxRankingPoints > 0 ? Math.round((rankingPoints / maxRankingPoints) * 100) : 0;
  const performanceLabel = percent >= 70 ? "BOM" : percent >= 40 ? "RUIM" : "PÉSSIMO";
  const marketLevel = percent >= 80 ? "AVANÇADO" : percent >= 50 ? "INTERMEDIÁRIO" : "BÁSICO";
  const dateIso = new Date().toISOString();
  const sessionRef = db.collection("artifacts").doc(APP_ID)
    .collection("public").doc("data").collection("sessions").doc();
  const seenQuestionsRef = db.doc(`artifacts/${APP_ID}/private/data/seenQuestions/${uid}`);
  const newQuestionKeys = answers.flatMap(answer => [
    `id:${answer.questionId}`,
    `text:${normalizeQuestionKey(answer.question)}`
  ]);
  const session = {
    id: sessionRef.id,
    serverValidated: true,
    ownerUid: uid,
    userName,
    dateIso,
    score,
    totalQuestions,
    percent,
    weightedPercent,
    rankingPoints: Math.round(rankingPoints * 10) / 10,
    performanceLabel,
    performanceSub: "",
    marketLevel,
    marketSub: "",
    difficultyFilter,
    topicFilter,
    durationSec: 0,
    batchSourceLabel: "Banco validado pelo servidor",
    autoArchived: Boolean(input.autoArchived),
    answersJson: JSON.stringify(answers)
  };
  await db.runTransaction(async transaction => {
    const seenQuestions = await transaction.get(seenQuestionsRef);
    const savedKeys = Array.isArray(seenQuestions.get("keys")) ? seenQuestions.get("keys") : [];
    const savedKeySet = new Set(savedKeys);
    if (newQuestionKeys.some(key => savedKeySet.has(key))) {
      throw new HttpsError("failed-precondition", "Uma ou mais perguntas já foram usadas por esta conta.");
    }
    transaction.create(sessionRef, session);
    transaction.set(seenQuestionsRef, { keys: [...savedKeys, ...newQuestionKeys] });
  });
  return { ...session, answers };
});

