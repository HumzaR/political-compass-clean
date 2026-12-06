// Turn-taking for text ("message") debates.
//
// A debate stores the turn that was last set explicitly: { seat, startedAt }.
// If the speaker lets their time run out, the turn passes to the other seat
// without any server job: resolveTurn() works out the current turn from the
// stored one, the turn length and the clock. Server and browser share this.

export const TURN_SECONDS_OPTIONS = [60, 90, 120, 180];
export const DEFAULT_TURN_SECONDS = 90;

export function normaliseTurnSeconds(value) {
  const number = Number(value);
  return TURN_SECONDS_OPTIONS.includes(number) ? number : DEFAULT_TURN_SECONDS;
}

export function otherSeat(seat) {
  return seat === "speakerA" ? "speakerB" : "speakerA";
}

export function resolveTurn(turn, turnSeconds, nowMs = Date.now()) {
  if (!turn?.seat || !turn?.startedAt) {
    return null;
  }

  const startedAtMs = new Date(turn.startedAt).getTime();

  if (!Number.isFinite(startedAtMs)) {
    return null;
  }

  const turnMs = normaliseTurnSeconds(turnSeconds) * 1000;
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  const skipped = Math.floor(elapsedMs / turnMs);
  const seat = skipped % 2 === 0 ? turn.seat : otherSeat(turn.seat);
  const currentStartedAtMs = startedAtMs + skipped * turnMs;
  const endsAtMs = currentStartedAtMs + turnMs;

  return {
    seat,
    startedAtMs: currentStartedAtMs,
    endsAtMs,
    remainingSeconds: Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000)),
    skippedTurns: skipped,
  };
}
