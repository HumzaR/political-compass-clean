import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_REASON_LENGTH,
  buildShareCardSnapshot,
  getShareCardDescription,
  getShareCardHeadline,
  getSiteOrigin,
  isValidShareId,
  truncateText,
} from "../lib/debates/shareCard.js";

function makeDebate(overrides = {}) {
  return {
    id: "debate-1",
    title: "Should voting be compulsory?",
    motionText: "This house would make voting compulsory",
    debateMode: "message",
    createdByUid: "owner-uid",
    participants: [
      { seat: "speakerA", userUid: "uid-a", displayName: "Alice" },
      { seat: "speakerB", userUid: "uid-b", displayName: "Bob" },
    ],
    finalScore: {
      leaderboard: [
        { speakerId: "speakerB", score: 71.26 },
        { speakerId: "speakerA", score: 64 },
      ],
      winnerSpeakerId: "speakerB",
      tie: false,
      speakerBreakdown: {
        speakerA: { score: 64, evidenceQuotes: ["secret quote"] },
        speakerB: { score: 71.26, evidenceQuotes: ["another quote"] },
      },
      explanation: {
        winnerReason: "Bob rebutted every point with evidence.",
        loserReason: "Alice repeated herself.",
      },
      computedAt: "2026-12-06T10:00:00.000Z",
    },
    ...overrides,
  };
}

test("snapshot keeps names, scores, winner and reason", () => {
  const card = buildShareCardSnapshot(makeDebate());
  assert.equal(card.debateId, "debate-1");
  assert.equal(card.title, "Should voting be compulsory?");
  assert.deepEqual(card.speakers, [
    { speakerId: "speakerA", name: "Alice", score: 64 },
    { speakerId: "speakerB", name: "Bob", score: 71.3 },
  ]);
  assert.equal(card.tie, false);
  assert.equal(card.winnerSpeakerId, "speakerB");
  assert.equal(card.winnerReason, "Bob rebutted every point with evidence.");
  assert.equal(getShareCardHeadline(card), "Bob wins");
});

test("snapshot never includes private fields", () => {
  const json = JSON.stringify(buildShareCardSnapshot(makeDebate()));
  for (const secret of ["secret quote", "uid-a", "uid-b", "owner-uid", "Alice repeated"]) {
    assert.equal(json.includes(secret), false, `leaked ${secret}`);
  }
});

test("snapshot handles a draw", () => {
  const debate = makeDebate();
  debate.finalScore = { ...debate.finalScore, tie: true, winnerSpeakerId: null };
  const card = buildShareCardSnapshot(debate);
  assert.equal(card.tie, true);
  assert.equal(card.winnerSpeakerId, null);
  assert.equal(getShareCardHeadline(card), "It's a draw");
});

test("snapshot falls back to default names and breakdown scores", () => {
  const debate = makeDebate({ participants: [] });
  debate.finalScore = { ...debate.finalScore, leaderboard: [] };
  const card = buildShareCardSnapshot(debate);
  assert.equal(card.speakers[0].name, "Debater A");
  assert.equal(card.speakers[1].name, "Debater B");
  assert.equal(card.speakers[1].score, 71.3);
});

test("snapshot requires a final score", () => {
  assert.throws(
    () => buildShareCardSnapshot(makeDebate({ finalScore: null })),
    /Final score has not been computed yet/
  );
});

test("long judge reasons are truncated", () => {
  const debate = makeDebate();
  debate.finalScore.explanation.winnerReason = "word ".repeat(200);
  const card = buildShareCardSnapshot(debate);
  assert.ok(card.winnerReason.length <= MAX_REASON_LENGTH);
  assert.ok(card.winnerReason.endsWith("…"));
  assert.equal(truncateText("  short  ", 10), "short");
});

test("description combines headline, scores and reason", () => {
  const card = buildShareCardSnapshot(makeDebate());
  assert.equal(
    getShareCardDescription(card),
    "Bob wins · Alice 64 vs Bob 71.3 · Bob rebutted every point with evidence."
  );
});

test("share ids are validated", () => {
  assert.equal(isValidShareId("AbC123_-xyZ"), true);
  assert.equal(isValidShareId("short"), false);
  assert.equal(isValidShareId("../etc/passwd"), false);
  assert.equal(isValidShareId(undefined), false);
});

test("site origin prefers env, then forwarded headers", () => {
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  assert.equal(
    getSiteOrigin({ headers: { host: "example.com", "x-forwarded-proto": "https" } }),
    "https://example.com"
  );
  process.env.NEXT_PUBLIC_SITE_URL = "https://site.test/";
  assert.equal(getSiteOrigin({ headers: { host: "other" } }), "https://site.test");
  if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = previous;
});
