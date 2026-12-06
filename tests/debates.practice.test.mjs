import test from "node:test";
import assert from "node:assert/strict";

import {
  AI_SEAT,
  AI_TURN_CLAIM_MS,
  MAX_AI_TURNS,
  buildOpponentInput,
  canClaimAiTurn,
  cleanOpponentReply,
  isPracticeDebate,
  oppositeCompass,
} from "../lib/debates/practice.js";

const NOW = 1_000_000;
const aiTurn = { seat: AI_SEAT, startedAtMs: NOW - 2000, endsAtMs: NOW + 58000 };
const liveDebate = { practice: true, status: "live", aiTurns: 0, aiTurnClaim: null };

test("isPracticeDebate only accepts the explicit flag", () => {
  assert.equal(isPracticeDebate({ practice: true }), true);
  assert.equal(isPracticeDebate({ practice: "true" }), false);
  assert.equal(isPracticeDebate({}), false);
  assert.equal(isPracticeDebate(null), false);
});

test("oppositeCompass mirrors both axes and relabels the quadrant", () => {
  const ai = oppositeCompass({ economic: -3.2, social: -2, quadrant: "Libertarian Left" });
  assert.deepEqual(ai, { economic: 3.2, social: 2, quadrant: "Authoritarian Right" });
  assert.equal(oppositeCompass({ economic: 0, social: 0 }).economic, 0);
  assert.equal(Object.is(oppositeCompass({ economic: 0, social: 0 }).economic, -0), false);
  assert.equal(oppositeCompass(null), null);
});

test("canClaimAiTurn allows the AI's turn once", () => {
  assert.deepEqual(canClaimAiTurn(liveDebate, aiTurn, NOW), { ok: true });

  const claimed = {
    ...liveDebate,
    aiTurnClaim: { turnStartedAtMs: aiTurn.startedAtMs, claimedAtMs: NOW - 1000 },
  };
  assert.equal(canClaimAiTurn(claimed, aiTurn, NOW).reason, "in_progress");

  // A stale claim (request died) can be retried.
  const stale = {
    ...liveDebate,
    aiTurnClaim: { turnStartedAtMs: aiTurn.startedAtMs, claimedAtMs: NOW - AI_TURN_CLAIM_MS - 1 },
  };
  assert.equal(canClaimAiTurn(stale, aiTurn, NOW).ok, true);
});

test("canClaimAiTurn refuses outside the AI's live turn or past the cap", () => {
  assert.equal(canClaimAiTurn({ ...liveDebate, practice: false }, aiTurn, NOW).reason, "not_practice");
  assert.equal(canClaimAiTurn({ ...liveDebate, status: "ended" }, aiTurn, NOW).reason, "not_live");
  assert.equal(canClaimAiTurn(liveDebate, { ...aiTurn, seat: "speakerA" }, NOW).reason, "not_ai_turn");
  assert.equal(canClaimAiTurn(liveDebate, null, NOW).reason, "not_ai_turn");
  assert.equal(
    canClaimAiTurn({ ...liveDebate, aiTurns: MAX_AI_TURNS }, aiTurn, NOW).reason,
    "limit_reached"
  );
  assert.equal(
    canClaimAiTurn(liveDebate, { ...aiTurn, endsAtMs: NOW + 1000 }, NOW).reason,
    "turn_ending"
  );
});

test("buildOpponentInput maps seats to roles and sets the opposing persona", () => {
  const input = buildOpponentInput({
    debate: { motionText: "This house would raise the minimum wage" },
    segments: [
      { speakerUserId: "speakerA", text: "Workers deserve more." },
      { speakerUserId: "speakerB", text: "It costs jobs." },
      { speakerUserId: "speakerA", text: "Evidence says otherwise." },
    ],
    aiCompass: { economic: 3, social: 2, quadrant: "Authoritarian Right" },
    humanCompass: { economic: -3, social: -2, quadrant: "Libertarian Left" },
  });

  assert.equal(input[0].role, "system");
  assert.match(input[0].content, /raise the minimum wage/);
  assert.match(input[0].content, /Authoritarian Right/);
  assert.match(input[0].content, /Libertarian Left/);
  assert.deepEqual(
    input.slice(1).map((m) => m.role),
    ["user", "assistant", "user"]
  );
});

test("buildOpponentInput nudges the AI when the human skipped their turn", () => {
  const opening = buildOpponentInput({ debate: { title: "Motion" }, segments: [] });
  assert.equal(opening.at(-1).role, "user");
  assert.match(opening.at(-1).content, /opening turn/);

  const skipped = buildOpponentInput({
    debate: { title: "Motion" },
    segments: [{ speakerUserId: "speakerB", text: "My point." }],
  });
  assert.equal(skipped.at(-1).role, "user");
  assert.match(skipped.at(-1).content, /run out/);
});

test("cleanOpponentReply strips name prefixes and trims long replies", () => {
  assert.equal(cleanOpponentReply("Assistant: Fair point, but..."), "Fair point, but...");
  const long = "This is a sentence. ".repeat(200);
  const cleaned = cleanOpponentReply(long);
  assert.ok(cleaned.length <= 1500);
  assert.ok(cleaned.endsWith("."));
});
