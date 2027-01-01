import { ROUND_SETTINGS as S, sideLabel } from "@/lib/debates/rounds";

const minutes = (seconds) =>
  seconds % 60 === 0
    ? `${seconds / 60} min`
    : `${seconds}s`;

/** How the structured format works, shown to both debaters before the start. */
export default function RoundsBrief({ mySide }) {
  return (
    <div className="surface-card rounded-2xl p-5 lg:p-6">
      {mySide ? (
        <h2 className="font-display text-2xl font-bold">
          You are arguing {sideLabel(mySide)} the motion
        </h2>
      ) : null}

      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm font-medium leading-6 text-muted-foreground">
        <li>Openers: {minutes(S.openerSeconds)} each to give your points. For goes first.</li>
        <li>
          Attack and defend: {minutes(S.attackSeconds)} to attack, {minutes(S.defendSeconds)} to
          answer, then swap.
        </li>
        <li>Free debate: up to {minutes(S.freeTurnSeconds)} at a time, back and forth.</li>
        <li>Closings: {minutes(S.closingSeconds)} each.</li>
      </ol>

      <p className="mt-3 text-sm font-medium leading-6 text-foreground">
        Only the speaker&apos;s microphone is on. When you stop talking, the turn
        passes by itself: after {S.silenceSecondsFree} seconds in free debate,{" "}
        {S.silenceSecondsFixed} in the other rounds.
      </p>
    </div>
  );
}
