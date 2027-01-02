import test from "node:test";
import assert from "node:assert/strict";

import {
  cleanMeasure,
  describeMeasureForJudge,
  MAX_MEASURE_LENGTH,
} from "../lib/debates/measure.js";
import { toPublicDebate } from "../lib/debates/social.js";

test("the measure is tidied and kept short", () => {
  assert.equal(cleanMeasure("  median \n wealth "), "median wealth");
  assert.equal(cleanMeasure(undefined), "");
  assert.equal(cleanMeasure("x".repeat(500)).length, MAX_MEASURE_LENGTH);
});

test("the judge gets the measure and the evidence rule, or nothing", () => {
  const info = describeMeasureForJudge({ measureOfSuccess: "happiness" });
  assert.equal(info.measureOfSuccess, "happiness");
  assert.match(info.measureRule, /reasonably links/);
  assert.equal(describeMeasureForJudge({ measureOfSuccess: null }), null);
  assert.equal(describeMeasureForJudge({}), null);
});

test("spectators see the measure", () => {
  assert.equal(toPublicDebate({ id: "d", measureOfSuccess: "happiness" }).measureOfSuccess, "happiness");
  assert.equal(toPublicDebate({ id: "d" }).measureOfSuccess, null);
});
