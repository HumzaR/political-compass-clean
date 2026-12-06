// lib/debates/compass.js
// Pure helpers that turn quiz answers into a 2D compass position and rank
// debate opponents by how far apart they sit. No Firebase imports here so the
// logic can be unit tested with node --test.
//
// Axes follow data/questions.js:
//   economic: -5 = left,        +5 = right
//   social:   -5 = libertarian, +5 = authoritarian

export const COMPASS_SCALE = 5;
export const MAX_COMPASS_DISTANCE = Math.hypot(2 * COMPASS_SCALE, 2 * COMPASS_SCALE);
const CENTRIST_RADIUS = 1;
const AXES = ["economic", "social"];

function clamp(value) {
  return Math.max(-COMPASS_SCALE, Math.min(COMPASS_SCALE, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * Same normalisation as lib/scoring.js aggregateAxes, limited to the two
 * compass axes. Hot-topic deltas (raw contribution units stored on the
 * profile) are treated as extra contributions on their axis.
 *
 * Returns null when the user has not answered any economic or social question.
 */
export function compassFromAnswers(answersById, questions, hotDeltas = {}) {
  const sums = { economic: 0, social: 0 };
  const totals = { economic: 0, social: 0 };
  const answered = { economic: 0, social: 0 };

  for (const q of questions || []) {
    if (!AXES.includes(q.axis)) continue;
    const weight = Number(q.weight ?? 1);
    const direction = Number(q.direction ?? 1);
    totals[q.axis] += Math.abs(weight);

    const value = Number(answersById?.[q.id]);
    if (!Number.isFinite(value)) continue;
    sums[q.axis] += (value - 3) * weight * direction;
    answered[q.axis] += 1;
  }

  if (answered.economic + answered.social === 0) return null;

  sums.economic += Number(hotDeltas?.economic) || 0;
  sums.social += Number(hotDeltas?.social) || 0;

  const position = {};
  for (const axis of AXES) {
    const denom = Math.max(1, totals[axis]);
    position[axis] = round1(clamp((sums[axis] / denom) * COMPASS_SCALE));
  }

  return {
    ...position,
    quadrant: quadrantLabel(position),
    answeredCount: answered.economic + answered.social,
  };
}

export function isValidCompass(compass) {
  return (
    !!compass &&
    Number.isFinite(Number(compass.economic)) &&
    Number.isFinite(Number(compass.social))
  );
}

export function quadrantLabel(compass) {
  if (!isValidCompass(compass)) return null;
  const economic = Number(compass.economic);
  const social = Number(compass.social);

  if (Math.hypot(economic, social) < CENTRIST_RADIUS) return "Centrist";

  const vertical = social > 0 ? "Authoritarian" : "Libertarian";
  const horizontal = economic < 0 ? "Left" : "Right";
  return `${vertical} ${horizontal}`;
}

export function compassDistance(a, b) {
  if (!isValidCompass(a) || !isValidCompass(b)) return null;
  return round1(
    Math.hypot(
      Number(a.economic) - Number(b.economic),
      Number(a.social) - Number(b.social)
    )
  );
}

/** Short human label for how opposed two debaters are. */
export function matchLabel(a, b) {
  const distance = compassDistance(a, b);
  if (distance === null) return "Compass unknown";

  const qa = quadrantLabel(a);
  const qb = quadrantLabel(b);
  const opposite =
    qa !== "Centrist" &&
    qb !== "Centrist" &&
    Math.sign(Number(a.economic)) !== Math.sign(Number(b.economic)) &&
    Math.sign(Number(a.social)) !== Math.sign(Number(b.social));

  if (opposite) return "Opposite quadrant";
  if (distance >= 6) return "Strongly opposed";
  if (distance >= 3) return "Different views";
  return "Close to you";
}

/**
 * Rank candidate debates so the host who disagrees with `myCompass` the most
 * comes first. Candidates whose host (or the viewer) has no compass go last,
 * newest first among themselves.
 *
 * candidates: [{ debate, host: { compass } }]
 */
export function rankOpponents(myCompass, candidates) {
  return (candidates || [])
    .map((candidate) => {
      const distance = compassDistance(myCompass, candidate?.host?.compass);
      return {
        ...candidate,
        distance,
        matchLabel: matchLabel(myCompass, candidate?.host?.compass),
      };
    })
    .sort((a, b) => {
      if (a.distance === null && b.distance === null) {
        return String(b.debate?.createdAt || "").localeCompare(
          String(a.debate?.createdAt || "")
        );
      }
      if (a.distance === null) return 1;
      if (b.distance === null) return -1;
      return b.distance - a.distance;
    });
}

/**
 * Which recent debates are open for a new opponent: scheduled, politics, only
 * one seat filled, and not one the viewer is already in.
 */
export function isOpenForOpponent(debate, participants, viewerUid) {
  if (!debate || debate.status !== "scheduled") return false;
  if ((debate.domain || "politics") !== "politics") return false;
  if (debate.createdByUid === viewerUid) return false;
  const list = participants || [];
  if (list.some((p) => p.userUid === viewerUid)) return false;
  return list.length === 1;
}
