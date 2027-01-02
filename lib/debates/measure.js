// The "measure of success": what the debaters are arguing about, in the
// creator's own words, such as "median wealth". It can be as loose as
// "happiness", or left out when the motion already says it.

export const MAX_MEASURE_LENGTH = 120;

export function cleanMeasure(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_MEASURE_LENGTH)
    .trim();
}

// What the AI judge is told about it. Null when the debate has none.
export function describeMeasureForJudge(debate) {
  const measure = cleanMeasure(debate?.measureOfSuccess);
  if (!measure) return null;

  return {
    measureOfSuccess: measure,
    measureRule:
      "Both debaters agreed to argue the motion by this measure. Accept evidence and reasoning that reasonably links to it, even if it is indirect or a different way of measuring the same thing. Give little weight to points with no reasonable link to it. Never mark anyone down because the measure is broad or hard to measure; judge how well each debater supports their points about it.",
  };
}
