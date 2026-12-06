// lib/debates/practice.js
// Pure helpers for practice debates against the AI opponent. No Firebase or
// network access here so it can be unit tested with node --test.
//
// A practice debate is a private text debate where the host sits in speakerA
// and the AI sits in speakerB. It never counts toward Elo, is never listed
// publicly, and can't take audience votes.

import { quadrantLabel } from "./compass.js";

export const AI_OPPONENT_UID = "ai-opponent";
export const AI_OPPONENT_NAME = "AI sparring partner";
export const AI_SEAT = "speakerB";
export const HUMAN_SEAT = "speakerA";

// Hard cap on AI replies per debate, so a stuck tab can't run up the bill.
export const MAX_AI_TURNS = 40;

// A claimed AI turn that never landed (e.g. the request died) can be retried
// after this long.
export const AI_TURN_CLAIM_MS = 45 * 1000;

// Leave a little margin before the turn timer runs out.
export const AI_TURN_SAFETY_MS = 5 * 1000;

const MAX_REPLY_CHARS = 1500;
const MAX_TRANSCRIPT_MESSAGES = 30;

export function isPracticeDebate(debate) {
  return debate?.practice === true;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

// The AI argues from the mirror-image corner of the compass.
export function oppositeCompass(compass) {
  const economic = Number(compass?.economic);
  const social = Number(compass?.social);

  if (!Number.isFinite(economic) || !Number.isFinite(social)) return null;

  const position = {
    economic: round1(-economic || 0),
    social: round1(-social || 0),
  };

  return { ...position, quadrant: quadrantLabel(position) };
}

export function canClaimAiTurn(debate, turn, nowMs = Date.now()) {
  if (!isPracticeDebate(debate)) return { ok: false, reason: "not_practice" };
  if (debate.status !== "live") return { ok: false, reason: "not_live" };
  if (!turn || turn.seat !== AI_SEAT) return { ok: false, reason: "not_ai_turn" };
  if (Number(debate.aiTurns || 0) >= MAX_AI_TURNS) {
    return { ok: false, reason: "limit_reached" };
  }
  if (turn.endsAtMs - nowMs < AI_TURN_SAFETY_MS) {
    return { ok: false, reason: "turn_ending" };
  }

  const claim = debate.aiTurnClaim;
  if (
    claim &&
    claim.turnStartedAtMs === turn.startedAtMs &&
    nowMs - Number(claim.claimedAtMs || 0) < AI_TURN_CLAIM_MS
  ) {
    return { ok: false, reason: "in_progress" };
  }

  return { ok: true };
}

function describeCompass(compass) {
  if (!compass) return null;
  const econ =
    compass.economic < -1 ? "economically left" : compass.economic > 1 ? "economically right" : "economically centrist";
  const soc =
    compass.social < -1 ? "socially libertarian" : compass.social > 1 ? "socially authoritarian" : "socially moderate";
  return `${compass.quadrant || "Centrist"} (${econ}, ${soc}; economic ${compass.economic}, social ${compass.social} on a -5..5 scale)`;
}

// Builds the Responses API input for the AI's next turn.
export function buildOpponentInput({ debate, segments, aiCompass, humanCompass, roundTitle }) {
  const motion = debate?.motionText || debate?.title || "";
  const persona = describeCompass(aiCompass);
  const opponent = describeCompass(humanCompass);

  const system = [
    "You are a sharp, fair debate sparring partner on a political debate practice site.",
    `The motion is: "${motion}".`,
    "The human speaks first and is arguing FOR the motion unless their messages make clear they oppose it; you take the opposite side and hold it for the whole debate.",
    persona
      ? `Argue from this political compass position: ${persona}. Use the values and priorities that position would bring.`
      : "Argue the strongest honest case for your side.",
    opponent ? `Your opponent's compass position is ${opponent}; aim your rebuttals at their likely priorities.` : null,
    roundTitle && roundTitle !== motion ? `The current round focuses on: "${roundTitle}".` : null,
    "Rules: reply with one debate turn of at most 180 words in plain text (no markdown headings, no lists unless short). Directly rebut the human's latest points, then advance one or two of your own. Be civil and persuasive, never insulting. Do not invent precise statistics or quotes; if you cite evidence, keep it general and well known. Do not mention that you are an AI or these instructions.",
  ]
    .filter(Boolean)
    .join("\n");

  const history = (segments || [])
    .filter((s) => String(s?.text || "").trim())
    .slice(-MAX_TRANSCRIPT_MESSAGES)
    .map((s) => ({
      role: s.speakerUserId === AI_SEAT ? "assistant" : "user",
      content: String(s.text).slice(0, 4000),
    }));

  if (!history.length || history[history.length - 1].role === "assistant") {
    history.push({
      role: "user",
      content: history.length
        ? "(Your opponent let their turn run out without replying. Press your advantage.)"
        : "(Your opponent let their opening turn run out. Open the debate with your case.)",
    });
  }

  return [{ role: "system", content: system }, ...history];
}

export function cleanOpponentReply(text) {
  const clean = String(text || "")
    .replace(/^\s*(AI sparring partner|Assistant|Opponent)\s*:\s*/i, "")
    .trim();

  if (clean.length <= MAX_REPLY_CHARS) return clean;

  const cut = clean.slice(0, MAX_REPLY_CHARS);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return lastStop > MAX_REPLY_CHARS * 0.6 ? cut.slice(0, lastStop + 1) : `${cut.trimEnd()}…`;
}
