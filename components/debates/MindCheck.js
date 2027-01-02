import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Lightbulb, Lock, Trophy } from "lucide-react";

import { MIND_CHECK_SECONDS } from "@/lib/debates/mindCheck";

// The prompt appears by itself, maybe mid-click: ignore taps for a moment.
const ARM_DELAY_MS = 900;

function Bulb({ className = "" }) {
  const still = useReducedMotion();

  return (
    <div className={`relative grid place-items-center ${className}`}>
      {still
        ? null
        : [0, 1].map((ring) => (
            <motion.span
              key={ring}
              className="absolute h-20 w-20 rounded-full bg-primary/25"
              animate={{ scale: [1, 1.9], opacity: [0.7, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, delay: ring * 1.1, ease: "easeOut" }}
            />
          ))}
      <motion.span
        className="relative grid h-20 w-20 place-items-center rounded-full bg-primary text-primary-foreground"
        initial={still ? false : { scale: 0, rotate: -40 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 13, delay: 0.1 }}
      >
        <Lightbulb className="h-9 w-9" />
      </motion.span>
    </div>
  );
}

/**
 * "Did they change your mind?", shown to each debater when the debate ends.
 * check: resolveMindCheck(debate). Never shows what the other one answered.
 */
export function MindCheckPrompt({ check, mySeat, opponentName, onAnswer }) {
  const still = useReducedMotion();
  const open = !!check?.open && !!mySeat;
  const answered = open && check.answered[mySeat];
  const [armed, setArmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const titleRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    titleRef.current?.focus();
    const id = setTimeout(() => setArmed(true), ARM_DELAY_MS);
    return () => {
      clearTimeout(id);
      setArmed(false);
    };
  }, [open]);

  async function answer(changed) {
    setSending(true);
    setError("");
    try {
      await onAnswer(changed);
    } catch (e) {
      setError(e?.message || "Could not save your answer. Try again.");
    } finally {
      setSending(false);
    }
  }

  const disabled = !armed || sending;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="mind-check"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mind-check-title"
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="surface-card w-full max-w-lg overflow-hidden rounded-2xl text-center"
            initial={still ? false : { y: 60, scale: 0.9 }}
            animate={{ y: 0, scale: 1 }}
            exit={still ? undefined : { y: -40, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 240, damping: 20 }}
          >
            <div className="p-6 sm:p-8">
              <Bulb className="my-4" />

              <h2
                id="mind-check-title"
                ref={titleRef}
                tabIndex={-1}
                className="mt-8 font-display text-3xl font-bold leading-tight outline-none sm:text-4xl"
              >
                {answered
                  ? "Your answer is locked in"
                  : `Did ${opponentName} change your mind?`}
              </h2>

              {answered ? (
                <p className="mt-3 text-sm font-medium text-muted-foreground">
                  Waiting for {opponentName} to answer.
                </p>
              ) : (
                <>
                  <p className="mx-auto mt-3 max-w-sm text-sm font-medium leading-6 text-muted-foreground">
                    Say yes and {opponentName} wins, unless they say yes too. Say
                    no and it goes to the judge.
                  </p>

                  <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => answer(true)}
                      className="focus-ring rounded-xl bg-primary px-5 py-4 text-base font-semibold text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-60"
                    >
                      Yes, they did
                    </button>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => answer(false)}
                      className="focus-ring rounded-xl bg-slate-950 px-5 py-4 text-base font-semibold text-white transition hover:-translate-y-0.5 disabled:opacity-60"
                    >
                      No, same view
                    </button>
                  </div>
                </>
              )}

              {error ? (
                <p role="alert" className="mt-4 text-sm font-semibold text-red-700">
                  {error}
                </p>
              ) : null}

              <p className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Lock className="h-3.5 w-3.5" />
                Answers stay hidden until you've both replied
              </p>
            </div>

            <div className="flex items-center gap-3 border-t border-hairline px-6 py-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
                  style={{
                    width: `${Math.min(100, (check.remainingSeconds / MIND_CHECK_SECONDS) * 100)}%`,
                  }}
                />
              </div>
              <span className="font-mono text-sm font-semibold">
                {check.remainingSeconds}s
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * 2 * Math.PI;
  const distance = i % 2 ? 130 : 95;
  return { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
});

/** Replaces the judge's scores when a changed mind decided the debate. */
export function MindChangedResult({ finalScore, winnerName }) {
  const still = useReducedMotion();

  return (
    <div className="surface-card relative overflow-hidden rounded-2xl px-6 py-12 text-center">
      <div className="relative mx-auto grid h-24 w-24 place-items-center">
        {still
          ? null
          : SPARKS.map((spark, i) => (
              <motion.span
                key={i}
                className={`absolute h-2.5 w-2.5 rounded-full ${i % 2 ? "bg-primary" : "bg-lime-300"}`}
                initial={{ x: 0, y: 0, opacity: 0 }}
                animate={{ x: spark.x, y: spark.y, opacity: [0, 1, 0] }}
                transition={{ duration: 1.1, delay: 0.25, ease: "easeOut" }}
              />
            ))}
        <motion.span
          className="relative grid h-24 w-24 place-items-center rounded-full bg-primary text-primary-foreground"
          initial={still ? false : { scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 200, damping: 11 }}
        >
          <Trophy className="h-11 w-11" />
        </motion.span>
      </div>

      <motion.div
        initial={still ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
      >
        <h3 className="mt-6 font-display text-4xl font-bold leading-tight tracking-tight lg:text-5xl">
          {winnerName} wins
        </h3>
        <p className="mx-auto mt-3 max-w-md text-base font-medium leading-7 text-muted-foreground">
          {finalScore.explanation?.winnerReason}
        </p>
      </motion.div>
    </div>
  );
}
