// Pure helpers for debate result share cards. No Firebase imports here so the
// logic can be unit tested with `node --test`.

import { wasDecidedByMindChange } from "./mindCheck.js";

export const SHARE_CARD_VERSION = 1;
export const MAX_REASON_LENGTH = 280;
export const MAX_TITLE_LENGTH = 140;

const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{8,32}$/;

export function isValidShareId(value) {
  return typeof value === "string" && SHARE_ID_PATTERN.test(value);
}

export function truncateText(value, maxLength) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

function roundScore(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(Math.max(0, Math.min(100, number)) * 10) / 10;
}

function speakerName(participants, seat, fallback) {
  const participant = (participants || []).find((p) => p.seat === seat);
  return truncateText(participant?.displayName || fallback, 40) || fallback;
}

function speakerScore(finalScore, speakerId) {
  const entry = (finalScore?.leaderboard || []).find(
    (item) => item.speakerId === speakerId
  );
  if (entry) return roundScore(entry.score);
  return roundScore(finalScore?.speakerBreakdown?.[speakerId]?.score);
}

/**
 * Build the frozen, public copy of a finished debate's result.
 * Only fields listed here are ever made public: no transcript, no
 * per-dimension breakdown, no participant uids.
 */
export function buildShareCardSnapshot(debate) {
  const finalScore = debate?.finalScore;
  if (!finalScore) {
    throw new Error("Final score has not been computed yet");
  }

  const speakers = [
    {
      speakerId: "speakerA",
      name: speakerName(debate.participants, "speakerA", "Debater A"),
      score: speakerScore(finalScore, "speakerA"),
    },
    {
      speakerId: "speakerB",
      name: speakerName(debate.participants, "speakerB", "Debater B"),
      score: speakerScore(finalScore, "speakerB"),
    },
  ];

  const tie = Boolean(finalScore.tie) || !finalScore.winnerSpeakerId;
  const winnerSpeakerId = tie ? null : finalScore.winnerSpeakerId;

  return {
    version: SHARE_CARD_VERSION,
    debateId: debate.id,
    title: truncateText(debate.title || "Untitled debate", MAX_TITLE_LENGTH),
    motionText: truncateText(debate.motionText || "", MAX_TITLE_LENGTH * 2),
    debateMode: debate.debateMode || "video_voice",
    speakers,
    tie,
    winnerSpeakerId,
    decidedBy: finalScore.decidedBy || "judge",
    winnerReason: truncateText(
      finalScore.explanation?.winnerReason || "",
      MAX_REASON_LENGTH
    ),
    scoredAt: finalScore.computedAt || null,
  };
}

export function getShareCardHeadline(card) {
  if (!card || card.tie) return "It's a draw";
  const winner = (card.speakers || []).find(
    (speaker) => speaker.speakerId === card.winnerSpeakerId
  );
  return `${winner?.name || "Winner"} wins`;
}

export function getShareCardDescription(card) {
  const [a, b] = card?.speakers || [];
  const hasScores = a && b && !wasDecidedByMindChange(card);
  const scoreLine = hasScores ? `${a.name} ${a.score} vs ${b.name} ${b.score}` : "";
  return [getShareCardHeadline(card), scoreLine, card?.winnerReason]
    .filter(Boolean)
    .join(" · ");
}

export function getSiteOrigin(req) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");

  const headers = req?.headers || {};
  const proto = String(headers["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = String(headers["x-forwarded-host"] || headers.host || "").split(",")[0].trim();
  return host ? `${proto}://${host}` : "";
}

export function getShareCardPaths(shareId) {
  return {
    pagePath: `/r/${shareId}`,
    imagePath: `/api/share-cards/${shareId}/image`,
  };
}
