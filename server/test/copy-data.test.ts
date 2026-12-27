import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, test } from "node:test";

import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

import { exportData, importData } from "../src/scripts/copy-data.ts";

const { MongoClient, ObjectId } = mongoose.mongo;
type Db = mongoose.mongo.Db;

let server: MongoMemoryServer;
let client: mongoose.mongo.MongoClient;
let source: Db;
let target: Db;
let work: string;
let storage: string;
let images: string;
let round = 0;

const id = () => new ObjectId();

before(async () => {
  server = await MongoMemoryServer.create();
  client = await MongoClient.connect(server.getUri());
});

after(async () => {
  await client.close();
  await server.stop();
});

afterEach(() => rm(work, { recursive: true, force: true }));

beforeEach(async () => {
  round += 1;
  source = client.db(`source${round}`);
  target = client.db(`target${round}`);
  work = await mkdtemp(join(tmpdir(), "copy-data-"));
  storage = join(work, "storage");
  images = join(work, "server-storage");
  await mkdir(storage);
  for (const name of ["page", "a", "b", "c", "quiz", "unused"]) await writeFile(join(storage, `${name}.jpg`), name);

  const [volume, page, run, user] = [id(), id(), id(), id()];
  const crops = ["a", "b", "c"].map((key) => ({ _id: id(), instance: id(), run, page, imageKey: `${key}.jpg` }));
  const [a, b, c] = crops as [(typeof crops)[0], (typeof crops)[0], (typeof crops)[0]];
  const quizItem = id();
  await source.collection("volumes").insertOne({ _id: volume, title: "V", createdAt: new Date(0) });
  await source.collection("pages").insertOne({ _id: page, volume, imageKey: "page.jpg" });
  await source.collection("segmentationruns").insertOne({ _id: run, volume, pipelineCommit: "abc" });
  await source.collection("wordimages").insertMany(crops);
  await source.collection("wordinstances").insertMany(
    crops.map((crop, index) => ({ _id: crop.instance, page, canonicalCrop: crop._id, heldBack: index > 0 })),
  );
  await source.collection("trainingitems").insertOne({ _id: quizItem, kind: "manuscript", imageKey: "quiz.jpg" });
  const fromLabelers = `Held-back word: 3 labelers agreed (${id()}), confirmed by reviewer ${user}`;
  await source.collection("knownlabels").insertMany([
    { wordImage: a._id, origin: "An expert", state: "active", activatedAt: new Date(5) },
    { wordImage: b._id, origin: fromLabelers, state: "active" },
    { wordImage: c._id, origin: fromLabelers, state: "quiz", quizItem },
  ]);
  await source.collection("users").insertOne({ _id: user, email: "private@example.com" });
  await source.collection("annotations").insertOne({ user, wordImage: a._id });
});

test("copies prepared data and its images, and leaves accounts and labels behind", async () => {
  const folder = join(work, "export");
  const summary = await exportData(source, { folder, storageDirectory: storage });
  assert.equal(summary.images, 5);
  assert.deepEqual(summary.leftBehind, { users: 1, labels: 1, releases: 0, answersFromHeldBackWords: 1 });

  await importData(target, { folder, storageDirectory: images });
  for (const name of ["volumes", "pages", "segmentationruns", "wordimages", "wordinstances", "trainingitems"]) {
    const read = (db: Db) => db.collection(name).find().sort({ _id: 1 }).toArray();
    assert.deepEqual(await read(target), await read(source), name);
  }
  const known = await target.collection("knownlabels").find().toArray();
  assert.deepEqual(known.map(({ state }) => state).sort(), ["active", "quiz"]);
  assert.equal(known.find(({ state }) => state === "active")?.origin, "An expert");

  const names = (await target.listCollections().toArray()).map(({ name }) => name);
  assert.ok(!names.includes("users") && !names.includes("annotations"));
  assert.deepEqual((await readdir(images)).sort(), ["a.jpg", "b.jpg", "c.jpg", "page.jpg", "quiz.jpg"]);
  for (const file of await readdir(folder)) {
    if (file.endsWith(".jsonl")) assert.doesNotMatch(await readFile(join(folder, file), "utf8"), /private@/);
  }
});

test("refuses a database that already has some of the data, or an export with missing images", async () => {
  const folder = join(work, "export");
  await exportData(source, { folder, storageDirectory: storage });
  await target.collection("knownlabels").insertOne({ origin: "Already here" });
  await assert.rejects(importData(target, { folder, storageDirectory: images }), /already has knownlabels/);
  assert.equal(await target.collection("volumes").countDocuments(), 0);

  await rm(join(storage, "b.jpg"));
  await assert.rejects(exportData(source, { folder: `${folder}2`, storageDirectory: storage }), /b\.jpg/);
});

test("an import that fails partway leaves nothing behind, and can be run again", async () => {
  const folder = join(work, "export");
  await exportData(source, { folder, storageDirectory: storage });
  const file = join(folder, "trainingitems.jsonl");
  const good = await readFile(file, "utf8");
  await writeFile(file, good + good); // A duplicate ID, which the database refuses.
  await assert.rejects(importData(target, { folder, storageDirectory: images }), /duplicate key/);
  for (const name of ["volumes", "wordimages", "trainingitems"]) {
    assert.equal(await target.collection(name).countDocuments(), 0, name);
  }
  await writeFile(file, good);
  await importData(target, { folder, storageDirectory: images });
  assert.equal(await target.collection("trainingitems").countDocuments(), 1);
});

test("image names cannot point outside the image folder", async () => {
  await source.collection("pages").insertOne({ imageKey: "../secret.jpg" });
  await assert.rejects(exportData(source, { folder: join(work, "x"), storageDirectory: storage }), /Not an image name/);
});
