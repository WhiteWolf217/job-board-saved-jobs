import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSavedStore } from "../lib/saved.js";

/** A store backed by a file in a fresh temporary folder, removed after the test. */
async function tempStore(t) {
  const dir = await mkdtemp(join(tmpdir(), "saved-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "nested", "saved.json");
  return { file, store: createSavedStore(file) };
}

test("starts empty when the file does not exist yet", async (t) => {
  const { store } = await tempStore(t);
  assert.deepEqual(await store.list(), []);
});

test("adds ids in order and keeps one copy of each", async (t) => {
  const { store } = await tempStore(t);
  assert.equal(await store.add("j2"), true);
  assert.equal(await store.add("j5"), true);
  assert.equal(await store.add("j2"), false);
  assert.deepEqual(await store.list(), ["j2", "j5"]);
});

test("removes an id, and reports when it was not saved", async (t) => {
  const { store } = await tempStore(t);
  await store.add("j1");
  assert.equal(await store.remove("j1"), true);
  assert.equal(await store.remove("j1"), false);
  assert.deepEqual(await store.list(), []);
});

test("keeps saved ids in the file, so a new store sees them", async (t) => {
  const { file, store } = await tempStore(t);
  await store.add("j3");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), ["j3"]);
  assert.deepEqual(await createSavedStore(file).list(), ["j3"]);
});

test("saves made at the same time are all kept", async (t) => {
  const { store } = await tempStore(t);
  const ids = ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8"];
  await Promise.all([...ids, ...ids].map((id) => store.add(id)));
  assert.deepEqual((await store.list()).sort(), ids);
});

test("a broken file is reported, not silently emptied", async (t) => {
  const { file, store } = await tempStore(t);
  await store.add("j1"); // creates the folder
  await writeFile(file, "not json");
  await assert.rejects(store.list(), SyntaxError);
});
