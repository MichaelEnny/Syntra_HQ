import type { ListConversationsResponse, Project } from "@repo/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getOwnedProject = vi.fn();
const listConversations = vi.fn();
const getConversation = vi.fn();
const ownerClient = { owner: true };
class NotFound extends Error {}

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("not found");
  },
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("../../../../../lib/accounts/current", () => ({ getCurrentAccount: async () => ({ plan: "free" }) }));
vi.mock("../../../../../lib/projects/projects", () => ({ getOwnedProject: (...a: unknown[]) => getOwnedProject(...a) }));
vi.mock("../../../../../lib/conversations/conversations", () => ({
  listConversations: (...a: unknown[]) => listConversations(...a),
  getConversation: (...a: unknown[]) => getConversation(...a),
}));
vi.mock("../../../../../lib/supabase/owner", () => ({ createOwnerClient: () => ownerClient }));
vi.mock("../../../../../lib/supabase/service", () => ({
  createServiceClient: () => {
    throw new Error("owner pages never use the service client");
  },
}));

const { default: ConversationsPage } = await import("./page");
const { default: ConversationPage } = await import("./[conversationId]/page");

const PROJECT = "00000000-0000-4000-8000-000000000001";
const CONVERSATION = "00000000-0000-4000-8000-0000000000c1";
const project: Project = {
  id: PROJECT,
  name: "Acme <i>site</i>",
  publicKey: "pk_abc",
  ownerId: "user_owner",
  messagesUsed: 0,
  periodStart: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-31T10:00:00.000Z",
};

beforeEach(() => {
  getOwnedProject.mockReset().mockResolvedValue(project);
  listConversations.mockReset();
  getConversation.mockReset();
});

const list = (id = PROJECT) => ConversationsPage({ params: Promise.resolve({ id }) });
const thread = (id = PROJECT, conversationId = CONVERSATION) =>
  ConversationPage({ params: Promise.resolve({ id, conversationId }) });

describe("conversations list page", () => {
  test("the first page, read through the owner client", async () => {
    const page: ListConversationsResponse = {
      conversations: [
        { id: CONVERSATION, projectId: PROJECT, visitorId: "v", createdAt: "2026-12-31T22:00:00+00:00", firstMessagePreview: "<b>hi</b>", messageCount: 2 },
      ],
      nextCursor: null,
    };
    listConversations.mockResolvedValue(page);
    const html = renderToStaticMarkup(await list());
    expect(getOwnedProject).toHaveBeenCalledWith(ownerClient, PROJECT);
    expect(listConversations).toHaveBeenCalledWith(ownerClient, PROJECT, null);
    expect(html).toContain("Conversations");
    expect(html).toContain("Acme &lt;i&gt;site&lt;/i&gt;");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(html).toContain("2 messages");
    // The header shows this month's usage, with the plan read on the server.
    expect(html).toContain("0 / 100 messages this month");
  });

  test("the header's usage: a count this month against the plan, and the quota note at the limit", async () => {
    listConversations.mockResolvedValue({ conversations: [], nextCursor: null });
    const periodStart = new Date().toISOString();
    getOwnedProject.mockResolvedValue({ ...project, messagesUsed: 100, periodStart });
    const html = renderToStaticMarkup(await list());
    expect(html).toContain("100 / 100 messages this month");
    expect(html).toContain("The widget is showing the quota message until");
  });

  test("another owner's (or a missing) project: the not-found page, nothing listed", async () => {
    getOwnedProject.mockResolvedValue(null);
    await expect(list()).rejects.toBeInstanceOf(NotFound);
    expect(listConversations).not.toHaveBeenCalled();
  });

  test("a bad project id: not found", async () => {
    await expect(list("nope")).rejects.toBeInstanceOf(NotFound);
    expect(getOwnedProject).not.toHaveBeenCalled();
  });
});

describe("conversation thread page", () => {
  const messages = [
    { id: "m1", conversationId: CONVERSATION, role: "visitor" as const, body: "Hours?", createdAt: "2026-12-31T22:01:00+00:00" },
    { id: "m2", conversationId: CONVERSATION, role: "bot" as const, body: "8am.", createdAt: "2026-12-31T22:01:00+00:00" },
  ];

  test("both messages, visitor and bot marked, with a Refresh and a way back", async () => {
    getConversation.mockResolvedValue({
      conversation: { id: CONVERSATION, projectId: PROJECT, visitorId: "v", createdAt: "2026-12-31T22:00:00+00:00" },
      messages,
    });
    const html = renderToStaticMarkup(await thread());
    expect(getConversation).toHaveBeenCalledWith(ownerClient, CONVERSATION);
    expect([...html.matchAll(/data-role="(\w+)"/g)].map((m) => m[1])).toEqual(["visitor", "bot"]);
    expect(html).toContain("Refresh");
    expect(html).toContain(`href="/dashboard/projects/${PROJECT}/conversations"`);
  });

  test("another owner's project: not found", async () => {
    getOwnedProject.mockResolvedValue(null);
    await expect(thread()).rejects.toBeInstanceOf(NotFound);
    expect(getConversation).not.toHaveBeenCalled();
  });

  test("a conversation that isn't theirs (RLS: null): not found", async () => {
    getConversation.mockResolvedValue(null);
    await expect(thread()).rejects.toBeInstanceOf(NotFound);
  });

  test("their conversation, but from another of their projects: not found", async () => {
    getConversation.mockResolvedValue({
      conversation: { id: CONVERSATION, projectId: "00000000-0000-4000-8000-000000000009", visitorId: "v", createdAt: "x" },
      messages,
    });
    await expect(thread()).rejects.toBeInstanceOf(NotFound);
  });

  test("bad ids: not found", async () => {
    await expect(thread(PROJECT, "nope")).rejects.toBeInstanceOf(NotFound);
    await expect(thread("nope", CONVERSATION)).rejects.toBeInstanceOf(NotFound);
  });
});
