import test from "node:test";
import assert from "node:assert/strict";

import {
  buildJudgedResult,
  CRITERIA_KEYS,
  describeDimensions,
  JUDGE_CRITERIA,
  weightedScore,
} from "../lib/debates/judging.js";

const marks = (backingUpPoints, answeringPoints, overallCase) => ({
  dimensions: { backingUpPoints, answeringPoints, overallCase },
  strengths: [],
  weaknesses: ["Dodged the cost question."],
  evidenceQuotes: [],
  summary: "Argued well.",
});
const words = { speakerA: 100, speakerB: 100 };

test("points are 70% of the score and the overall case 30%", () => {
  const total = CRITERIA_KEYS.reduce((sum, k) => sum + JUDGE_CRITERIA[k].weight, 0);
  assert.ok(Math.abs(total - 1) < 1e-9);
  assert.equal(weightedScore(marks(100, 100, 0).dimensions), 70);
  assert.equal(weightedScore(marks(0, 0, 100).dimensions), 30);
});

test("better point handling beats a better overall case", () => {
  const result = buildJudgedResult(
    { speakerA: marks(50, 50, 90), speakerB: marks(75, 75, 50), result: "speakerB" },
    words
  );
  assert.equal(result.winnerSpeakerId, "speakerB");
  assert.deepEqual(result.leaderboard, [
    { speakerId: "speakerB", score: 67.5 },
    { speakerId: "speakerA", score: 62 },
  ]);
});

test("the totals decide, and a contradicting explanation is dropped", () => {
  const judgement = {
    speakerA: marks(80, 80, 80),
    speakerB: marks(50, 50, 50),
    result: "speakerB",
    explanation: { winnerReason: "B was better.", loserReason: "A was worse." },
  };
  const result = buildJudgedResult(judgement, words);
  assert.equal(result.winnerSpeakerId, "speakerA");
  assert.equal(result.explanation.winnerReason, "Argued well. Final score 80 to 50.");

  const agreed = buildJudgedResult({ ...judgement, result: "speakerA" }, words);
  assert.equal(agreed.explanation.winnerReason, "B was better.");
});

test("close or very low totals are a draw", () => {
  const judge = (a, b) =>
    buildJudgedResult({ speakerA: marks(a, a, a), speakerB: marks(b, b, b) }, words);
  assert.equal(judge(63, 60).tie, true);
  assert.equal(judge(63.2, 60).winnerSpeakerId, "speakerA");
  assert.equal(judge(9, 0).tie, true);
});

test("results judged before the change keep their own labels", () => {
  const old = describeDimensions({ argumentQuality: 40, factualAccuracy: 50 });
  assert.equal(old.length, 5);
  assert.deepEqual(old[0], { key: "argumentQuality", label: "Argument quality", value: 40 });
  assert.equal(
    describeDimensions(marks(1, 2, 3).dimensions)[0].label,
    "Backing up their points (35%)"
  );
});
