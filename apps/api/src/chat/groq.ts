// Talks to Groq, the service that writes the answers.
import { z } from "zod";
import type { Config } from "../config.js";
import { HttpError } from "../errors.js";

const ADDRESS = "https://api.groq.com/openai/v1/chat/completions";
const TIME_LIMIT = 45_000;
/** Waits this long, at most, for a free moment before giving up. */
const PATIENCE = 12_000;

export type Ask = <T extends z.ZodType>(request: {
  model: "answer" | "check";
  system: string;
  user: string;
  /** The exact shape the reply must have. */
  reply: T;
}) => Promise<z.infer<T>>;

const completion = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .min(1),
});

const busy = (seconds: number) =>
  new HttpError(
    429,
    seconds > 90
      ? "The free question limit has been reached for now. Try again later."
      : `Too many questions at once. Try again in ${Math.ceil(seconds)} seconds.`,
  );

export function createAsk(
  config: Config,
  send: typeof fetch = fetch,
  wait = (ms: number) => new Promise((done) => setTimeout(done, ms)),
): Ask {
  return async ({ model, system, user, reply }) => {
    if (!config.GROQ_API_KEY)
      throw new HttpError(
        503,
        "Chat isn't set up yet. Run npm run setup:chat, then start the app again.",
      );
    const { $schema: _, ...schema } = z.toJSONSchema(reply);

    for (let attempt = 1; ; attempt++) {
      let res: Response;
      try {
        res = await send(ADDRESS, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.GROQ_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model:
              model === "answer" ? config.GROQ_MODEL : config.GROQ_CHECK_MODEL,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: "reply", strict: true, schema },
            },
            reasoning_effort: "low",
            include_reasoning: false,
            temperature: 0.5,
            max_completion_tokens: 2000,
          }),
          signal: AbortSignal.timeout(TIME_LIMIT),
        });
      } catch {
        throw new HttpError(
          503,
          "The answer service can't be reached. Try again.",
        );
      }

      if (res.status === 429) {
        const seconds = Number(res.headers.get("retry-after")) || 20;
        if (attempt > 2 || seconds * 1000 > PATIENCE) throw busy(seconds);
        await wait(seconds * 1000);
        continue;
      }
      if (res.status === 401)
        throw new HttpError(
          503,
          "The Groq key was refused. Run npm run setup:chat to add a new one.",
        );
      if (res.ok) {
        const body = completion.safeParse(await res.json().catch(() => null));
        const content = body.data?.choices[0]?.message.content ?? "";
        try {
          return reply.parse(JSON.parse(content));
        } catch {
          // A malformed reply: ask once more below.
        }
      }
      if (attempt >= 2) {
        // The code only: the full error could contain document text.
        console.error(`Groq gave no usable reply (status ${res.status})`);
        throw new HttpError(
          503,
          "The answer service isn't working right now. Try again.",
        );
      }
    }
  };
}
