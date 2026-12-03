// Saved jobs, kept as a list of job ids in a JSON file on the server.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SAVED_FILE = fileURLToPath(new URL("../data/saved.json", import.meta.url));

/**
 * A store of saved job ids backed by one JSON file.
 * Writes are queued one after another, so two requests at the same time
 * cannot overwrite each other's change.
 */
export function createSavedStore(file = DEFAULT_SAVED_FILE) {
  let queue = Promise.resolve();

  async function read() {
    try {
      const ids = JSON.parse(await readFile(file, "utf8"));
      return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
    } catch (err) {
      if (err.code === "ENOENT") return []; // nothing saved yet
      throw err;
    }
  }

  async function write(ids) {
    await mkdir(dirname(file), { recursive: true });
    // Write to a temporary file and rename it, so a crash mid-write
    // never leaves a half-written saved.json behind.
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(ids, null, 2) + "\n");
    await rename(tmp, file);
  }

  /** Runs one read-change-write step after the previous one has finished. */
  function update(change) {
    const step = queue.then(async () => {
      const ids = await read();
      const result = change(ids);
      if (result.changed) await write(result.ids);
      return result.changed;
    });
    queue = step.catch(() => {}); // a failed step must not block later ones
    return step;
  }

  return {
    /** The saved job ids, oldest first. */
    list: () => queue.then(read),

    /** Saves a job id. Returns false if it was already saved. */
    add: (id) => update((ids) => (ids.includes(id) ? { changed: false } : { changed: true, ids: [...ids, id] })),

    /** Removes a job id. Returns false if it was not saved. */
    remove: (id) =>
      update((ids) => (ids.includes(id) ? { changed: true, ids: ids.filter((x) => x !== id) } : { changed: false })),
  };
}
