import { addAccount, addProject, createFakeDatabase, fakeClient, type FakeDatabase } from "../../../../../../lib/projects/fake-supabase";

/**
 * Test only. On top of the shared accounts/projects fake (with the owner-only rule):
 * - knowledge_sources, readable by owners only for their own projects;
 * - reserve_knowledge_source and claim_knowledge_source, with their rules
 *   (limit, project match, once only, 2-hour expiry);
 * - the `knowledge` bucket: signed upload URLs, download and remove.
 * The real functions are tested on pglite in packages/db.
 */

export interface SourceRow {
  id: string;
  project_id: string;
  title: string;
  type: string;
  storage_key: string | null;
  status: string;
  created_at: string;
}

export interface UploadWorld {
  db: FakeDatabase;
  sources: SourceRow[];
  /** Bucket objects by key. */
  objects: Map<string, Uint8Array>;
  rpcCalls: { fn: string; args: Record<string, unknown> }[];
  signedKeys: string[];
  removed: string[];
  /** When set, the next createSignedUploadUrl fails. */
  failSigning: boolean;
}

export function createWorld(): UploadWorld {
  return {
    db: createFakeDatabase(),
    sources: [],
    objects: new Map(),
    rpcCalls: [],
    signedKeys: [],
    removed: [],
    failSigning: false,
  };
}

export { addAccount, addProject };

const HOURS = 3600 * 1000;
let sourceIds = 0;

export function addSource(world: UploadWorld, row: Partial<SourceRow> & { project_id: string }): SourceRow {
  const source: SourceRow = {
    id: `00000000-0000-4000-9000-${String(++sourceIds).padStart(12, "0")}`,
    title: "doc.pdf",
    type: "pdf",
    storage_key: `${row.project_id}/k${sourceIds}/doc.pdf`,
    status: "uploading",
    created_at: new Date().toISOString(),
    ...row,
  };
  world.sources.push(source);
  return source;
}

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };

export function uploadClient(world: UploadWorld, viewer: Viewer) {
  const base = fakeClient(world.db, viewer);
  const ownsProject = (projectId: string) =>
    viewer.kind === "service" || world.db.projects.some((p) => p.id === projectId && p.owner_id === viewer.userId);
  const matches = (row: SourceRow, filters: [string, unknown][]) =>
    ownsProject(row.project_id) &&
    filters.every(([column, value]) => (row as unknown as Record<string, unknown>)[column] === value);

  function sourcesQuery() {
    const filters: [string, unknown][] = [];
    let mode: "select" | "update" | "delete" = "select";
    let values: Partial<SourceRow> = {};
    const run = () => {
      const hit = world.sources.filter((row) => matches(row, filters));
      if (mode === "update") hit.forEach((row) => Object.assign(row, values));
      if (mode === "delete") world.sources = world.sources.filter((row) => !hit.includes(row));
      return hit;
    };
    const query = {
      select: () => query,
      update: (v: Partial<SourceRow>) => ((mode = "update"), (values = v), query),
      delete: () => ((mode = "delete"), query),
      eq: (column: string, value: unknown) => (filters.push([column, value]), query),
      maybeSingle: async () => {
        const row = run()[0];
        return { data: row ? { ...row } : null, error: null };
      },
      then: (resolve: (r: { data: null; error: null }) => unknown) => {
        run();
        return Promise.resolve({ data: null, error: null }).then(resolve);
      },
    };
    return query;
  }

  function reserve(args: Record<string, unknown>) {
    const projectId = args.p_project_id as string;
    if (!world.db.projects.some((p) => p.id === projectId)) return [{ status: "not_found", source_id: null }];
    const counted = world.sources.filter(
      (s) =>
        s.project_id === projectId &&
        !(s.status === "uploading" && Date.now() - Date.parse(s.created_at) > 2 * HOURS),
    );
    if (counted.length >= (args.p_source_limit as number)) return [{ status: "limit_reached", source_id: null }];
    const row = addSource(world, {
      project_id: projectId,
      title: args.p_title as string,
      type: args.p_type as string,
      storage_key: (args.p_storage_key as string | null) ?? null,
      status: args.p_type === "text" ? "processing" : "uploading",
    });
    return [{ status: "ok", source_id: row.id }];
  }

  function claim(args: Record<string, unknown>) {
    const row = world.sources.find(
      (s) => s.id === args.p_source_id && s.project_id === args.p_project_id && s.status === "uploading",
    );
    if (!row) return [{ status: "not_found", type: null, storage_key: null }];
    if (Date.now() - Date.parse(row.created_at) >= 2 * HOURS) return [{ status: "expired", type: null, storage_key: null }];
    row.status = "processing";
    return [{ status: "ok", type: row.type, storage_key: row.storage_key }];
  }

  return {
    from(table: string) {
      if (table === "knowledge_sources") return sourcesQuery();
      return base.from(table as "accounts" | "projects");
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      if (fn !== "reserve_knowledge_source" && fn !== "claim_knowledge_source") return base.rpc(fn, args);
      if (viewer.kind !== "service") return { data: null, error: { message: `permission denied for function ${fn}` } };
      world.rpcCalls.push({ fn, args });
      return { data: fn === "reserve_knowledge_source" ? reserve(args) : claim(args), error: null };
    },
    storage: {
      from(bucket: string) {
        if (viewer.kind !== "service") throw new Error("only the service client touches Storage");
        if (bucket !== "knowledge") throw new Error(`unexpected bucket ${bucket}`);
        return {
          async createSignedUploadUrl(key: string) {
            if (world.failSigning) {
              world.failSigning = false;
              return { data: null, error: { message: "signing failed" } };
            }
            world.signedKeys.push(key);
            return {
              data: {
                signedUrl: `https://dev.supabase.test/storage/v1/object/upload/sign/knowledge/${key}?token=t`,
                path: key,
                token: "t",
              },
              error: null,
            };
          },
          async download(key: string) {
            const bytes = world.objects.get(key);
            if (!bytes) return { data: null, error: { message: "Object not found" } };
            return { data: new Blob([bytes as BlobPart]), error: null };
          },
          async remove(keys: string[]) {
            for (const key of keys) {
              world.removed.push(key);
              world.objects.delete(key);
            }
            return { data: [], error: null };
          },
        };
      },
    },
  };
}
