import type { Database } from "@repo/db";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Removing files from the private `knowledge` bucket. Service client only, and
 * only after the caller has checked ownership. Object keys are
 * `<projectId>/<random id>/<file name>` (P3K-T08).
 *
 * No `server-only` import: this reads no secret and takes the client it's given.
 * The service client itself (lib/supabase/service.ts) carries the server-only guard.
 */

export const KNOWLEDGE_BUCKET = "knowledge";
/** Entries per list page, and keys per remove call. */
const PAGE_SIZE = 100;

type Service = SupabaseClient<Database>;

export class StorageCleanupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageCleanupError";
  }
}

/** Removes these objects. Missing keys are fine. Throws StorageCleanupError on failure. */
export async function removeObjects(service: Service, keys: readonly string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += PAGE_SIZE) {
    const { error } = await service.storage.from(KNOWLEDGE_BUCKET).remove(keys.slice(i, i + PAGE_SIZE));
    if (error) throw new StorageCleanupError(`remove failed: ${error.message}`);
  }
}

/**
 * Every object key under `prefix` (a folder, no trailing slash), at any depth.
 * Storage lists one folder level at a time: an entry with no id is a subfolder.
 */
export async function listObjectsUnder(service: Service, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  const folders = [prefix];
  while (folders.length > 0) {
    const folder = folders.pop()!;
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await service.storage
        .from(KNOWLEDGE_BUCKET)
        .list(folder, { limit: PAGE_SIZE, offset, sortBy: { column: "name", order: "asc" } });
      if (error) throw new StorageCleanupError(`list failed: ${error.message}`);
      for (const entry of data) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) folders.push(path);
        else keys.push(path);
      }
      if (data.length < PAGE_SIZE) break;
    }
  }
  return keys;
}

/**
 * Removes every file of a project (everything under `<projectId>/`). Returns how
 * many were removed. Throws StorageCleanupError if listing or removing fails, so
 * the caller can keep the project rather than orphan its files.
 */
export async function removeProjectFiles(service: Service, projectId: string): Promise<number> {
  const keys = await listObjectsUnder(service, projectId);
  await removeObjects(service, keys);
  return keys.length;
}
