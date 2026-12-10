"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnswerText } from "@/components/answer";
import { Button } from "@/components/button";
import {
  askQuestion,
  deleteChat,
  getChat,
  listChats,
  type ChatSummary,
  type Message,
} from "@/lib/api";

const LONGEST = 1000;

export function Chat({
  token,
  slot,
  onAddDocuments,
}: {
  token: string;
  /** The place in the sidebar for past chats. */
  slot: HTMLElement | null;
  onAddDocuments: () => void;
}) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  // Goes up each time another chat is opened, so a late reply to an earlier
  // one is never shown in the wrong place.
  const visit = useRef(0);

  const loadChats = useCallback(async () => {
    try {
      setChats(await listChats(token));
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  useEffect(() => {
    if (messages.length > 0 || asking)
      end.current?.scrollIntoView({ block: "end" });
  }, [messages, asking]);

  function startNew() {
    visit.current++;
    setCurrent(null);
    setMessages([]);
    setAsking(null);
    setError("");
    box.current?.focus();
  }

  async function open(id: string) {
    const mine = ++visit.current;
    setCurrent(id);
    setMessages([]);
    setAsking(null);
    setError("");
    try {
      const loaded = await getChat(token, id);
      if (visit.current === mine) setMessages(loaded);
    } catch (reason) {
      if (visit.current === mine) setError((reason as Error).message);
    }
  }

  async function remove(id: string) {
    try {
      await deleteChat(token, id);
      if (id === current) startNew();
      await loadChats();
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  async function ask() {
    const question = draft.trim();
    if (!question || asking) return;
    const mine = visit.current;
    setAsking(question);
    setDraft("");
    setError("");
    try {
      const result = await askQuestion(token, question, current);
      void loadChats();
      if (visit.current !== mine) return;
      setCurrent(result.conversationId);
      setMessages(result.messages);
    } catch (reason) {
      if (visit.current !== mine) return;
      setError((reason as Error).message);
      setDraft(question); // so it can be sent again
    } finally {
      if (visit.current === mine) setAsking(null);
    }
  }

  const empty = messages.length === 0 && !asking && !current;

  return (
    <>
      {slot &&
        createPortal(
          <PastChats
            chats={chats}
            current={current}
            onNew={startNew}
            onOpen={open}
            onDelete={remove}
          />,
          slot,
        )}

      <main className="flex min-w-0 flex-1 flex-col px-5 sm:px-6">
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 py-10">
          {empty && (
            <div className="my-auto py-10">
              <h1 className="font-display text-5xl font-semibold tracking-tight text-balance">
                What do you need to find?
              </h1>
              <p className="mt-5 max-w-[46ch] text-lg text-dusk">
                Ask in your own words. If your documents don’t say, you’ll be
                told that instead of a guess.
              </p>
            </div>
          )}
          {messages.map((message, index) =>
            message.role === "user" ? (
              <div key={message.id} className="flex flex-col gap-8">
                <Question text={message.content} />
                {messages[index + 1]?.role !== "assistant" && (
                  <p className="text-dusk">
                    This answer was deleted along with its document.
                  </p>
                )}
              </div>
            ) : (
              <AnswerText key={message.id} message={message} token={token} />
            ),
          )}
          {asking && <Question text={asking} />}
          <p role="status" className="text-dusk empty:hidden">
            {asking ? "Reading your documents and checking the answer…" : ""}
          </p>
          <div role="alert" className="empty:hidden">
            {error && (
              <>
                <p className="text-alarm">{error}</p>
                {error.startsWith("Upload a document") && (
                  <Button
                    label="Add documents"
                    className="mt-4 min-h-11 px-5"
                    onClick={onAddDocuments}
                  />
                )}
              </>
            )}
          </div>
          <div ref={end} className="scroll-mb-40" />
        </div>

        <form
          className="sticky bottom-0 mx-auto w-full max-w-2xl bg-night pb-5"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <div className="flex items-end gap-2 rounded-3xl border border-edge p-2 pl-5 focus-within:border-signal focus-within:outline focus-within:outline-signal">
            <textarea
              ref={box}
              aria-label="Your question"
              placeholder="Ask your documents"
              rows={1}
              maxLength={LONGEST}
              value={draft}
              className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none self-center py-2.5 outline-none placeholder:text-dusk"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // isComposing: Enter that only picks a letter on some keyboards.
                if (
                  event.key === "Enter" &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault();
                  void ask();
                }
              }}
            />
            <Button
              label="Ask"
              type="submit"
              disabled={asking !== null}
              className="min-h-11 px-6"
            />
          </div>
        </form>
      </main>
    </>
  );
}

function Question({ text }: { text: string }) {
  return (
    <p className="max-w-[85%] self-end rounded-3xl bg-edge/60 px-5 py-3 break-words whitespace-pre-wrap">
      {text}
    </p>
  );
}

function PastChats({
  chats,
  current,
  onNew,
  onOpen,
  onDelete,
}: {
  chats: ChatSummary[];
  current: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  // Open on a computer. On a phone it would cover the chat.
  const [shown, setShown] = useState(
    () => matchMedia("(min-width: 1024px)").matches,
  );
  return (
    <div className="px-1 pt-2 pb-1 lg:pt-1">
      <Button
        label="New chat"
        look="outline"
        className="min-h-11 px-5 lg:w-full"
        onClick={onNew}
      />
      {chats.length > 0 && (
        <details
          className="mt-3"
          open={shown}
          onToggle={(event) => setShown(event.currentTarget.open)}
        >
          <summary className="cursor-pointer px-2 py-2.5 text-sm font-semibold text-dusk transition-colors hover:text-white">
            Past chats ({chats.length})
          </summary>
          <ul className="mt-1 space-y-1">
            {chats.map((chat) => (
              <li
                key={chat.id}
                className={`flex items-center rounded-xl transition-colors duration-200 ${chat.id === current ? "bg-edge/60" : "hover:bg-edge/40"}`}
              >
                <button
                  aria-current={chat.id === current ? "true" : undefined}
                  className="min-h-11 min-w-0 flex-1 cursor-pointer truncate rounded-xl pl-3 text-left text-sm text-dusk transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-signal aria-[current]:text-white"
                  onClick={() => onOpen(chat.id)}
                >
                  {chat.title}
                </button>
                <button
                  aria-label={`Delete chat: ${chat.title}`}
                  className="min-h-11 shrink-0 cursor-pointer rounded-xl px-3 text-sm text-dusk transition-colors hover:text-alarm focus-visible:outline-2 focus-visible:outline-signal"
                  onClick={() => onDelete(chat.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
