const list = document.getElementById("jobs");
const search = document.getElementById("search");
const savedList = document.getElementById("saved");
const savedEmpty = document.getElementById("saved-empty");
const message = document.getElementById("message");

/** Ids of the saved jobs, so each Save button knows whether its job is saved. */
let savedIds = new Set();

function describe(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function showError(text) {
  message.textContent = text;
  message.hidden = !text;
}

/** Calls the API and returns its JSON, or throws with the server's error message. */
async function api(path, options) {
  const res = await fetch(path, options);
  if (res.status === 204) return null;
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

function button(label, onClick, disabled = false) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.disabled = disabled;
  b.addEventListener("click", async () => {
    b.disabled = true; // stop a second click while the request runs
    try {
      await onClick();
    } finally {
      b.disabled = false;
    }
  });
  return b;
}

async function run(action) {
  showError("");
  try {
    await action();
  } catch (err) {
    showError(err.message);
  }
}

async function showJobs() {
  const jobs = await api(`/api/jobs?q=${encodeURIComponent(search.value)}`);
  list.innerHTML = "";
  for (const job of jobs) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = describe(job);
    const saved = savedIds.has(job.id);
    li.append(text, button(saved ? "Saved" : "Save", () => run(() => saveJob(job.id)), saved));
    list.append(li);
  }
}

async function showSaved() {
  const jobs = await api("/api/saved");
  savedIds = new Set(jobs.map((j) => j.id));
  savedList.innerHTML = "";
  for (const job of jobs) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = describe(job);
    li.append(text, button("Remove", () => run(() => removeJob(job.id))));
    savedList.append(li);
  }
  savedEmpty.hidden = jobs.length > 0;
}

async function refresh() {
  await showSaved(); // first, so the Save buttons know what is saved
  await showJobs();
}

async function saveJob(id) {
  await api("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId: id }),
  });
  await refresh();
}

async function removeJob(id) {
  await api(`/api/saved/${encodeURIComponent(id)}`, { method: "DELETE" });
  await refresh();
}

search.addEventListener("input", () => run(showJobs));
run(refresh);
