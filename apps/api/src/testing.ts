// Stand-ins for Supabase, shared by the tests.
import { vi } from "vitest";
import type { PeopleStore } from "./documents/store.js";
import type { Backend } from "./supabase.js";

/** Signs in "anna" and "ben" by using their name as the token. */
export function fakeBackend(changes: Partial<Backend> = {}): Backend {
  return {
    getUser: async (token) =>
      ["anna", "ben"].includes(token) ? { id: `${token}-id`, email: "" } : null,
    listDocuments: async () => [],
    search: async () => [],
    listConversations: async () => [],
    getMessages: async () => null,
    findFile: async () => null,
    ...changes,
  };
}

export const ID = "00000000-0000-4000-8000-000000000001";

export const fakeStore = () => ({
  upload: vi.fn<PeopleStore["upload"]>(async () => ID),
  deleteDocument: vi.fn<PeopleStore["deleteDocument"]>(async () => {}),
  readFile: vi.fn<PeopleStore["readFile"]>(async () => Buffer.from("%PDF")),
  fileLink: vi.fn<PeopleStore["fileLink"]>(async () => "https://file.example"),
  saveExchange: vi.fn<PeopleStore["saveExchange"]>(async () => ID),
  renameConversation: vi.fn<PeopleStore["renameConversation"]>(
    async () => true,
  ),
  deleteConversation: vi.fn<PeopleStore["deleteConversation"]>(async () => {}),
});
