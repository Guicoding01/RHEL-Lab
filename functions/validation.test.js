const test = require("node:test");
const assert = require("node:assert/strict");
const questionBank = require("./question-bank.generated.json");
const { evaluateAnswer } = require("./grading");

test("server marks canonical accepted commands as correct", () => {
  const question = questionBank.find(item => item.id === "SE-01");
  assert.equal(evaluateAnswer(question, "getenforce").score, 1);
});

test("server calculates partial and incorrect answers instead of trusting client scores", () => {
  const question = questionBank.find(item => item.id === "SE-02");
  assert.equal(evaluateAnswer(question, "setsebool httpd_can_network_connect on").score, 0.5);
  assert.equal(evaluateAnswer(question, "echo forged-score").score, 0);
});
