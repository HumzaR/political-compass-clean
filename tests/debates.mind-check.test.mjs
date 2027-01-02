import test from "node:test";
import assert from "node:assert/strict";

import {
  buildMindChangeResult,
  MIND_CHECK_SECONDS,
  openMindCheck,
  resolveMindCheck,
  winnerByMindChange,
} from "../lib/debates/mindCheck.js";
import { computeElo, getRatedOutcome, getRatingK } from "../lib/debates/social.js";
import {
  buildShareCardSnapshot,
  getShareCardDescription,
} from "../lib/debates/shareCard.js";

const NOW = Date.parse("2027-01-02T20:00:00Z");
const pair = [
  { seat: "speakerA", displayName: "Sam" },
  { seat: "speakerB", displayName: "Alex" },
];
const ended = (mindCheck) => ({ status: "ended", mindCheck });

test("one changed mind makes the other debater win", () => {
  assert.equal(winnerByMindChange({ speakerA: true, speakerB: false }), "speakerB");
  assert.equal(winnerByMindChange({ speakerA: false, speakerB: true }), "speakerA");
  // The other debater left without answering.
  assert.equal(winnerByMindChange({ speakerA: true }), "speakerB");
});

test("both, neither or no answers leave it to the judge", () => {
  assert.equal(winnerByMindChange({ speakerA: true, speakerB: true }), null);
  assert.equal(winnerByMindChange({ speakerA: false, speakerB: false }), null);
  assert.equal(winnerByMindChange({}), null);
});

test("the question stays open until both reply or time runs out", () => {
  const check = openMindCheck(pair, NOW);
  assert.equal(resolveMindCheck(ended(check), NOW).open, true);

  const one = { ...check, answered: { speakerA: true, speakerB: false } };
  assert.equal(resolveMindCheck(ended(one), NOW + 1000).open, true);
  assert.equal(resolveMindCheck(ended(one), NOW + MIND_CHECK_SECONDS * 1000).open, false);

  const both = { ...check, answered: { speakerA: true, speakerB: true } };
  assert.equal(resolveMindCheck(ended(both), NOW + 1000).open, false);
});

test("nothing to ask without an opponent, or for older debates", () => {
  assert.equal(resolveMindCheck(ended(openMindCheck([pair[0]], NOW)), NOW).open, false);
  assert.equal(resolveMindCheck({ status: "ended" }, NOW), null);
  assert.equal(resolveMindCheck({ status: "live", mindCheck: openMindCheck(pair, NOW) }, NOW), null);
});

test("a changed mind moves ratings by a small, equal amount", () => {
  const result = buildMindChangeResult({
    winner: "speakerB",
    participants: pair,
    transcriptWordCount: 200,
  });
  assert.equal(getRatedOutcome(result), 0);
  assert.deepEqual(computeElo(1200, 1200, 0, getRatingK(result)), {
    speakerA: 1196,
    speakerB: 1204,
    deltaA: -4,
  });
  assert.equal(getRatingK({ decidedBy: "judge" }), 32);
  assert.equal(getRatedOutcome({ ...result, transcriptWordCount: 0 }), null);
});

test("share cards for a changed mind leave out the scores", () => {
  const finalScore = buildMindChangeResult({
    winner: "speakerB",
    participants: pair,
    transcriptWordCount: 200,
  });
  const card = buildShareCardSnapshot({ id: "d", title: "T", participants: pair, finalScore });
  assert.equal(
    getShareCardDescription(card),
    "Alex wins · Sam said this debate changed their mind, so Alex wins."
  );
});
