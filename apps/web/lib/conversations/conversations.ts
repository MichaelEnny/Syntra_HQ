import type { Database } from "@repo/db";
import {
  CONVERSATIONS_PAGE_SIZE,
  MESSAGE_ROLES,
  type Conversation,
  type ConversationSummary,
  type ListConversationsResponse,
  type Message,
  type MessageRole,
} from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DatabaseError } from "../projects/projects";

/** The owner client only: every read here relies on RLS (docs/project.md §9). */
type OwnerClient = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Postgres timestamptz as PostgREST returns it, kept as text so microseconds survive.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export interface Cursor {
  createdAt: string;
  id: string;
}

/** An opaque cursor for the row a page ended on. Clients never build one. */
export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.createdAt}|${cursor.id}`, "utf8").toString("base64url");
}

/** The cursor, or null when it's malformed (the route answers 400). */
export function decodeCursor(value: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const [createdAt, id, ...rest] = Buffer.from(value, "base64url").toString("utf8").split("|");
  if (rest.length || !createdAt || !id || !TIMESTAMP.test(createdAt) || !UUID.test(id)) return null;
  if (Number.isNaN(Date.parse(createdAt))) return null;
  return { createdAt, id };
}

/**
 * One page of a project's conversations, newest first. Call it after
 * `getOwnedProject`; RLS returns nothing for another owner's project anyway.
 * Asks for one row more than a page to know whether another page follows.
 */
export async function listConversations(
  owner: OwnerClient,
  projectId: string,
  cursor: Cursor | null,
  pageSize: number = CONVERSATIONS_PAGE_SIZE,
): Promise<ListConversationsResponse> {
  const { data, error } = await owner.rpc("list_conversations", {
    p_project_id: projectId,
    ...(cursor ? { p_before_created_at: cursor.createdAt, p_before_id: cursor.id } : {}),
    p_limit: pageSize + 1,
  });
  if (error) throw new DatabaseError(error.message);

  const page = data.slice(0, pageSize);
  const last = page.at(-1);
  const conversations: ConversationSummary[] = page.map((row) => ({
    id: row.id,
    projectId: row.project_id,
    visitorId: row.visitor_id,
    createdAt: row.created_at,
    firstMessagePreview: row.first_message_preview,
    messageCount: row.message_count,
  }));
  return {
    conversations,
    nextCursor: data.length > pageSize && last ? encodeCursor({ createdAt: last.created_at, id: last.id }) : null,
  };
}

const isRole = (role: string): role is MessageRole => (MESSAGE_ROLES as readonly string[]).includes(role);

/**
 * A conversation and all its messages, oldest first; at equal times the visitor's
 * question comes before the bot's reply (the rule from lib/chat/answer.ts).
 * Null when it doesn't exist or isn't the caller's: RLS makes both look the same.
 * Bodies come back as stored; the client renders them as text.
 */
export async function getConversation(
  owner: OwnerClient,
  id: string,
): Promise<{ conversation: Conversation; messages: Message[] } | null> {
  const { data: row, error } = await owner
    .from("conversations")
    .select("id, project_id, visitor_id, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  if (!row) return null;

  const { data: rows, error: messagesError } = await owner
    .from("messages")
    .select("id, conversation_id, role, body, created_at")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true })
    // 'visitor' sorts after 'bot', so descending puts the visitor first.
    .order("role", { ascending: false })
    .order("id", { ascending: true });
  if (messagesError) throw new DatabaseError(messagesError.message);

  return {
    conversation: { id: row.id, projectId: row.project_id, visitorId: row.visitor_id, createdAt: row.created_at },
    messages: rows.flatMap((m) =>
      isRole(m.role)
        ? [{ id: m.id, conversationId: m.conversation_id, role: m.role, body: m.body, createdAt: m.created_at }]
        : [],
    ),
  };
}
