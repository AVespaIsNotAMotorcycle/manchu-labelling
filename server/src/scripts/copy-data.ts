/**
 * Copies the prepared data from one database to another, without accounts or anything users did.
 *
 * Usage:
 *   npm run copy-data -w server -- export <new folder>   # only reads the database
 *   npm run copy-data -w server -- import <folder>       # only into a database with none of this data
 *
 * It copies volumes, pages, crops, known labels, and quiz images, and the image files they use. IDs, image
 * names, held-back choices, and checks moved to the quiz stay the same. Everything else is left behind.
 * Answers confirmed from held-back words are left behind too, since they rest on labels that are not
 * copied. Those words stay held back, to be labelled again.
 *
 * The folder holds the answers to hidden checks, so keep it private and delete it after importing.
 */

import { constants } from "node:fs";
import { access, chmod, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import mongoose from "mongoose";

import { DEFAULT_URI } from "../db.ts";
import { CropReview, SegmentationRun, WordImage, WordInstance } from "../models/crops.ts";
import { Annotation, KnownLabel } from "../models/labels.ts";
import { Release } from "../models/releases.ts";
import { Page, Volume } from "../models/sources.ts";
import { TrainingItem } from "../models/training.ts";
import { User } from "../models/users.ts";

const { MongoClient, BSON } = mongoose.mongo;
type Db = mongoose.mongo.Db;
type Document = mongoose.mongo.BSON.Document;

const ROOT = resolve(import.meta.dirname, "../../..");

/** Named one by one, so that a collection added later is never copied by accident. */
const COPIED = [Volume, Page, SegmentationRun, WordInstance, WordImage, CropReview, KnownLabel, TrainingItem].map(
  (model) => model.collection.name,
);

/** Answers from held-back words. One in the quiz is still copied, so that its word stays out of releases. */
const FROM_LABELERS = { origin: /^Held-back word:/, state: { $ne: "quiz" } };

const BATCH = 1000;

interface Options {
  folder: string;
  storageDirectory: string;
}

/** Image names come from a file on import, so they must not be able to point outside a folder. */
function imageKeysOf(documents: readonly Document[]): string[] {
  const keys = documents.flatMap(({ imageKey }) => (imageKey === undefined ? [] : [imageKey]));
  for (const key of keys) {
    if (typeof key !== "string" || basename(key) !== key || key.startsWith(".")) {
      throw new Error(`Not an image name: ${key}`);
    }
  }
  return keys;
}

async function requireImages(directory: string, keys: readonly string[]): Promise<void> {
  const missing: string[] = [];
  for (const key of keys) await access(join(directory, key), constants.R_OK).catch(() => missing.push(key));
  if (missing.length > 0) {
    throw new Error(`${missing.length} images are missing from ${directory}, such as ${missing[0]}`);
  }
}

async function copyImages(from: string, to: string, keys: readonly string[]): Promise<void> {
  for (const key of keys) {
    await copyFile(join(from, key), join(to, key));
    // On the server, root copies these and the API reads them as another user.
    await chmod(join(to, key), 0o644);
  }
}

export async function exportData(db: Db, { folder, storageDirectory }: Options) {
  const data = new Map<string, Document[]>();
  for (const name of COPIED) {
    const filter = name === KnownLabel.collection.name ? { $nor: [FROM_LABELERS] } : {};
    data.set(name, await db.collection(name).find(filter).sort({ _id: 1 }).toArray());
  }
  if (data.get(Volume.collection.name)?.length === 0) throw new Error("This database has no volumes to copy");
  const keys = imageKeysOf([...data.values()].flat());
  await requireImages(storageDirectory, keys);

  // Fails if the folder exists, so that two exports are never mixed.
  await mkdir(folder, { mode: 0o700 });
  await mkdir(join(folder, "images"));
  for (const [name, documents] of data) {
    const lines = documents.map((document) => `${BSON.EJSON.stringify(document, { relaxed: false })}\n`);
    await writeFile(join(folder, `${name}.jsonl`), lines.join(""));
  }
  await copyImages(storageDirectory, join(folder, "images"), keys);

  const count = (name: string, filter = {}) => db.collection(name).countDocuments(filter);
  return {
    copied: Object.fromEntries([...data].map(([name, documents]) => [name, documents.length])),
    images: keys.length,
    leftBehind: {
      users: await count(User.collection.name),
      labels: await count(Annotation.collection.name),
      releases: await count(Release.collection.name),
      answersFromHeldBackWords: await count(KnownLabel.collection.name, FROM_LABELERS),
    },
    wordsWithoutHeldBackChoice: await count(WordInstance.collection.name, { heldBack: { $exists: false } }),
  };
}

export async function importData(db: Db, { folder, storageDirectory }: Options) {
  const data = new Map<string, Document[]>();
  for (const name of COPIED) {
    if (await db.collection(name).findOne({})) {
      throw new Error(`This database already has ${name}. Nothing was imported.`);
    }
    const text = await readFile(join(folder, `${name}.jsonl`), "utf8");
    data.set(
      name,
      text.split("\n").filter(Boolean).map((line) => BSON.EJSON.parse(line, { relaxed: false })),
    );
  }
  const keys = imageKeysOf([...data.values()].flat());
  await requireImages(join(folder, "images"), keys);
  await mkdir(storageDirectory, { recursive: true });
  await copyImages(join(folder, "images"), storageDirectory, keys);

  const started: string[] = [];
  try {
    for (const [name, documents] of data) {
      started.push(name);
      for (let start = 0; start < documents.length; start += BATCH) {
        await db.collection(name).insertMany(documents.slice(start, start + BATCH));
      }
    }
  } catch (error) {
    // Take back only what this import added, so that it can be run again.
    for (const name of started) {
      const ids = (data.get(name) ?? []).map(({ _id }) => _id);
      for (let start = 0; start < ids.length; start += BATCH) {
        await db.collection(name).deleteMany({ _id: { $in: ids.slice(start, start + BATCH) } });
      }
    }
    throw error;
  }
  return {
    copied: Object.fromEntries([...data].map(([name, documents]) => [name, documents.length])),
    images: keys.length,
  };
}

async function main(): Promise<void> {
  const { positionals } = parseArgs({ allowPositionals: true });
  const [action, path] = positionals;
  if ((action !== "export" && action !== "import") || !path || positionals.length > 2) {
    throw new Error("Usage: copy-data export|import <folder>");
  }
  const options = {
    // npm runs this from server/, so take paths from where the command was typed.
    folder: resolve(process.env.INIT_CWD ?? process.cwd(), path),
    storageDirectory: process.env.STORAGE_DIRECTORY ?? resolve(ROOT, "data/storage"),
  };
  // Not connectDatabase: connecting the models creates indexes, and an export must not write anything.
  const client = await MongoClient.connect(process.env.MONGODB_URI ?? DEFAULT_URI);
  try {
    if (action === "import") {
      console.log("Imported:", await importData(client.db(), options));
      return;
    }
    const summary = await exportData(client.db(), options);
    console.log(`Exported to ${options.folder}:`, summary);
    if (summary.wordsWithoutHeldBackChoice > 0) {
      console.warn("Some words have no held-back choice. Run hold-back, then export to a new folder.");
    }
    console.log("The folder holds the answers to hidden checks. Delete it once it is imported.");
  } finally {
    await client.close();
  }
}

if (process.argv[1] === import.meta.filename) await main();
