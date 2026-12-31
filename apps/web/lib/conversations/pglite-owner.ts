import type { SupabasePglite } from "@repo/db/supabase-pglite";

/**
 * Test only. The few supabase-js calls the conversation routes make, run on pglite
 * as `authenticated` with the owner's Clerk user id, so the real migrations, RLS
 * and functions apply. Rows come back as JSON, the way PostgREST sends them
 * (timestamps as ISO strings). `conversations.test.ts` checks supabase-js sends
 * these same calls.
 */
export function pgliteOwnerClient(db: SupabasePglite, userId: string | null) {
  const role = userId === null ? "anon" : "authenticated";
  const ident = (name: string) => {
    if (!/^[a-z_]+$/.test(name)) throw new Error(`unexpected identifier ${name}`);
    return name;
  };
  const run = async (sql: string, params: unknown[]) => {
    try {
      const { rows } = await db.queryAs<{ row: Record<string, unknown> }>(role, userId, sql, params);
      return { data: rows.map((r) => r.row), error: null };
    } catch (cause) {
      return { data: null, error: { message: cause instanceof Error ? cause.message : String(cause) } };
    }
  };

  return {
    rpc: (name: string, args: Record<string, unknown>) => {
      const entries = Object.entries(args);
      const named = entries.map(([key], i) => `${ident(key)} => $${i + 1}`).join(", ");
      return run(`select to_jsonb(r) as row from public.${ident(name)}(${named}) r`, entries.map(([, v]) => v));
    },
    from: (table: string) => {
      let columns = "*";
      const filters: [string, unknown][] = [];
      const orders: string[] = [];
      const query = () => {
        const where = filters.length ? ` where ${filters.map(([c], i) => `${ident(c)} = $${i + 1}`).join(" and ")}` : "";
        const order = orders.length ? ` order by ${orders.join(", ")}` : "";
        const cols = columns === "*" ? "*" : columns.split(",").map((c) => ident(c.trim())).join(", ");
        return run(`select to_jsonb(t) as row from (select ${cols} from public.${ident(table)}${where}${order}) t`, filters.map(([, v]) => v));
      };
      const builder = {
        select: (cols: string) => ((columns = cols), builder),
        eq: (column: string, value: unknown) => (filters.push([column, value]), builder),
        order: (column: string, options: { ascending?: boolean } = {}) => (
          orders.push(`${ident(column)} ${options.ascending === false ? "desc" : "asc"}`), builder
        ),
        maybeSingle: async () => {
          const { data, error } = await query();
          if (error) return { data: null, error };
          if (data.length > 1) return { data: null, error: { message: "more than one row" } };
          return { data: data[0] ?? null, error: null };
        },
        then: <T>(resolve: (value: Awaited<ReturnType<typeof query>>) => T, reject?: (reason: unknown) => T) =>
          query().then(resolve, reject),
      };
      return builder;
    },
  };
}
