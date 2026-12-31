import { describe, expect, test } from "vitest";

import { listObjectsUnder, removeObjects, removeProjectFiles, StorageCleanupError } from "./files";

type Entry = { name: string; id: string | null };

/** A fake bucket: keys in a Set, listed one folder level at a time like Storage. */
function fakeService(keys: string[], fail: { list?: boolean; remove?: boolean } = {}) {
  const objects = new Set(keys);
  const calls = { list: [] as { folder: string; offset: number }[], remove: [] as string[][] };
  const bucket = {
    async list(folder: string, options: { limit: number; offset: number }) {
      calls.list.push({ folder, offset: options.offset });
      if (fail.list) return { data: null, error: { message: "list broke" } };
      const entries = new Map<string, Entry>();
      for (const key of objects) {
        if (!key.startsWith(`${folder}/`)) continue;
        const [name, ...rest] = key.slice(folder.length + 1).split("/");
        entries.set(name!, { name: name!, id: rest.length ? null : `id-${key}` });
      }
      const sorted = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
      return { data: sorted.slice(options.offset, options.offset + options.limit), error: null };
    },
    async remove(batch: string[]) {
      calls.remove.push(batch);
      if (fail.remove) return { data: null, error: { message: "remove broke" } };
      batch.forEach((key) => objects.delete(key));
      return { data: [], error: null };
    },
  };
  const service = {
    storage: {
      from: (name: string) => {
        expect(name).toBe("knowledge");
        return bucket;
      },
    },
  };
  return { service: service as never, objects, calls };
}

const P = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

describe("listObjectsUnder", () => {
  test("finds every file under the prefix, at any depth, and nothing outside it", async () => {
    const { service } = fakeService([`${P}/a/one.pdf`, `${P}/b/two.md`, `${P}/b/deep/three.txt`, `${OTHER}/c/x.pdf`]);
    expect((await listObjectsUnder(service, P)).sort()).toEqual([`${P}/a/one.pdf`, `${P}/b/deep/three.txt`, `${P}/b/two.md`]);
  });

  test("a project whose id is a prefix of another's doesn't pick up the other's files", async () => {
    const { service } = fakeService([`${P}/a/one.pdf`, `${P}0/a/other.pdf`]);
    expect(await listObjectsUnder(service, P)).toEqual([`${P}/a/one.pdf`]);
  });

  test("pages through folders with more than 100 entries", async () => {
    const keys = Array.from({ length: 230 }, (_, i) => `${P}/f${String(i).padStart(3, "0")}/doc.pdf`);
    const { service, calls } = fakeService(keys);
    expect(await listObjectsUnder(service, P)).toHaveLength(230);
    expect(calls.list.filter((c) => c.folder === P).map((c) => c.offset)).toEqual([0, 100, 200]);
  });

  test("an empty prefix gives no keys", async () => {
    expect(await listObjectsUnder(fakeService([]).service, P)).toEqual([]);
  });

  test("a list error throws StorageCleanupError", async () => {
    await expect(listObjectsUnder(fakeService([`${P}/a/x.pdf`], { list: true }).service, P)).rejects.toBeInstanceOf(
      StorageCleanupError,
    );
  });
});

describe("removeObjects", () => {
  test("removes in batches of 100", async () => {
    const keys = Array.from({ length: 250 }, (_, i) => `${P}/k${i}/doc.pdf`);
    const { service, objects, calls } = fakeService(keys);
    await removeObjects(service, keys);
    expect(calls.remove.map((b) => b.length)).toEqual([100, 100, 50]);
    expect(objects.size).toBe(0);
  });

  test("no keys: no call", async () => {
    const { service, calls } = fakeService([]);
    await removeObjects(service, []);
    expect(calls.remove).toEqual([]);
  });

  test("a remove error throws StorageCleanupError", async () => {
    const { service } = fakeService([`${P}/a/x.pdf`], { remove: true });
    await expect(removeObjects(service, [`${P}/a/x.pdf`])).rejects.toThrow("remove failed: remove broke");
  });
});

describe("removeProjectFiles", () => {
  test("removes everything under the project's prefix, and only that", async () => {
    const { service, objects } = fakeService([`${P}/a/one.pdf`, `${P}/b/two.md`, `${OTHER}/c/keep.pdf`]);
    expect(await removeProjectFiles(service, P)).toBe(2);
    expect([...objects]).toEqual([`${OTHER}/c/keep.pdf`]);
  });

  test("a failure throws, so the caller can keep the project", async () => {
    const { service } = fakeService([`${P}/a/one.pdf`], { remove: true });
    await expect(removeProjectFiles(service, P)).rejects.toBeInstanceOf(StorageCleanupError);
  });
});
