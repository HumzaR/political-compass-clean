import test from "node:test";
import assert from "node:assert/strict";

import {
  computeElo,
  getRatedOutcome,
  getVotingWindow,
  isDebateParticipant,
  isPublicDebate,
  normaliseVisibility,
  publicTally,
  sortPublicDebates,
  stripPrivateFields,
  tallyVotes,
  toPublicDebate,
} from "../lib/debates/social.js";

test("debates without a visibility field are private", () => {
  assert.equal(isPublicDebate({ status: "live" }), false);
  assert.equal(isPublicDebate({ visibility: "private" }), false);
  assert.equal(isPublicDebate({ visibility: "public" }), true);
});

test("normaliseVisibility defaults to public and rejects junk", () => {
  assert.equal(normaliseVisibility(undefined), "public");
  assert.equal(normaliseVisibility("private"), "private");
  assert.equal(normaliseVisibility("secret"), null);
});

test("toPublicDebate hides uids and live call details", () => {
  const view = toPublicDebate({
    id: "d1",
    title: "Motion",
    visibility: "public",
    createdByUid: "uid-host",
    live: { roomUrl: "https://x.daily.co/d1", token: "secret" },
    participants: [
      { userUid: "uid-host", seat: "speakerA", role: "host", displayName: "Ann" },
      { userUid: "uid-guest", seat: "speakerB", role: "guest", displayName: "Bo" },
    ],
  });
  const json = JSON.stringify(view);
  assert.ok(!json.includes("uid-host"));
  assert.ok(!json.includes("uid-guest"));
  assert.ok(!json.includes("secret"));
  assert.equal(view.speakerA.displayName, "Ann");
  assert.equal(view.speakerB.displayName, "Bo");
});

test("stripPrivateFields drops the live session", () => {
  const out = stripPrivateFields({ id: "d1", live: { token: "t" } });
  assert.equal(out.live, undefined);
  assert.equal(out.hasLiveSession, true);
});

test("isDebateParticipant covers owner and seated users", () => {
  const debate = { createdByUid: "a", participants: [{ userUid: "b" }] };
  assert.equal(isDebateParticipant(debate, "a"), true);
  assert.equal(isDebateParticipant(debate, "b"), true);
  assert.equal(isDebateParticipant(debate, "c"), false);
  assert.equal(isDebateParticipant(debate, null), false);
});

test("sortPublicDebates puts live first, then upcoming, then newest ended", () => {
  const sorted = sortPublicDebates([
    { id: "old", status: "ended", endedAt: "2026-01-01T00:00:00Z" },
    { id: "soon", status: "scheduled", createdAt: "2026-01-02T00:00:00Z" },
    { id: "new", status: "ended", endedAt: "2026-02-01T00:00:00Z" },
    { id: "live", status: "live", startedAt: "2026-01-01T00:00:00Z" },
  ]);
  assert.deepEqual(sorted.map((d) => d.id), ["live", "soon", "new", "old"]);
});

test("voting is open while live and for 24 hours after the end", () => {
  const endedAt = "2026-06-01T12:00:00.000Z";
  const ended = Date.parse(endedAt);
  assert.equal(getVotingWindow({ visibility: "public", status: "live" }).open, true);
  assert.equal(getVotingWindow({ visibility: "public", status: "scheduled" }).open, false);
  assert.equal(getVotingWindow({ visibility: "private", status: "live" }).open, false);
  const debate = { visibility: "public", status: "ended", endedAt };
  assert.equal(getVotingWindow(debate, ended + 60_000).open, true);
  const closed = getVotingWindow(debate, ended + 25 * 3600_000);
  assert.equal(closed.open, false);
  assert.equal(closed.reason, "closed");
});

test("tallyVotes counts valid votes and picks a winner", () => {
  const tally = tallyVotes([
    { choice: "speakerA" },
    { choice: "speakerA" },
    { choice: "speakerB" },
    { choice: "draw" },
    { choice: "nonsense" },
  ]);
  assert.deepEqual(tally, { speakerA: 2, speakerB: 1, draw: 1, total: 4, winner: "speakerA" });
  assert.equal(tallyVotes([{ choice: "speakerA" }, { choice: "speakerB" }]).winner, "draw");
  assert.equal(tallyVotes([]).winner, null);
});

test("publicTally hides the split until the debate ends", () => {
  const tally = tallyVotes([{ choice: "speakerA" }]);
  const live = publicTally(tally, { status: "live" });
  assert.equal(live.hidden, true);
  assert.equal(live.speakerA, null);
  assert.equal(live.total, 1);
  assert.equal(publicTally(tally, { status: "ended" }).speakerA, 1);
});

test("computeElo is zero-sum and rewards upsets more", () => {
  const even = computeElo(1200, 1200, 1);
  assert.equal(even.speakerA, 1216);
  assert.equal(even.speakerB, 1184);
  const upset = computeElo(1000, 1400, 1);
  assert.ok(upset.deltaA > even.deltaA);
  const draw = computeElo(1200, 1200, 0.5);
  assert.equal(draw.deltaA, 0);
});

test("getRatedOutcome maps the AI verdict and skips empty debates", () => {
  assert.equal(getRatedOutcome({ winnerSpeakerId: "speakerA" }), 1);
  assert.equal(getRatedOutcome({ winnerSpeakerId: "speakerB" }), 0);
  assert.equal(getRatedOutcome({ tie: true }), 0.5);
  assert.equal(getRatedOutcome({ source: "daily_transcript_no_speech", tie: true }), null);
  assert.equal(getRatedOutcome(null), null);
});
