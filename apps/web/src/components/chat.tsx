"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnswerText } from "@/components/answer";
import { Button } from "@/components/button";
import { Spinner } from "@/components/progress";
import {
  askQuestion,
  deleteChat,
  getChat,
  type ChatSummary,
  type Message,
} from "@/lib/api";

const LONGEST = 1000;

export function Chat({
  token,
  slot,
  chats,
  onChatsChange,
  onNavigate,
  onAddDocuments,
}: {
  token: string;
  /** The place in the sidebar for past chats. */
  slot: HTMLElement | null;
  /** Past chats, or null while they load. */
  chats: ChatSummary[] | null;
  /** Loads the past chats again. */
  onChatsChange: () => Promise<void>;
  /** Closes the menu on a small screen. */
  onNavigate: () => void;
  onAddDocuments: () => void;
}) {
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
      await onChatsChange();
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
      void onChatsChange();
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
            onNew={() => {
              startNew();
              onNavigate();
            }}
            onOpen={(id) => {
              void open(id);
              onNavigate();
            }}
            onDelete={remove}
          />,
          slot,
        )}

      <main className="flex min-w-0 flex-1 flex-col px-4 sm:px-8">
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 py-8 sm:py-10">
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
          {asking && <Typing />}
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
          className="sticky bottom-0 mx-auto w-full max-w-4xl bg-linear-to-t from-night/90 from-40% to-transparent pt-6 pb-4 sm:pb-6"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <div className="flex items-end gap-2 rounded-3xl border border-edge bg-night/70 p-2 pl-5 backdrop-blur-md focus-within:border-signal focus-within:outline focus-within:outline-signal">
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
    <p className="max-w-[85%] self-end rounded-3xl rounded-br-lg border border-signal/45 bg-signal/25 px-5 py-3 break-words whitespace-pre-wrap shadow-lg shadow-black/30 backdrop-blur-md">
      {text}
    </p>
  );
}

/** Three dots, while the answer is being written and checked. */
function Typing() {
  return (
    <div
      role="status"
      className="glass flex w-fit items-center gap-1.5 rounded-3xl px-5 py-4"
    >
      <span className="sr-only">
        Reading your documents and checking the answer
      </span>
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          aria-hidden
          className="typing-dot size-2 rounded-full bg-chalk"
          style={{ animationDelay: `${dot * 0.16}s` }}
        />
      ))}
    </div>
  );
}

function PastChats({
  chats,
  current,
  onNew,
  onOpen,
  onDelete,
}: {
  chats: ChatSummary[] | null;
  current: string | null;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [shown, setShown] = useState(true);
  return (
    // New chat stays put; only the list of past chats scrolls.
    <div className="flex min-h-0 flex-1 flex-col px-1 pt-2 pb-1 lg:pt-1">
      <Button
        label="New chat"
        look="outline"
        className="min-h-11 w-full shrink-0 px-5"
        onClick={onNew}
      />
      {!chats && (
        <p
          role="status"
          className="mt-4 flex items-center gap-3 px-2 text-sm text-dusk"
        >
          <Spinner className="size-4" />
          Loading past chats
        </p>
      )}
      {chats && chats.length > 0 && (
        <>
          <button
            aria-expanded={shown}
            aria-controls="past-chats"
            className="mt-3 flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm font-semibold text-dusk transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-signal"
            onClick={() => setShown(!shown)}
          >
            <span
              aria-hidden
              className={`text-[0.6rem] transition-transform duration-200 ${shown ? "rotate-90" : ""}`}
            >
              ▶
            </span>
            Past chats ({chats.length})
          </button>
          <ul
            id="past-chats"
            hidden={!shown}
            className="-mr-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-2 [scrollbar-width:thin]"
          >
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
        </>
      )}
    </div>
  );
}
