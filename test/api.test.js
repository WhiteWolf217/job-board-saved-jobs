import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";
import { createSavedStore } from "../lib/saved.js";

/**
 * Starts the app on a free port with saved jobs in a temporary file.
 * Returns a helper that calls the API and gives back { status, body }.
 */
async function startApp(t, file) {
  if (!file) {
    const dir = await mkdtemp(join(tmpdir(), "api-test-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    file = join(dir, "saved.json");
  }
  const server = createApp({ savedStore: createSavedStore(file) });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://localhost:${server.address().port}`;

  const call = async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { call, file };
}

test("GET /api/saved is empty at first", async (t) => {
  const { call } = await startApp(t);
  assert.deepEqual(await call("GET", "/api/saved"), { status: 200, body: [] });
});

test("POST saves a job and GET lists it as a full job", async (t) => {
  const { call } = await startApp(t);
  const saved = await call("POST", "/api/saved", { jobId: "j2" });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.company, "Kite Learning");

  const list = await call("GET", "/api/saved");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.map((j) => j.id), ["j2"]);
  assert.equal(list.body[0].title, "Frontend Developer Intern");
});

test("saving the same job twice keeps one copy", async (t) => {
  const { call } = await startApp(t);
  assert.equal((await call("POST", "/api/saved", { jobId: "j4" })).status, 201);
  assert.equal((await call("POST", "/api/saved", { jobId: "j4" })).status, 200);
  assert.deepEqual((await call("GET", "/api/saved")).body.map((j) => j.id), ["j4"]);
});

test("an unknown job id gets a 404 with a clear error", async (t) => {
  const { call } = await startApp(t);
  const res = await call("POST", "/api/saved", { jobId: "nope" });
  assert.equal(res.status, 404);
  assert.match(res.body.error, /No job with id "nope"/);
  assert.deepEqual((await call("GET", "/api/saved")).body, []);
});

test("a bad request body gets a 400, not a crash", async (t) => {
  const { call } = await startApp(t);
  for (const body of ["not json", {}, { jobId: 7 }, { jobId: "  " }, "null"]) {
    const res = await call("POST", "/api/saved", body);
    assert.equal(res.status, 400, `body ${JSON.stringify(body)}`);
    assert.equal(typeof res.body.error, "string");
  }
  // The server still works afterwards.
  assert.equal((await call("GET", "/api/saved")).status, 200);
});

test("DELETE removes a saved job", async (t) => {
  const { call } = await startApp(t);
  await call("POST", "/api/saved", { jobId: "j1" });
  await call("POST", "/api/saved", { jobId: "j6" });
  assert.deepEqual(await call("DELETE", "/api/saved/j1"), { status: 204, body: null });
  assert.deepEqual((await call("GET", "/api/saved")).body.map((j) => j.id), ["j6"]);
});

test("DELETE of a job that is not saved gets a 404", async (t) => {
  const { call } = await startApp(t);
  const res = await call("DELETE", "/api/saved/j3");
  assert.equal(res.status, 404);
  assert.match(res.body.error, /not in the saved list/);
  assert.equal((await call("DELETE", "/api/saved/%E0")).status, 400);
});

test("saved jobs survive a server restart", async (t) => {
  const first = await startApp(t);
  await first.call("POST", "/api/saved", { jobId: "j5" });
  const second = await startApp(t, first.file);
  assert.deepEqual((await second.call("GET", "/api/saved")).body.map((j) => j.id), ["j5"]);
});

test("the existing jobs API still works", async (t) => {
  const { call } = await startApp(t);
  const res = await call("GET", "/api/jobs?q=kosha");
  assert.deepEqual(res.body.map((j) => j.id), ["j4"]);
});
