// "Was your mind changed?" When a debate ends, both debaters are asked. One yes
// means the other debater wins outright; otherwise the AI judge decides.
//
// The debate stores who has replied and when time runs out. What they said
// stays in a server-only collection until the result is out, so neither
// debater can see or react to the other's answer. Server and browser share
// this file.

// Someone who leaves without answering counts as "no" after this long.
export const MIND_CHECK_SECONDS = 45;

export const MIND_CHANGED = "mind_changed";

export function openMindCheck(participants, nowMs = Date.now()) {
  const seats = new Set((participants || []).map((p) => p.seat));
  const bothSeated = seats.has("speakerA") && seats.has("speakerB");

  return {
    answered: { speakerA: false, speakerB: false },
    // Nobody to win against: nothing to ask, go straight to the judge.
    closesAt: new Date(
      nowMs + (bothSeated ? MIND_CHECK_SECONDS * 1000 : 0)
    ).toISOString(),
  };
}

// Null for debates that haven't ended, or ended before this existed.
export function resolveMindCheck(debate, nowMs = Date.now()) {
  const check = debate?.mindCheck;
  if (debate?.status !== "ended" || !check) return null;

  const answered = {
    speakerA: !!check.answered?.speakerA,
    speakerB: !!check.answered?.speakerB,
  };
  const remainingMs = Math.max(0, Date.parse(check.closesAt) - nowMs) || 0;

  return {
    answered,
    open: remainingMs > 0 && !(answered.speakerA && answered.speakerB),
    remainingSeconds: Math.ceil(remainingMs / 1000),
  };
}

/**
 * answers: { speakerA?: boolean, speakerB?: boolean }, true = mind changed.
 * Returns the seat that wins, or null when the judge should decide.
 */
export function winnerByMindChange(answers) {
  const a = answers?.speakerA === true;
  const b = answers?.speakerB === true;
  if (a === b) return null;
  return a ? "speakerB" : "speakerA";
}

export function wasDecidedByMindChange(result) {
  return result?.decidedBy === MIND_CHANGED;
}

function nameOf(participants, seat) {
  const name = (participants || []).find((p) => p.seat === seat)?.displayName;
  return name || (seat === "speakerA" ? "Debater A" : "Debater B");
}

export function buildMindChangeResult({ winner, participants, transcriptWordCount }) {
  const loser = winner === "speakerA" ? "speakerB" : "speakerA";

  return {
    decidedBy: MIND_CHANGED,
    source: MIND_CHANGED,
    transcriptWordCount,
    leaderboard: [],
    winnerSpeakerId: winner,
    tie: false,
    explanation: {
      winnerReason: `${nameOf(participants, loser)} said this debate changed their mind, so ${nameOf(participants, winner)} wins.`,
      loserReason: "",
    },
    computedAt: new Date().toISOString(),
  };
}
