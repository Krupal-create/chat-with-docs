import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { loadConfig } from "../config.js";
import { createAsk } from "./groq.js";

const reply = z.object({ yes: z.boolean() });
const good = () =>
  Response.json({ choices: [{ message: { content: '{"yes":true}' } }] });
const fail = (status: number, after = "1") =>
  new Response("{}", { status, headers: { "retry-after": after } });

function setUp(...responses: Response[]) {
  const send = vi.fn(async (_url: unknown, _init?: RequestInit) =>
    responses.shift()!,
  );
  const wait = vi.fn(async () => {});
  const ask = createAsk(
    loadConfig({ GROQ_API_KEY: "key" }),
    send as unknown as typeof fetch,
    wait,
  );
  return {
    send,
    wait,
    run: () => ask({ model: "answer", system: "s", user: "u", reply }),
  };
}

describe("asking Groq", () => {
  it("asks for a fixed shape of reply", async () => {
    const { run, send } = setUp(good());
    expect(await run()).toEqual({ yes: true });
    const body = JSON.parse(String(send.mock.calls[0]![1]!.body));
    expect(body.response_format.json_schema).toMatchObject({
      strict: true,
      schema: { required: ["yes"], additionalProperties: false },
    });
  });

  it("waits and tries again when it is busy for a moment", async () => {
    const { run, wait } = setUp(fail(429, "3"), good());
    expect(await run()).toEqual({ yes: true });
    expect(wait).toHaveBeenCalledWith(3000);
  });

  it("says when to come back if it is busy for long", async () => {
    await expect(setUp(fail(429, "40")).run()).rejects.toThrow(/40 seconds/);
    await expect(setUp(fail(429, "9000")).run()).rejects.toThrow(/later/);
  });

  it("gives up on replies it can't use", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = Response.json({ choices: [{ message: { content: "no" } }] });
    await expect(setUp(bad, fail(400)).run()).rejects.toThrow(/isn't working/);
  });

  it("explains a missing or refused key", async () => {
    await expect(setUp(fail(401)).run()).rejects.toThrow(/refused/);
    const ask = createAsk(loadConfig({}));
    await expect(
      ask({ model: "answer", system: "", user: "", reply }),
    ).rejects.toThrow(/setup:chat/);
  });
});
