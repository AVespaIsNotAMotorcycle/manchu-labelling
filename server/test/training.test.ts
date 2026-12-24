import assert from "node:assert/strict";
import { test } from "node:test";

import { datasetWordToAbkai } from "../src/scripts/import-training.ts";
import { STREAK, summarizeAnswers } from "../src/training.ts";

/** Answers of one kind, oldest first. */
const answers = (kind: string, count: number, correct = true) =>
  Array.from({ length: count }, () => ({ correct, kind }));
const ALL = new Set(["synthetic", "printed", "manuscript"]);
const passed = (summary: ReturnType<typeof summarizeAnswers>) => summary.phases.map((phase) => phase.passed);

test("each phase needs its images correct in a row, in order", () => {
  const before = summarizeAnswers(answers("synthetic", STREAK - 1), ALL);
  assert.deepEqual(passed(before), [false, false, false]);
  assert.equal(before.phases[0]?.needed, 1);

  const all = summarizeAnswers(
    [...answers("synthetic", STREAK), ...answers("printed", STREAK), ...answers("manuscript", STREAK)],
    ALL,
  );
  assert.deepEqual(passed(all), [true, true, true]);
  assert.equal(all.passes, true);
});

test("a wrong answer restarts only the current phase", () => {
  const summary = summarizeAnswers(
    [...answers("synthetic", STREAK), ...answers("printed", 5), ...answers("printed", 1, false), ...answers("printed", 2)],
    ALL,
  );
  assert.deepEqual(passed(summary), [true, false, false]);
  assert.equal(summary.phases[1]?.needed, STREAK - 2);
});

test("answers only count towards the phase the user was in", () => {
  // Printed answers before the synthetic phase, and old "real" answers, count for nothing.
  const summary = summarizeAnswers(
    [...answers("printed", STREAK), ...answers("real", STREAK), ...answers("synthetic", STREAK)],
    ALL,
  );
  assert.deepEqual(passed(summary), [true, false, false]);
  assert.deepEqual(summary.phases[1]?.recent, []);
});

test("practice after the synthetic phase changes nothing", () => {
  const summary = summarizeAnswers(
    [
      ...answers("synthetic", STREAK),
      ...answers("printed", 3),
      ...answers("synthetic", 2, false),
      ...answers("printed", STREAK - 3),
    ],
    ALL,
  );
  assert.deepEqual(passed(summary), [true, true, false]);
});

test("a phase without images is passed automatically", () => {
  const summary = summarizeAnswers(answers("printed", STREAK), new Set(["printed"]));
  assert.equal(summary.passes, true);
});

test("reports each answer in a phase, oldest first", () => {
  const summary = summarizeAnswers(
    [...answers("synthetic", 2), ...answers("synthetic", 1, false), ...answers("synthetic", 1)],
    ALL,
  );
  assert.deepEqual(summary.phases[0]?.recent, [true, true, false, true]);
});

test("converts the dataset's spelling to Abkai", () => {
  assert.equal(datasetWordToAbkai("cooha"), "qooha");
  assert.equal(datasetWordToAbkai("xun"), "xun");
  assert.equal(datasetWordToAbkai("dzengdzi"), "zengzi");
  assert.equal(datasetWordToAbkai("ts'ai"), "cai");
  assert.equal(datasetWordToAbkai("c'y"), "qy'");
  assert.equal(datasetWordToAbkai("sy"), "sy'");
  assert.equal(datasetWordToAbkai("syan"), "syan");
  assert.equal(datasetWordToAbkai("g'ao"), "g'ao");
  assert.equal(datasetWordToAbkai("jurgan"), "jurgan");
});

test("the delay before losing qualification is steady for one check and varies between them", async () => {
  const { lossDelay, LOSS_DELAY } = await import("../src/training.ts");
  const { Types } = await import("mongoose");
  const user = new Types.ObjectId();
  const images = Array.from({ length: 200 }, () => new Types.ObjectId());
  const delays = images.map((image) => lossDelay(user, image));
  assert.deepEqual(images.map((image) => lossDelay(user, image)), delays);
  assert.ok(Math.min(...delays) >= LOSS_DELAY.min && Math.max(...delays) <= LOSS_DELAY.max);
  assert.equal(new Set(delays).size, LOSS_DELAY.max - LOSS_DELAY.min + 1);
});

test("qualification follows passes, resets, and runs of failed checks", async () => {
  const { replayQualification } = await import("../src/training.ts");
  const at = (minute: number) => new Date(2026, 0, 1, 0, minute);
  const fails = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({ at: at(from + index), type: "check" as const, passed: false, delay: 5 }));
  const labels = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({ at: at(from + index), type: "label" as const }));

  assert.equal(replayQualification([]).qualified, false);
  assert.equal(replayQualification([{ at: at(0), type: "pass" }]).qualified, true);

  // The loss waits for the delay, which the failed check's own label does not count towards.
  const failing = [{ at: at(0), type: "pass" as const }, ...fails(1, 5), ...labels(1, 5)];
  assert.equal(replayQualification([...failing, ...labels(6, 4)]).qualified, true);
  const lost = replayQualification([...failing, ...labels(6, 5)]);
  assert.deepEqual(lost, { qualified: false, since: at(10), lostToChecks: true });

  // A check passed while waiting does not cancel the loss, but a reset replaces it.
  const passed = { at: at(6), type: "check" as const, passed: true, delay: 5 };
  assert.equal(replayQualification([...failing, passed, ...labels(6, 5)]).qualified, false);
  const resetFirst = replayQualification([...failing, { at: at(7), type: "reset" }, ...labels(6, 5)]);
  assert.equal(resetFirst.lostToChecks, false);

  // A pass in the middle breaks the run.
  const kept = replayQualification([
    { at: at(0), type: "pass" },
    ...fails(1, 4),
    { at: at(5), type: "check", passed: true, delay: 5 },
    ...fails(6, 4),
    ...labels(10, 30),
  ]);
  assert.equal(kept.qualified, true);

  // Checks before the first pass, or while unqualified, are ignored, and a new pass starts a new run.
  const regained = replayQualification([
    ...fails(0, 5),
    { at: at(10), type: "pass" },
    ...fails(11, 5),
    ...labels(16, 5),
    ...fails(21, 5),
    { at: at(30), type: "pass" },
    ...fails(31, 4),
    ...labels(35, 30),
  ]);
  assert.equal(regained.qualified, true);

  const reset = replayQualification([{ at: at(0), type: "pass" }, { at: at(1), type: "reset" }]);
  assert.deepEqual(reset, { qualified: false, since: at(1), lostToChecks: false });
});
