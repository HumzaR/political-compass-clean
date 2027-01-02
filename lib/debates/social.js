import { wasDecidedByMindChange } from "./mindCheck.js";

// Pure helpers for the social side of debates: visibility, public views,
// audience voting and Elo ratings. No Firestore access here so it stays testable.

export const VISIBILITIES = ["public", "private"];
export const DEFAULT_VISIBILITY = "public";
export const VOTE_CHOICES = ["speakerA", "speakerB", "draw"];
export const VOTING_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SPECTATOR_ACTIVE_MS = 45 * 1000;
export const DEFAULT_RATING = 1200;
export const ELO_K = 32;
// When a debater admits their mind was changed, ratings move far less (4 points
// each way between equals, not 16), so being honest costs little and friends
// gain little by conceding to each other. What one gains the other loses.
export const MIND_CHANGE_ELO_K = 8;
const MIN_RATED_WORDS = 5;

// Debates created before visibility existed have no field and stay private.
export function isPublicDebate(debate) {
  return debate?.visibility === "public";
}

export function normaliseVisibility(value) {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_VISIBILITY;
  }
  return VISIBILITIES.includes(value) ? value : null;
}

export function getSeatParticipant(debate, seat) {
  return (debate?.participants || []).find((p) => p.seat === seat) || null;
}

export function isDebateParticipant(debate, uid) {
  if (!uid) return false;
  if (debate?.createdByUid === uid) return true;
  return (debate?.participants || []).some((p) => p.userUid === uid);
}

function publicParticipant(participant) {
  if (!participant) return null;
  return {
    seat: participant.seat || null,
    role: participant.role || null,
    displayName: participant.displayName || null,
  };
}

// What anyone may see about a debate: no uids, no live call tokens.
export function toPublicDebate(debate) {
  if (!debate) return null;
  const finalScore = debate.finalScore || null;
  return {
    id: debate.id,
    title: debate.title || "",
    motionText: debate.motionText || "",
    measureOfSuccess: debate.measureOfSuccess || null,
    debateMode: debate.debateMode || "video_voice",
    format: debate.format || null,
    durationMinutes: debate.durationMinutes ?? null,
    domain: debate.domain || null,
    status: debate.status || "scheduled",
    sides: debate.sides || null,
    visibility: debate.visibility || "private",
    createdAt: debate.createdAt || null,
    startedAt: debate.startedAt || null,
    endedAt: debate.endedAt || null,
    speakerA: publicParticipant(getSeatParticipant(debate, "speakerA")),
    speakerB: publicParticipant(getSeatParticipant(debate, "speakerB")),
    rounds: (debate.rounds || []).map((r) => ({
      id: r.id,
      roundNumber: r.roundNumber,
      title: r.title || "",
      subtopic: r.subtopic || "",
      status: r.status || null,
    })),
    finalScore: finalScore
      ? {
          winnerSpeakerId: finalScore.winnerSpeakerId || null,
          tie: !!finalScore.tie,
          decidedBy: finalScore.decidedBy || "judge",
          leaderboard: finalScore.leaderboard || [],
          explanation: finalScore.explanation || null,
          computedAt: finalScore.computedAt || null,
        }
      : null,
  };
}

// Remove fields that must never leave the server in list views.
export function stripPrivateFields(debate) {
  if (!debate) return debate;
  // eslint-disable-next-line no-unused-vars
  const { live, ...rest } = debate;
  return { ...rest, hasLiveSession: !!live };
}

const STATUS_ORDER = { live: 0, scheduled: 1, ended: 2 };

// Live first, then upcoming, then finished; newest first within each group.
export function sortPublicDebates(debates) {
  return [...(debates || [])].sort((a, b) => {
    const byStatus =
      (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3);
    if (byStatus !== 0) return byStatus;
    const aTime = a.endedAt || a.startedAt || a.createdAt || "";
    const bTime = b.endedAt || b.startedAt || b.createdAt || "";
    return String(bTime).localeCompare(String(aTime));
  });
}

export function getVotingWindow(debate, now = Date.now()) {
  if (!isPublicDebate(debate)) {
    return { open: false, reason: "private", closesAt: null };
  }
  if (debate.status === "live") {
    return { open: true, reason: "live", closesAt: null };
  }
  if (debate.status === "ended") {
    const endedMs = Date.parse(debate.endedAt || "");
    if (!Number.isFinite(endedMs)) {
      return { open: false, reason: "closed", closesAt: null };
    }
    const closesAtMs = endedMs + VOTING_WINDOW_MS;
    return {
      open: now < closesAtMs,
      reason: now < closesAtMs ? "ended" : "closed",
      closesAt: new Date(closesAtMs).toISOString(),
    };
  }
  return { open: false, reason: "not_started", closesAt: null };
}

export function tallyVotes(votes) {
  const tally = { speakerA: 0, speakerB: 0, draw: 0, total: 0 };
  for (const vote of votes || []) {
    if (VOTE_CHOICES.includes(vote?.choice)) {
      tally[vote.choice] += 1;
      tally.total += 1;
    }
  }
  let winner = null;
  if (tally.total > 0) {
    if (tally.speakerA > tally.speakerB) winner = "speakerA";
    else if (tally.speakerB > tally.speakerA) winner = "speakerB";
    else winner = "draw";
  }
  return { ...tally, winner };
}

// Counts are hidden until the debate ends so early votes don't sway later ones.
export function publicTally(tally, debate) {
  if (debate?.status === "ended") return { ...tally, hidden: false };
  return {
    speakerA: null,
    speakerB: null,
    draw: null,
    total: tally.total,
    winner: null,
    hidden: true,
  };
}

export function expectedScore(ratingA, ratingB) {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

// scoreA: 1 = A wins, 0 = B wins, 0.5 = draw.
export function computeElo(ratingA, ratingB, scoreA, k = ELO_K) {
  const expectedA = expectedScore(ratingA, ratingB);
  const deltaA = Math.round(k * (scoreA - expectedA));
  return {
    speakerA: ratingA + deltaA,
    speakerB: ratingB - deltaA,
    deltaA,
  };
}

// Which outcome, if any, a final AI score should feed into ratings.
export function getRatedOutcome(finalScore) {
  if (!finalScore) return null;
  if (finalScore.source === "daily_transcript_no_speech") return null;
  // Nobody argued, so there was no debate to rate.
  if (
    wasDecidedByMindChange(finalScore) &&
    !(finalScore.transcriptWordCount >= MIN_RATED_WORDS)
  ) {
    return null;
  }
  if (finalScore.tie) return 0.5;
  if (finalScore.winnerSpeakerId === "speakerA") return 1;
  if (finalScore.winnerSpeakerId === "speakerB") return 0;
  return null;
}

export function getRatingK(finalScore) {
  return wasDecidedByMindChange(finalScore) ? MIND_CHANGE_ELO_K : ELO_K;
}
