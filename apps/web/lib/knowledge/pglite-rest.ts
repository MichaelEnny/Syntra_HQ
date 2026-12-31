import type { Database } from "@repo/db";
import type { SupabasePglite } from "@repo/db/supabase-pglite";
import { createClient } from "@supabase/supabase-js";

/**
 * Test only. A supabase-js service client whose requests run on pglite as
 * service_role. It serves the PostgREST calls processSource makes: insert
 * (POST), update (PATCH) and delete (DELETE), with `col=eq.value` filters.
 * `failWhen` can refuse a request, to test failure paths.
 */
export function pgliteServiceClient(
  db: SupabasePglite,
  failWhen: (request: { method: string; table: string; call: number }) => boolean = () => false,
) {
  const calls: { method: string; table: string; filters: Record<string, string> }[] = [];
  const ident = (name: string) => {
    if (!/^[a-z_]+$/.test(name)) throw new Error(`Unexpected identifier ${name}`);
    return name;
  };

  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const table = ident(url.pathname.replace("/rest/v1/", ""));
    const filters: Record<string, string> = {};
    for (const [key, value] of url.searchParams) {
      if (key === "columns" || key === "select") continue;
      if (!value.startsWith("eq.")) throw new Error(`Unsupported filter ${key}=${value}`);
      filters[ident(key)] = value.slice(3);
    }
    calls.push({ method, table, filters });
    if (failWhen({ method, table, call: calls.length })) {
      return Response.json({ message: "injected failure", code: "XX000" }, { status: 500 });
    }

    const params: unknown[] = [];
    const where = Object.entries(filters)
      .map(([column, value]) => {
        params.push(value);
        return `${column} = $${params.length}`;
      })
      .join(" and ");
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;

    let sql: string;
    if (method === "POST") {
      const rows = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
      const columns = Object.keys(rows[0]!).map(ident);
      const values = rows.map(
        (row) =>
          `(${columns
            .map((column) => {
              params.push(row[column]);
              return `$${params.length}`;
            })
            .join(", ")})`,
      );
      sql = `insert into ${table} (${columns.join(", ")}) values ${values.join(", ")}`;
    } else if (method === "PATCH") {
      const sets = Object.entries(body as Record<string, unknown>).map(([column, value]) => {
        params.push(value);
        return `${ident(column)} = $${params.length}`;
      });
      sql = `update ${table} set ${sets.join(", ")} where ${where || "true"}`;
    } else if (method === "DELETE") {
      sql = `delete from ${table} where ${where || "true"}`;
    } else {
      throw new Error(`Unsupported method ${method}`);
    }

    try {
      await db.queryAs("service_role", null, sql, params);
      return new Response(null, { status: method === "POST" ? 201 : 204 });
    } catch (error) {
      const e = error as { message?: string; code?: string };
      return Response.json({ message: e.message ?? "error", code: e.code ?? "XX000" }, { status: 400 });
    }
  };

  const client = createClient<Database>("https://dev.supabase.test", "sb_secret_test", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, calls };
}
