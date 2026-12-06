import test from "node:test";
import assert from "node:assert/strict";

import {
  compassDistance,
  compassFromAnswers,
  isOpenForOpponent,
  matchLabel,
  quadrantLabel,
  rankOpponents,
} from "../lib/debates/compass.js";

const QUESTIONS = [
  { id: "e1", axis: "economic", direction: 1 },
  { id: "e2", axis: "economic", direction: -1 },
  { id: "s1", axis: "social", direction: 1 },
  { id: "s2", axis: "social", direction: 1, weight: 2 },
  { id: "g1", axis: "global", direction: 1 },
];

test("compassFromAnswers returns null when no compass questions are answered", () => {
  assert.equal(compassFromAnswers({}, QUESTIONS), null);
  assert.equal(compassFromAnswers({ g1: 5 }, QUESTIONS), null);
});

test("compassFromAnswers normalises to -5..5 like aggregateAxes", () => {
  // economic: (5-3)*1 + (1-3)*-1 = 4, total |w| = 2 → 4/2*5 = 10 → clamped 5
  // social: (1-3)*1 + (2-3)*2 = -4, total |w| = 3 → -4/3*5 = -6.67 → clamped -5
  const compass = compassFromAnswers({ e1: 5, e2: 1, s1: 1, s2: 2 }, QUESTIONS);
  assert.equal(compass.economic, 5);
  assert.equal(compass.social, -5);
  assert.equal(compass.quadrant, "Libertarian Right");
  assert.equal(compass.answeredCount, 4);
});

test("compassFromAnswers adds hot-topic deltas as extra contributions", () => {
  const base = compassFromAnswers({ e1: 4, s1: 3 }, QUESTIONS);
  assert.equal(base.economic, 2.5); // 1/2*5

  const withHot = compassFromAnswers({ e1: 4, s1: 3 }, QUESTIONS, {
    economic: -2,
    social: 3,
  });
  assert.equal(withHot.economic, -2.5); // (1-2)/2*5
  assert.equal(withHot.social, 5); // 3/3*5
});

test("compassFromAnswers ignores non-numeric answers", () => {
  const compass = compassFromAnswers({ e1: "Yes", s1: 5 }, QUESTIONS);
  assert.equal(compass.economic, 0);
  assert.equal(compass.answeredCount, 1);
});

test("quadrantLabel names quadrants and the centre", () => {
  assert.equal(quadrantLabel({ economic: -3, social: 2 }), "Authoritarian Left");
  assert.equal(quadrantLabel({ economic: 3, social: 2 }), "Authoritarian Right");
  assert.equal(quadrantLabel({ economic: -3, social: -2 }), "Libertarian Left");
  assert.equal(quadrantLabel({ economic: 3, social: -2 }), "Libertarian Right");
  assert.equal(quadrantLabel({ economic: 0.3, social: -0.4 }), "Centrist");
  assert.equal(quadrantLabel(null), null);
});

test("compassDistance and matchLabel", () => {
  const libLeft = { economic: -4, social: -4 };
  const authRight = { economic: 4, social: 4 };
  const nearby = { economic: -3, social: -3.5 };

  assert.equal(compassDistance(libLeft, authRight), 11.3);
  assert.equal(compassDistance(libLeft, null), null);

  assert.equal(matchLabel(libLeft, authRight), "Opposite quadrant");
  assert.equal(matchLabel(libLeft, nearby), "Close to you");
  assert.equal(matchLabel(libLeft, { economic: 3, social: -4 }), "Strongly opposed");
  assert.equal(matchLabel(libLeft, { economic: -1, social: -2 }), "Different views");
  assert.equal(matchLabel(libLeft, undefined), "Compass unknown");
});

test("rankOpponents puts the most opposed first and unknowns last", () => {
  const me = { economic: -4, social: -4 };
  const ranked = rankOpponents(me, [
    { debate: { id: "near", createdAt: "2026-01-03" }, host: { compass: { economic: -3, social: -3 } } },
    { debate: { id: "unknown-old", createdAt: "2026-01-01" }, host: { compass: null } },
    { debate: { id: "far", createdAt: "2026-01-02" }, host: { compass: { economic: 5, social: 5 } } },
    { debate: { id: "unknown-new", createdAt: "2026-01-04" }, host: {} },
    { debate: { id: "mid", createdAt: "2026-01-05" }, host: { compass: { economic: 1, social: -4 } } },
  ]);

  assert.deepEqual(
    ranked.map((r) => r.debate.id),
    ["far", "mid", "near", "unknown-new", "unknown-old"]
  );
  assert.equal(ranked[0].matchLabel, "Opposite quadrant");
  assert.equal(ranked[3].distance, null);
});

test("rankOpponents without a viewer compass falls back to newest first", () => {
  const ranked = rankOpponents(null, [
    { debate: { id: "a", createdAt: "2026-01-01" }, host: { compass: { economic: 1, social: 1 } } },
    { debate: { id: "b", createdAt: "2026-01-02" }, host: { compass: { economic: 1, social: 1 } } },
  ]);
  assert.deepEqual(ranked.map((r) => r.debate.id), ["b", "a"]);
});

test("isOpenForOpponent only allows scheduled politics debates with one seat filled", () => {
  const debate = { status: "scheduled", domain: "politics", createdByUid: "host" };
  const hostOnly = [{ userUid: "host" }];

  assert.equal(isOpenForOpponent(debate, hostOnly, "me"), true);
  assert.equal(isOpenForOpponent(debate, hostOnly, "host"), false);
  assert.equal(isOpenForOpponent(debate, [...hostOnly, { userUid: "x" }], "me"), false);
  assert.equal(isOpenForOpponent(debate, [...hostOnly, { userUid: "me" }], "me"), false);
  assert.equal(isOpenForOpponent({ ...debate, status: "live" }, hostOnly, "me"), false);
  assert.equal(isOpenForOpponent({ ...debate, domain: "sports" }, hostOnly, "me"), false);
  assert.equal(isOpenForOpponent(debate, [], "me"), false);
});
