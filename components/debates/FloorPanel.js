import { PHASES, ROUND_SETTINGS, sideLabel } from "@/lib/debates/rounds";

function clock(totalSeconds) {
  const safe = Math.max(0, totalSeconds || 0);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

function RoundsStrip({ floor }) {
  const activeIndex =
    floor?.status === "over"
      ? PHASES.length
      : PHASES.findIndex((phase) => phase.id === floor?.phase);

  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {PHASES.map((phase, index) => (
        <li
          key={phase.id}
          aria-current={index === activeIndex ? "step" : undefined}
          className={`rounded-lg px-3 py-2 text-xs font-semibold ${
            index === activeIndex
              ? "bg-white text-neutral-950"
              : index < activeIndex
                ? "bg-white/20 text-white/80"
                : "bg-white/5 text-white/60"
          }`}
        >
          {index + 1}. {phase.label}
        </li>
      ))}
    </ol>
  );
}

/** Rounds strip plus who has the floor, for structured-rounds voice debates. */
export default function FloorPanel({
  floor,
  sides,
  mySeat,
  names,
  bothPresent,
  passing,
  onPass,
}) {
  const mine = !!mySeat && floor?.seat === mySeat;
  const speaking = floor?.status === "speaking";
  const who = floor?.seat
    ? `${names[floor.seat]} (${sideLabel(sides?.[floor.seat])})`
    : "";

  let title;
  let detail;

  if (!floor) {
    title = bothPresent ? "Getting ready..." : "Waiting for both debaters to join the call";
    detail = "Your microphone is on, so you can check your sound. The clock has not started.";
  } else if (floor.status === "starting") {
    title = `Starting in ${floor.startsInSeconds}`;
    detail = mine ? "You open. Get your strongest points ready." : `${who} opens.`;
  } else if (floor.status === "over") {
    title = "That's time";
    detail = "Saving the last words, then the AI judge takes over.";
  } else {
    title = mine ? `Your turn: ${floor.label.toLowerCase()}` : `${who}: ${floor.label.toLowerCase()}`;
    detail = mine
      ? passing
        ? "Handing over. Keep talking to hold your turn."
        : floor.hint
      : "Your microphone is off until it's your turn.";
  }

  const low = speaking && floor.remainingSeconds <= 10;

  return (
    <div className="space-y-4 border-b border-white/10 bg-neutral-900 p-4">
      <RoundsStrip floor={floor} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0" aria-live="polite">
          <div className="text-xl font-bold">{title}</div>
          <p className={`mt-1 text-sm ${mine && passing ? "text-amber-300" : "text-white/70"}`}>
            {detail}
          </p>
        </div>

        {speaking ? (
          <div className="flex items-center gap-3">
            {mine ? (
              <button
                type="button"
                onClick={onPass}
                title={`Pausing for ${
                  floor.phase === "free"
                    ? ROUND_SETTINGS.silenceSecondsFree
                    : ROUND_SETTINGS.silenceSecondsFixed
                } seconds does this for you`}
                className="rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                I&apos;m finished
              </button>
            ) : null}

            <div
              className={`font-mono text-3xl font-bold tabular-nums ${
                low ? "text-red-400" : "text-white"
              }`}
            >
              {clock(floor.remainingSeconds)}
            </div>
          </div>
        ) : null}
      </div>

      {speaking ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${
              low ? "bg-red-400" : "bg-white"
            }`}
            style={{
              width: `${Math.min(100, (floor.remainingSeconds / Math.max(1, floor.turnSeconds)) * 100)}%`,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
