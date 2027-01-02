import test from "node:test";
import assert from "node:assert/strict";

import {
  ROUND_SETTINGS as S,
  STEPS,
  createPauseDetector,
  describeForJudge,
  openFloor,
  passFloor,
  resolveFloor,
  segmentRound,
  sidesFromHost,
} from "../lib/debates/rounds.js";

const T0 = Date.parse("2027-01-01T12:00:00.000Z");
const at = (seconds) => T0 + seconds * 1000;

function makeDebate(hostSide = "for", durationMinutes = 15) {
  const sides = sidesFromHost(hostSide);
  return { debateStyle: "rounds", durationMinutes, sides, floor: openFloor(sides, T0) };
}

test("the joiner gets the side the host did not pick, and For opens", () => {
  assert.deepEqual(sidesFromHost("against"), { speakerA: "against", speakerB: "for" });
  assert.equal(resolveFloor(makeDebate("for"), T0).seat, "speakerA");
  assert.equal(resolveFloor(makeDebate("against"), T0).seat, "speakerB");
});

test("nothing runs until both debaters are in, and other debates are untouched", () => {
  assert.equal(resolveFloor({ debateStyle: "rounds", floor: null }, T0), null);
  assert.equal(resolveFloor({ debateMode: "message", turn: {} }, T0), null);
  assert.equal(resolveFloor(makeDebate(), at(-3)).status, "starting");
});

test("run to the clock: openers, exchange, free debate, closings, in order", () => {
  const debate = makeDebate();
  const seen = [];
  for (let s = 0; s < 15 * 60; s += 1) {
    const floor = resolveFloor(debate, at(s));
    assert.ok(floor.turnSeconds <= 120, "nobody gets more than two minutes");
    if (seen.at(-1)?.turn !== floor.turn) seen.push(floor);
  }
  assert.deepEqual(
    seen.filter((f) => f.phase !== "free").map((f) => [f.phase, debate.sides[f.seat]]),
    STEPS.filter((s) => s.phase !== "free").map((s) => [s.phase, s.side])
  );
  const free = seen.filter((f) => f.phase === "free").map((f) => f.seat);
  assert.ok(free.length > 1);
  free.slice(1).forEach((seat, i) => assert.notEqual(seat, free[i]));
});

test("the overall limit ends the debate, then allows time for the last words", () => {
  for (const minutes of [10, 15, 20, 30]) {
    const debate = makeDebate("for", minutes);
    assert.equal(resolveFloor(debate, at(minutes * 60 - 1)).status, "speaking");
    const over = resolveFloor(debate, at(minutes * 60));
    assert.equal(over.status, "over");
    assert.equal(over.readyToJudge, false);
    assert.equal(
      resolveFloor(debate, at(minutes * 60 + S.wrapUpSeconds)).readyToJudge,
      true
    );
  }
});

test("handing over early moves on, and the saved time goes to free debate", () => {
  let debate = makeDebate();
  for (let turn = 0; turn < 6; turn += 1) {
    const { seat } = resolveFloor(debate, at(turn * 10 + 9));
    debate = { ...debate, floor: passFloor(debate, seat, turn, at(turn * 10 + 10)) };
  }
  const floor = resolveFloor(debate, at(60));
  assert.equal(floor.phase, "free");
  assert.equal(resolveFloor(debate, at(15 * 60 - 91)).phase, "free");
  assert.equal(resolveFloor(debate, at(15 * 60 - 90)).phase, "closing");
});

test("only the current speaker can pass, and only once per turn", () => {
  const debate = makeDebate();
  assert.equal(passFloor(debate, "speakerB", 0, at(5)), null);
  assert.equal(passFloor(debate, "speakerA", 1, at(5)), null);
  assert.equal(passFloor(debate, "speakerA", 0, at(-2)), null);
  const passed = { ...debate, floor: passFloor(debate, "speakerA", 0, at(5)) };
  assert.equal(passFloor(passed, "speakerA", 0, at(5.1)), null);
  // The clock ran out just before the request arrived.
  assert.equal(passFloor(debate, "speakerA", 0, at(61)), null);
});

test("a pass just before closings does not start a tiny free turn", () => {
  const debate = makeDebate();
  const nearEnd = at(15 * 60 - 2 * S.closingSeconds - 5);
  const floor = resolveFloor(debate, nearEnd);
  assert.equal(floor.phase, "free");
  const passed = { ...debate, floor: passFloor(debate, floor.seat, floor.turn, nearEnd) };
  assert.equal(resolveFloor(passed, nearEnd).phase, "closing");
});

test("late transcript belongs to the turn that was just finished", () => {
  const debate = makeDebate();
  assert.equal(segmentRound(debate, "speakerA", at(-1)), null);
  assert.equal(segmentRound(debate, "speakerA", at(30)).phase, "opener");
  const attackOver = at(181); // Against is now defending
  assert.equal(segmentRound(debate, "speakerA", attackOver).label, "Attack");
  assert.equal(segmentRound(debate, "speakerB", attackOver).label, "Defend");
  assert.equal(segmentRound(debate, "speakerA", at(15 * 60 + 2)).phase, "closing");
});

// Feed 10 levels a second; return the second at which the floor passes.
function passTime(phase, levelAt, seconds = 40) {
  const detector = createPauseDetector(phase, 0);
  for (let ms = 100; ms <= seconds * 1000; ms += 100) {
    if (detector.update(levelAt(ms / 1000), ms).pass) return ms / 1000;
  }
  return null;
}

test("a pause after speaking passes the floor; timed rounds wait longer", () => {
  const talkFor5 = (s) => (s < 5 ? 0.2 : 0.005);
  assert.ok(Math.abs(passTime("free", talkFor5) - 7) < 0.3);
  assert.ok(Math.abs(passTime("opener", talkFor5) - 9) < 0.3);
});

test("short breaths do not pass the floor, even over background noise", () => {
  const breaths = (s) => (s % 4 < 2.8 ? 0.25 : 0.05);
  assert.equal(passTime("free", breaths), null);
  const thenStops = (s) => (s < 12 ? breaths(s) : 0.05);
  const passed = passTime("free", thenStops);
  assert.ok(passed >= 12 && passed < 15, `passed at ${passed}`);
});

test("never speaking passes the floor in free debate only", () => {
  const quiet = () => 0.001;
  assert.equal(passTime("free", quiet), S.noSpeechSecondsFree);
  assert.equal(passTime("opener", quiet), null);
  // No readings at all: the meter is broken, so don't cut anyone off.
  assert.equal(passTime("free", () => 0), null);
});

test("the judge is told sides only for the new format", () => {
  const info = describeForJudge(makeDebate("against"));
  assert.equal(info.sides.speakerA, "Against the motion");
  assert.equal(info.sides.speakerB, "For the motion");
  assert.equal(describeForJudge({ debateMode: "message" }), null);
});
