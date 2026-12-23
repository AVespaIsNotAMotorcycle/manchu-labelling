import { manchuToAbkai } from "@manchu-labelling/script";
import { Router } from "express";
import { Types } from "mongoose";

import { currentUser, requireLicense, requireUser } from "../auth.ts";
import { DisputeError, disputeCheck, disputeQuiz } from "../disputes.ts";
import { imageUrlFor, openHandle } from "../handles.ts";
import { parseAnswer } from "../label-input.ts";
import { WordImage } from "../models/crops.ts";
import { Dispute } from "../models/disputes.ts";
import { Annotation, KnownLabel } from "../models/labels.ts";
import { TrainingItem } from "../models/training.ts";
import { accuracyByClass, visibleCheckResults } from "../profile.ts";

export const profileRouter = Router();
profileRouter.use(requireUser, requireLicense);

const withAbkai = (manchu?: string | null) => (manchu ? { manchu, abkai: manchuToAbkai(manchu).text } : {});

/** The past checks a user may see, after the delay, and their accuracy on them. */
profileRouter.get("/", async (_request, response) => {
  const user = currentUser(response)._id;
  const imageUrl = (key: string) => imageUrlFor(user, key);
  const results = await visibleCheckResults(user);
  const shown = [...results].reverse().slice(0, 200);
  const imageIds = shown.map(({ wordImage }) => wordImage);
  const [images, labels, known, disputes] = await Promise.all([
    WordImage.find({ _id: { $in: imageIds } }, "imageKey").lean(),
    Annotation.find({ _id: { $in: shown.map(({ label }) => label) } }, "category transcription").lean(),
    KnownLabel.find({ wordImage: { $in: imageIds } }, "wordImage category manchu").lean(),
    Dispute.find({ user }).sort({ createdAt: -1 }).lean(),
  ]);
  const keyOf = new Map(images.map(({ _id, imageKey }) => [String(_id), imageKey]));
  const labelOf = new Map(labels.map((label) => [String(label._id), label]));
  const answerOf = new Map(known.map((answer) => [String(answer.wordImage), answer]));
  const latestDispute = new Map<string, (typeof disputes)[number]>();
  for (const dispute of disputes) {
    const target = String(dispute.wordImage ?? dispute.trainingItem);
    if (!latestDispute.has(target)) latestDispute.set(target, dispute);
  }
  const status = (target: string) => {
    const dispute = latestDispute.get(target);
    return dispute ? (dispute.resolution?.outcome ?? "open") : null;
  };

  const quizItems = await TrainingItem.find(
    { _id: { $in: disputes.flatMap(({ trainingItem }) => (trainingItem ? [trainingItem] : [])) } },
    "imageKey",
  ).lean();
  const quizKeyOf = new Map(quizItems.map(({ _id, imageKey }) => [String(_id), imageKey]));

  response.json({
    creditName: currentUser(response).creditName ?? null,
    accuracy: accuracyByClass(results),
    checks: shown.map(({ wordImage, scriptClass, passed, accuracy, label }) => {
      const given = labelOf.get(String(label));
      const answer = answerOf.get(String(wordImage));
      return {
        // The user's own label, since an image ID would be the same for everyone given this check.
        id: String(label),
        imageUrl: imageUrl(keyOf.get(String(wordImage)) ?? ""),
        scriptClass,
        passed,
        accuracy,
        label: { category: given?.category, ...withAbkai(given?.transcription?.manchu) },
        answer: { category: answer?.category, ...withAbkai(answer?.manchu) },
        dispute: status(String(wordImage)),
      };
    }),
    disputes: disputes.map((dispute) => ({
      id: String(dispute._id),
      kind: dispute.kind,
      imageUrl: imageUrl(
        dispute.kind === "check"
          ? (keyOf.get(String(dispute.wordImage)) ?? "")
          : (quizKeyOf.get(String(dispute.trainingItem)) ?? ""),
      ),
      createdAt: dispute.createdAt,
      answer: dispute.answer,
      proposed: dispute.proposed,
      note: dispute.note,
      outcome: dispute.resolution?.outcome ?? "open",
      reviewerNote: dispute.resolution?.note,
    })),
  });
});

/**
 * Disputes the answer to a past check, named by the user's own label on it, or to a quiz image they
 * answered, named by their handle for it.
 */
profileRouter.post("/disputes", async (request, response) => {
  const { kind, id, note } = request.body ?? {};
  const proposed = parseAnswer(request.body);
  if (
    (kind !== "check" && kind !== "quiz") ||
    typeof id !== "string" ||
    !proposed ||
    (note !== undefined && (typeof note !== "string" || note.length > 2000))
  ) {
    response.status(400).json({ error: "This dispute is not valid" });
    return;
  }
  const user = currentUser(response)._id;
  const target = kind === "check" ? id : openHandle(user, "quiz", id);
  if (!target || !Types.ObjectId.isValid(target)) {
    response.status(400).json({ error: "This dispute is not valid" });
    return;
  }
  const text = note?.trim() || undefined;
  try {
    if (kind === "check") await disputeCheck(user, new Types.ObjectId(target), proposed, text);
    else await disputeQuiz(user, new Types.ObjectId(target), proposed, text);
  } catch (error) {
    if (!(error instanceof DisputeError)) throw error;
    response.status(409).json({ error: error.message });
    return;
  }
  response.status(201).end();
});

/**
 * Sets or clears the name the user wants credited in releases. Names are listed separately from
 * annotator IDs. A name already published stays in that release.
 */
profileRouter.put("/credit", async (request, response) => {
  const { name } = request.body ?? {};
  const trimmed = typeof name === "string" ? name.trim() : null;
  if (
    (name !== null && typeof name !== "string") ||
    (trimmed && (trimmed.length > 100 || /[\p{Cc}<>]/u.test(trimmed)))
  ) {
    response.status(400).json({ error: "Please give a name of up to 100 characters" });
    return;
  }
  const user = currentUser(response);
  if (trimmed) user.creditName = trimmed;
  else user.set("creditName", undefined);
  await user.save();
  response.json({ creditName: user.creditName ?? null });
});
