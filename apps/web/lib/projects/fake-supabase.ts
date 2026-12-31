/**
 * Test only. An in-memory stand-in for the two Supabase clients, covering the
 * calls the project routes make. It copies the rules the real database applies,
 * so route tests can check behaviour, not just which calls were made:
 * - the owner client sees only rows the signed-in owner owns (the RLS policies);
 * - the service client sees everything (service_role skips RLS), and only it may
 *   upsert an account, which never changes an existing row;
 * - `create_project` checks the project limit and makes a public key.
 * The real rules are tested on pglite in packages/db.
 */

interface AccountRow {
  clerk_user_id: string;
  plan: string;
  created_at: string;
}
interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  public_key: string;
  messages_used: number;
  period_start: string;
  created_at: string;
}

export interface FakeDatabase {
  accounts: AccountRow[];
  projects: ProjectRow[];
  /** When set, the next query fails with this message. */
  failNext: string | null;
}

export function createFakeDatabase(): FakeDatabase {
  return { accounts: [], projects: [], failNext: null };
}

let clock = 0;
const nextTime = () => new Date(Date.UTC(2026, 11, 1) + ++clock * 1000).toISOString();
let ids = 0;
const nextId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`;

export function addAccount(db: FakeDatabase, userId: string, plan: string): void {
  db.accounts.push({ clerk_user_id: userId, plan, created_at: nextTime() });
}

export function addProject(db: FakeDatabase, ownerId: string, name: string): ProjectRow {
  const row: ProjectRow = {
    id: nextId(),
    owner_id: ownerId,
    name,
    public_key: `pk_${ids}${"x".repeat(20)}`,
    messages_used: 0,
    period_start: "2026-12-01T00:00:00.000Z",
    created_at: nextTime(),
  };
  db.projects.push(row);
  return row;
}

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };
type Table = "accounts" | "projects";
type Row = AccountRow | ProjectRow;

/** What a viewer may see in a table: the RLS policies, or everything for service_role. */
function visible(viewer: Viewer, table: Table, row: Row): boolean {
  if (viewer.kind === "service") return true;
  if (table === "accounts") return (row as AccountRow).clerk_user_id === viewer.userId;
  return (row as ProjectRow).owner_id === viewer.userId;
}

class FakeQuery implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private filters: [string, unknown][] = [];
  private orders: [string, boolean][] = [];
  private mode: "select" | "update" | "delete" | "upsert" = "select";
  private values: Record<string, unknown> = {};
  private single = false;

  constructor(
    private readonly db: FakeDatabase,
    private readonly viewer: Viewer,
    private readonly table: Table,
  ) {}

  /** Columns are ignored: the route maps rows to the shared types itself. */
  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }
  order(column: string, options?: { ascending?: boolean }) {
    this.orders.push([column, options?.ascending ?? true]);
    return this;
  }
  update(values: Record<string, unknown>) {
    this.mode = "update";
    this.values = values;
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }
  /** `INSERT … ON CONFLICT DO NOTHING` on accounts, as `ensureAccount` sends it. */
  upsert(values: { clerk_user_id: string }, options?: { ignoreDuplicates?: boolean }) {
    this.mode = "upsert";
    this.values = { ...values, ignoreDuplicates: options?.ignoreDuplicates ?? false };
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }

  private run() {
    if (this.db.failNext) {
      const message = this.db.failNext;
      this.db.failNext = null;
      return { data: null, error: { message } };
    }
    if (this.mode === "upsert") return this.upsertAccount();
    const rows = this.db[this.table] as Row[];
    const matched = rows.filter(
      (row) =>
        visible(this.viewer, this.table, row) &&
        this.filters.every(([column, value]) => (row as unknown as Record<string, unknown>)[column] === value),
    );
    if (this.mode === "update") for (const row of matched) Object.assign(row, this.values);
    if (this.mode === "delete") {
      (this.db[this.table] as Row[]) = rows.filter((row) => !matched.includes(row));
    }
    const sorted = [...matched].sort((a, b) => {
      for (const [column, ascending] of this.orders) {
        const x = String((a as unknown as Record<string, unknown>)[column]);
        const y = String((b as unknown as Record<string, unknown>)[column]);
        if (x !== y) return (x < y ? -1 : 1) * (ascending ? 1 : -1);
      }
      return 0;
    });
    const copies = sorted.map((row) => ({ ...row }));
    return { data: this.single ? (copies[0] ?? null) : copies, error: null };
  }

  private upsertAccount() {
    if (this.viewer.kind !== "service" || this.table !== "accounts") {
      return { data: null, error: { message: "permission denied for table accounts" } };
    }
    const userId = this.values.clerk_user_id as string;
    const existing = this.db.accounts.find((a) => a.clerk_user_id === userId);
    if (!existing) addAccount(this.db, userId, "free");
    else if (!this.values.ignoreDuplicates) existing.plan = "free";
    return { data: null, error: null };
  }

  then<A = { data: unknown; error: { message: string } | null }, B = never>(
    onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }
}

function createProjectRpc(db: FakeDatabase, args: Record<string, unknown>) {
  const ownerId = args.p_owner_id as string;
  const limit = args.p_project_limit as number;
  if (!db.accounts.some((a) => a.clerk_user_id === ownerId)) {
    return [{ status: "not_found", project_id: null, public_key: null }];
  }
  if (db.projects.filter((p) => p.owner_id === ownerId).length >= limit) {
    return [{ status: "limit_reached", project_id: null, public_key: null }];
  }
  const row = addProject(db, ownerId, args.p_name as string);
  return [{ status: "ok", project_id: row.id, public_key: row.public_key }];
}

export function fakeClient(db: FakeDatabase, viewer: Viewer) {
  return {
    from: (table: Table) => new FakeQuery(db, viewer, table),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (viewer.kind !== "service") {
        return { data: null, error: { message: `permission denied for function ${fn}` } };
      }
      if (fn !== "create_project") throw new Error(`fake has no ${fn}`);
      return { data: createProjectRpc(db, args), error: null };
    },
  };
}
