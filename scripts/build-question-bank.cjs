const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

function extractArray(name) {
  const marker = `const ${name} =`;
  const markerIndex = html.indexOf(marker);
  if (markerIndex < 0) throw new Error(`Could not find ${name} in index.html`);

  const start = html.indexOf("[", markerIndex + marker.length);
  if (start < 0) throw new Error(`Could not find the array for ${name}`);

  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = start; index < html.length; index += 1) {
    const char = html[index];
    const next = html[index + 1];

    if (lineComment) {
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (char === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      continue;
    }
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) {
        const literal = html.slice(start, index + 1);
        return Function(`"use strict"; return (${literal});`)();
      }
    }
  }
  throw new Error(`Unterminated array for ${name}`);
}

const initial = extractArray("INITIAL_BANK");
const extra = extractArray("EXTRA_BANK_300");
const seed = [...initial, ...extra];
const levels = ["Básico", "Intermediário", "Avançado"];
const prefixes = [
  "Cenário básico",
  "Cenário operacional intermediário",
  "Cenário prático avançado"
];
const variants = Array.from({ length: 1000 }, (_, index) => {
  const source = seed[index % seed.length];
  const variant = index + 1;
  return {
    id: `VAR-${String(variant).padStart(4, "0")}`,
    topic: source.topic,
    difficulty: levels[index % levels.length],
    question: `${prefixes[index % prefixes.length]} ${variant}: ${source.question}`,
    expectedCommand: source.expectedCommand,
    acceptedPatterns: Array.isArray(source.acceptedPatterns)
      ? [...source.acceptedPatterns]
      : [`^${source.expectedCommand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`],
    partialPatterns: Array.isArray(source.partialPatterns) ? [...source.partialPatterns] : [],
    partialHint: source.partialHint || "",
    explanation: `Variação ${variant}. ${source.explanation || "Valide o resultado no sistema RHEL 9."}`
  };
});

const bank = [...initial, ...extra, ...variants].map(question => ({
  id: question.id,
  topic: question.topic,
  difficulty: question.difficulty,
  question: question.question,
  expectedCommand: question.expectedCommand,
  acceptedPatterns: question.acceptedPatterns || [],
  partialPatterns: question.partialPatterns || [],
  partialHint: question.partialHint || "",
  explanation: question.explanation || ""
}));

if (bank.length !== 1465 || bank.some(question => !question.id || !question.expectedCommand)) {
  throw new Error(`Unexpected or incomplete question bank (${bank.length} entries)`);
}

const ids = new Set(bank.map(question => question.id));
if (ids.size !== bank.length) throw new Error("Duplicate question IDs in the question bank");
for (const question of bank) {
  [...question.acceptedPatterns, ...question.partialPatterns].forEach(pattern => new RegExp(pattern));
}

fs.writeFileSync(
  path.join(root, "functions", "question-bank.generated.json"),
  JSON.stringify(bank),
  "utf8"
);
console.log(`Generated trusted server bank with ${bank.length} questions.`);
