// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import { createSavedStore } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 10_000;

/** An error that becomes a JSON response with this status and message. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "Request body is too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body must be JSON, like {\"jobId\": \"j1\"}");
  }
}

function decodePathPart(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    throw new HttpError(400, "The job id in the URL is not valid");
  }
}

/** The saved jobs as full job objects, in the order they were saved. */
async function listSavedJobs(store) {
  const [jobs, ids] = await Promise.all([loadJobs(), store.list()]);
  // A job that has since left jobs.json is skipped rather than shown half-empty.
  return ids.map((id) => findJob(jobs, id)).filter(Boolean);
}

async function saveJob(req, res, store) {
  const body = await readJsonBody(req);
  const jobId = body?.jobId;
  if (typeof jobId !== "string" || jobId.trim() === "") {
    throw new HttpError(400, "jobId is required and must be a string");
  }
  const job = findJob(await loadJobs(), jobId);
  if (!job) throw new HttpError(404, `No job with id "${jobId}"`);
  const added = await store.add(jobId);
  // 201 when newly saved, 200 when it was already saved: either way one copy.
  sendJson(res, added ? 201 : 200, job);
}

async function unsaveJob(res, store, jobId) {
  const removed = await store.remove(jobId);
  if (!removed) throw new HttpError(404, `Job "${jobId}" is not in the saved list`);
  res.writeHead(204);
  res.end();
}

/**
 * @param {object} [options]
 * @param {ReturnType<typeof createSavedStore>} [options.savedStore] where saved jobs are kept;
 *   tests pass one backed by a temporary file.
 */
export function createApp({ savedStore = createSavedStore(process.env.SAVED_FILE) } = {}) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }
      if (url.pathname === "/api/saved") {
        if (req.method === "GET") return sendJson(res, 200, await listSavedJobs(savedStore));
        if (req.method === "POST") return await saveJob(req, res, savedStore);
      }
      const savedMatch = url.pathname.match(/^\/api\/saved\/([^/]+)$/);
      if (req.method === "DELETE" && savedMatch) {
        return await unsaveJob(res, savedStore, decodePathPart(savedMatch[1]));
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
