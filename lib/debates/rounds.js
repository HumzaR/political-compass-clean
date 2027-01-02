// The "structured rounds" format for live voice/video debates:
// openers, one attack/defend exchange each way, free-flowing debate, closings.
//
// A debate stores `floor`: who is speaking, in which step, since when. Like
// turns.js, running out of time needs no server job: resolveFloor() works out
// the current speaker from the stored floor and the clock. Server and browser
// share this file, so both always agree.

import { otherSeat } from "./turns.js";

export const ROUNDS_STYLE = "rounds";

// Every length and pause in the format. Change them here.
export const ROUND_SETTINGS = {
  openerSeconds: 60, // per side
  attackSeconds: 60,
  defendSeconds: 60,
  freeTurnSeconds: 120, // most anyone can speak in one go in free debate
  closingSeconds: 45, // per side
  minFreeTurnSeconds: 15, // less than this left: go straight to closings
  readyCountdownSeconds: 5, // both in the call -> first opener
  wrapUpSeconds: 4, // lets the last words reach the transcript before judging
  silenceSecondsFixed: 4, // pause that passes the floor in timed rounds
  silenceSecondsFree: 2, // pause that passes the floor in free debate
  noSpeechSecondsFree: 10, // free debate: never started speaking, pass it on
};

export const ROUNDS_DURATION_OPTIONS = [10, 15, 20, 30];
export const DEFAULT_ROUNDS_DURATION = 15;

export const PHASES = [
  { id: "opener", label: "Openers" },
  { id: "exchange", label: "Attack and defend" },
  { id: "free", label: "Free debate" },
  { id: "closing", label: "Closings" },
];

// For opens, Against closes first, so each side gets one first and one last word.
export const STEPS = [
  { phase: "opener", side: "for", seconds: "openerSeconds", label: "Opening points", hint: "Give your strongest points." },
  { phase: "opener", side: "against", seconds: "openerSeconds", label: "Opening points", hint: "Give your strongest points." },
  { phase: "exchange", side: "for", seconds: "attackSeconds", label: "Attack", hint: "Challenge the points Against just made." },
  { phase: "exchange", side: "against", seconds: "defendSeconds", label: "Defend", hint: "Answer that attack." },
  { phase: "exchange", side: "against", seconds: "attackSeconds", label: "Attack", hint: "Challenge the points For opened with." },
  { phase: "exchange", side: "for", seconds: "defendSeconds", label: "Defend", hint: "Answer that attack." },
  { phase: "free", side: "against", seconds: "freeTurnSeconds", label: "Free debate", hint: "Argue freely. Pause to hand over." },
  { phase: "closing", side: "against", seconds: "closingSeconds", label: "Closing statement", hint: "Sum up why your side won." },
  { phase: "closing", side: "for", seconds: "closingSeconds", label: "Closing statement", hint: "Sum up why your side won." },
];

const FREE_STEP = STEPS.findIndex((step) => step.phase === "free");

export function isRoundsDebate(debate) {
  return debate?.debateStyle === ROUNDS_STYLE;
}

export function normaliseSide(value) {
  return value === "against" ? "against" : "for";
}

// The host always sits in seat A.
export function sidesFromHost(hostSide) {
  const side = normaliseSide(hostSide);
  return { speakerA: side, speakerB: side === "for" ? "against" : "for" };
}

export function sideLabel(side) {
  if (side === "for") return "For";
  if (side === "against") return "Against";
  return "";
}

export function seatForSide(sides, side) {
  return sides?.speakerA === side ? "speakerA" : "speakerB";
}

export function normaliseRoundsDuration(value) {
  const number = Number(value);
  return ROUNDS_DURATION_OPTIONS.includes(number) ? number : DEFAULT_ROUNDS_DURATION;
}

export function openFloor(sides, startsAtMs) {
  return {
    startsAt: new Date(startsAtMs).toISOString(),
    turn: 0,
    step: 0,
    seat: seatForSide(sides, STEPS[0].side),
    startedAtMs: startsAtMs,
    previous: null,
  };
}

function totalEndMs(debate) {
  return (
    Date.parse(debate.floor.startsAt) +
    normaliseRoundsDuration(debate.durationMinutes) * 60_000
  );
}

// Free debate stops early enough for both closings to fit in the overall limit.
function freeEndMs(debate) {
  return totalEndMs(debate) - 2 * ROUND_SETTINGS.closingSeconds * 1000;
}

function turnEndMs(debate, floor) {
  const step = STEPS[floor.step];
  const end = floor.startedAtMs + ROUND_SETTINGS[step.seconds] * 1000;
  return step.phase === "free" ? Math.min(end, freeEndMs(debate)) : end;
}

// The floor after the current turn ends at `atMs`. step === STEPS.length: over.
function nextFloor(debate, floor, atMs) {
  const next = {
    ...floor,
    turn: floor.turn + 1,
    startedAtMs: atMs,
    previous: { seat: floor.seat, step: floor.step },
  };

  if (
    floor.step === FREE_STEP &&
    freeEndMs(debate) - atMs >= ROUND_SETTINGS.minFreeTurnSeconds * 1000
  ) {
    return { ...next, seat: otherSeat(floor.seat) };
  }

  const step = floor.step + 1;
  return {
    ...next,
    step,
    seat: STEPS[step] ? seatForSide(debate.sides, STEPS[step].side) : null,
  };
}

function currentFloor(debate, nowMs) {
  let floor = debate.floor;
  while (floor.step < STEPS.length && nowMs >= turnEndMs(debate, floor)) {
    floor = nextFloor(debate, floor, turnEndMs(debate, floor));
  }
  return floor;
}

/**
 * Where the debate is right now, or null before both debaters are in the call.
 * status: "starting" (countdown), "speaking", "over".
 */
export function resolveFloor(debate, nowMs = Date.now()) {
  if (!isRoundsDebate(debate) || !debate.floor?.startsAt) return null;

  const floor = currentFloor(debate, nowMs);
  const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000));
  const overall = {
    turn: floor.turn,
    previous: floor.previous,
    totalRemainingSeconds: Math.min(
      seconds(totalEndMs(debate) - nowMs),
      normaliseRoundsDuration(debate.durationMinutes) * 60
    ),
  };

  if (floor.step >= STEPS.length) {
    return {
      ...overall,
      status: "over",
      seat: null,
      phase: null,
      totalRemainingSeconds: 0,
      readyToJudge: nowMs >= floor.startedAtMs + ROUND_SETTINGS.wrapUpSeconds * 1000,
    };
  }

  const step = STEPS[floor.step];
  const endsAtMs = turnEndMs(debate, floor);

  return {
    ...overall,
    status: nowMs < floor.startedAtMs ? "starting" : "speaking",
    startsInSeconds: seconds(floor.startedAtMs - nowMs),
    seat: floor.seat,
    step: floor.step,
    phase: step.phase,
    label: step.label,
    hint: step.hint,
    turnSeconds: Math.round((endsAtMs - floor.startedAtMs) / 1000),
    remainingSeconds: seconds(endsAtMs - Math.max(nowMs, floor.startedAtMs)),
  };
}

/**
 * The floor after `seat` hands over, or null if `turn` is not theirs to end
 * (the clock or an earlier request already moved it on).
 */
export function passFloor(debate, seat, turn, nowMs = Date.now()) {
  if (!isRoundsDebate(debate) || !debate.floor?.startsAt) return null;
  const floor = currentFloor(debate, nowMs);
  if (floor.seat !== seat || floor.turn !== turn || nowMs < floor.startedAtMs) {
    return null;
  }
  return nextFloor(debate, floor, nowMs);
}

/**
 * Which round a piece of transcript belongs to. Transcription arrives a second
 * or two late, so words from someone who no longer has the floor belong to the
 * turn they just finished. Null: said before the debate began, don't keep it.
 */
export function segmentRound(debate, seat, nowMs = Date.now()) {
  const floor = resolveFloor(debate, nowMs);
  if (!floor || floor.status === "starting") return null;
  const usePrevious = floor.seat !== seat && floor.previous;
  const step = STEPS[usePrevious ? floor.previous.step : floor.step];
  return step ? { phase: step.phase, label: step.label } : null;
}

/**
 * Decides from microphone levels when a speaker has finished. Call update()
 * with each level (0 to 1); it returns how long they have been quiet and
 * whether the floor should pass. Background noise is learned as it goes.
 */
export function createPauseDetector(phase, startMs) {
  const free = phase === "free";
  const limitMs =
    1000 *
    (free ? ROUND_SETTINGS.silenceSecondsFree : ROUND_SETTINGS.silenceSecondsFixed);
  let noise = 0.02;
  let spokenMs = 0;
  let gotReading = false; // all zeros means the level meter isn't working
  let lastMs = startMs;
  let lastVoiceMs = startMs;

  return {
    update(level, nowMs) {
      const gapMs = Math.min(500, Math.max(0, nowMs - lastMs));
      lastMs = nowMs;
      gotReading = gotReading || level > 0;
      const speaking = level > Math.max(0.03, noise * 2.5);
      // Follow quiet quickly and louder backgrounds slowly.
      noise += (level - noise) * (level < noise ? 0.3 : 0.005);
      noise = Math.min(noise, 0.1);

      if (speaking) {
        spokenMs += gapMs;
        lastVoiceMs = nowMs;
      }

      const hasSpoken = spokenMs >= 600;
      const quietMs = nowMs - lastVoiceMs;
      const pass = hasSpoken
        ? quietMs >= limitMs
        : free &&
          gotReading &&
          nowMs - startMs >= ROUND_SETTINGS.noSpeechSecondsFree * 1000;

      return { speaking, pass, passing: hasSpoken && !pass && quietMs >= limitMs / 2 };
    },
  };
}

// What the AI judge needs to know about the format. Scoring is unchanged.
export function describeForJudge(debate) {
  if (!isRoundsDebate(debate) || !debate.sides) return null;
  return {
    sides: {
      speakerA: `${sideLabel(debate.sides.speakerA)} the motion`,
      speakerB: `${sideLabel(debate.sides.speakerB)} the motion`,
    },
    rounds: [
      "Openers: each side gives its points.",
      "Attack and defend: For attacks and Against defends, then Against attacks and For defends.",
      "Free debate: both sides argue freely, one speaker at a time.",
      "Closings: a short closing statement each.",
    ],
    guidance:
      "Judge each speaker on how well they argue their assigned side, not on which side you agree with. Transcript lines name the speaker's side and the round. Speaking time does not have to be equal.",
  };
}
