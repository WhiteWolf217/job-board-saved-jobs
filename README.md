# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

## What is here

- `server.js`: the web server. `GET /api/jobs?q=` lists jobs, `GET /` serves the page,
  and `/api/saved` handles saved jobs.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: the saved-jobs store, kept in `data/saved.json`.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Saved jobs

### What I built

- A **Save** button on each job. It shows **Saved** and is disabled once the job is saved.
- A **Saved jobs** list at the top of the page, each with a **Remove** button.
- The API:

  | Request | Result |
  | --- | --- |
  | `GET /api/saved` | `200` and the saved jobs as full job objects, oldest first |
  | `POST /api/saved` with `{ "jobId": "j2" }` | `201` and the job if newly saved, `200` if it was already saved |
  | `DELETE /api/saved/j2` | `204` if removed, `404` if that job was not saved |

  Errors come back as `{ "error": "..." }`: `400` for a body that is not JSON or has no
  string `jobId`, `404` for an unknown job id, `413` for a body over 10 KB. None of these
  reach the `500` handler.
- Saved jobs are kept in `data/saved.json` (created on first save, ignored by git), so they
  survive a page reload and a server restart. Set `SAVED_FILE` to use another file.

### Run it and the tests

```
npm start      # open http://localhost:3000, save a job, reload the page
npm test       # 3 test files: jobs, the saved store, and the HTTP API
```

`test/saved.test.js` tests the store on its own (no duplicates, removal, data kept on disk,
saves made at the same time, a broken file). `test/api.test.js` starts the real server on a
free port and checks every endpoint, including the error cases and a restart. Each test uses
its own temporary file, so tests never touch `data/saved.json`.

### One decision and why

**The file stores only job ids, and every change goes through one queue.**
Storing ids instead of copies of jobs means the saved list always shows the current title
and stipend from `jobs.json`, and a job that is removed from `jobs.json` simply drops out of
the list. The queue matters because a JSON file has no locking: two saves arriving together
would each read the old list and the second write would wipe out the first. `lib/saved.js`
runs each read-change-write step after the previous one finishes, and writes to a temporary
file then renames it, so a crash never leaves half a file. A test fires 16 saves at once to
prove nothing is lost.

I also made a repeated save return `200` rather than an error: from the student's point of
view "save this" succeeded, and the client does not need to know whether it was already there.

### What I would do next

- **Saved lists per student.** Right now there is one shared list for everyone using the
  server. With sign-in, the file would become a map of user id to job ids (or a small SQLite
  table once there are many users).
- **Update the page without a full refresh** after save/remove: today each change reloads
  both lists from the API.
- **Browser tests** (for example Playwright) for the page itself; the current tests cover the
  store and the API but not `public/app.js`.

### Use of AI tools

I used Claude Code (an AI coding assistant) for this feature. It wrote `lib/saved.js`, the
saved-jobs routes in `server.js`, the changes to `public/`, both new test files and this
README section, and it ran the tests and checked the API against a running server.

What I did: I set the requirements, reviewed the code and this write-up, set up the
environment and debugged a setup problem with it, and checked saving, reloading and
removing in the browser. I also made one change myself: in `public/app.js`, each Save and
Remove button now turns itself off while its request runs (and back on in a `finally`, so
it recovers if the request fails). Before that, a quick double click sent the same request
twice.
