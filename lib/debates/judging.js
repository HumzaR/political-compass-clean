// How the AI judge's marks become a result. The AI only marks each debater on
// each criterion; the weighting, totals and winner are worked out here.

// Handling the points is 70% (backing up your own, answering the other side's),
// the overall case is 30%. Change the balance here; weights must add up to 1.
export const JUDGE_CRITERIA = {
  backingUpPoints: {
    weight: 0.35,
    label: "Backing up their points",
    guide:
      "How well they support their own points with reasoning, facts or examples, and defend them when challenged. Bare assertions, and claims that are clearly false, score low. Judge how well points are supported, not how many are made.",
  },
  answeringPoints: {
    weight: 0.35,
    label: "Answering the other side",
    guide:
      "How directly and effectively they answer the points the other side made. Ignoring, dodging or misrepresenting the other side's strongest points scores low.",
  },
  overallCase: {
    weight: 0.3,
    label: "Overall case",
    guide:
      "Taken as a whole, how clear, coherent, relevant to the motion and persuasive their case is.",
  },
};

export const CRITERIA_KEYS = Object.keys(JUDGE_CRITERIA);

// Debates judged before the 70/30 scoring.
const OLD_LABELS = {
  argumentQuality: "Argument quality",
  factualAccuracy: "Evidence usage",
  rebuttalEffectiveness: "Rebuttal effectiveness",
  rhetoricDelivery: "Delivery and rhetoric",
  topicConsistency: "Topic consistency",
};

export const DRAW_MARGIN = 3;
const MIN_WINNING_SCORE = 10;

function clamp0to100(value) {
  return Math.max(0, Math.min(100, Number(value) || 0));
}

// [{ key, label, value }] for the result screens, old results included.
export function describeDimensions(dimensions) {
  const isOld = Object.keys(OLD_LABELS).some((key) => key in (dimensions || {}));
  const labels = isOld
    ? OLD_LABELS
    : Object.fromEntries(
        CRITERIA_KEYS.map((key) => [
          key,
          `${JUDGE_CRITERIA[key].label} (${Math.round(JUDGE_CRITERIA[key].weight * 100)}%)`,
        ])
      );

  return Object.entries(labels).map(([key, label]) => ({
    key,
    label,
    value: clamp0to100(dimensions?.[key]),
  }));
}

export function weightedScore(dimensions) {
  const total = CRITERIA_KEYS.reduce(
    (sum, key) => sum + clamp0to100(dimensions?.[key]) * JUDGE_CRITERIA[key].weight,
    0
  );
  return Math.round(total * 10) / 10;
}

function speakerResult(speakerId, marks, wordCount) {
  const dimensions = Object.fromEntries(
    CRITERIA_KEYS.map((key) => [key, clamp0to100(marks?.dimensions?.[key])])
  );
  const list = (value) => (Array.isArray(value) ? value : []);

  return {
    speakerId,
    score: weightedScore(dimensions),
    dimensions,
    wordCount,
    strengths: list(marks?.strengths),
    weaknesses: list(marks?.weaknesses),
    evidenceQuotes: list(marks?.evidenceQuotes),
    summary: marks?.summary || "No summary provided.",
  };
}

// The AI explains the result it expects. If the totals say otherwise, its
// explanation would contradict the winner on screen, so describe the marks.
function explain(judgement, winner, a, b) {
  const agrees = judgement?.result === (winner || "draw");
  const given = judgement?.explanation || {};

  if (agrees && given.winnerReason) {
    return { winnerReason: given.winnerReason, loserReason: given.loserReason || "" };
  }

  if (!winner) {
    return {
      winnerReason: `The final scores, ${a.score} and ${b.score}, were too close or too low to pick a winner.`,
      loserReason: [...a.weaknesses.slice(0, 1), ...b.weaknesses.slice(0, 1)].join(" "),
    };
  }

  const [won, lost] = winner === "speakerA" ? [a, b] : [b, a];
  return {
    winnerReason: `${won.summary} Final score ${won.score} to ${lost.score}.`,
    loserReason: lost.weaknesses[0] || lost.summary,
  };
}

/** Turns the AI's marks into the winner, scores and explanation. */
export function buildJudgedResult(judgement, wordCounts) {
  const a = speakerResult("speakerA", judgement?.speakerA, wordCounts.speakerA);
  const b = speakerResult("speakerB", judgement?.speakerB, wordCounts.speakerB);

  const tie =
    Math.round(Math.abs(a.score - b.score) * 10) / 10 <= DRAW_MARGIN ||
    (a.score < MIN_WINNING_SCORE && b.score < MIN_WINNING_SCORE);
  const winner = tie ? null : a.score > b.score ? "speakerA" : "speakerB";

  return {
    leaderboard: [a, b]
      .map(({ speakerId, score }) => ({ speakerId, score }))
      .sort((x, y) => y.score - x.score),
    winnerSpeakerId: winner,
    tie,
    speakerBreakdown: { speakerA: a, speakerB: b },
    explanation: explain(judgement, winner, a, b),
  };
}
