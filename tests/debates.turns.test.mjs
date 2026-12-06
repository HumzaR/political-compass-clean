import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_TURN_SECONDS,
  normaliseTurnSeconds,
  otherSeat,
  resolveTurn,
} from "../lib/debates/turns.js";

const start = "2026-01-01T00:00:00.000Z";
const startMs = Date.parse(start);

test("normaliseTurnSeconds only accepts the offered lengths", () => {
  assert.equal(normaliseTurnSeconds(60), 60);
  assert.equal(normaliseTurnSeconds("120"), 120);
  assert.equal(normaliseTurnSeconds(45), DEFAULT_TURN_SECONDS);
  assert.equal(normaliseTurnSeconds(null), DEFAULT_TURN_SECONDS);
});

test("otherSeat flips speakers", () => {
  assert.equal(otherSeat("speakerA"), "speakerB");
  assert.equal(otherSeat("speakerB"), "speakerA");
});

test("resolveTurn returns null without a stored turn", () => {
  assert.equal(resolveTurn(null, 90, startMs), null);
  assert.equal(resolveTurn({ seat: "speakerA" }, 90, startMs), null);
});

test("resolveTurn counts down within the current turn", () => {
  const turn = resolveTurn({ seat: "speakerA", startedAt: start }, 90, startMs + 30_000);
  assert.equal(turn.seat, "speakerA");
  assert.equal(turn.remainingSeconds, 60);
  assert.equal(turn.skippedTurns, 0);
});

test("resolveTurn passes the turn when time runs out", () => {
  const turn = resolveTurn({ seat: "speakerA", startedAt: start }, 90, startMs + 90_000);
  assert.equal(turn.seat, "speakerB");
  assert.equal(turn.remainingSeconds, 90);
  assert.equal(turn.skippedTurns, 1);

  const later = resolveTurn({ seat: "speakerA", startedAt: start }, 90, startMs + 200_000);
  assert.equal(later.seat, "speakerA");
  assert.equal(later.skippedTurns, 2);
  assert.equal(later.remainingSeconds, 70);
});
