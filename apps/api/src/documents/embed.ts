// Turns text into numbers that capture its meaning, for searching. The model
// runs on our own server, so documents aren't sent anywhere for this step.
import path from "node:path";
import { fileURLToPath } from "node:url";

// Must match vector(384) in supabase/schema.sql.
export const DIMENSIONS = 384;
const MODEL = "Supabase/gte-small";

type Model = (
  texts: string[],
  options: { pooling: "mean"; normalize: true },
) => Promise<{ tolist(): number[][] }>;

let loading: Promise<Model> | undefined;

async function load(): Promise<Model> {
  const { pipeline, env } = await import("@huggingface/transformers");
  // Downloaded once (about 35 MB), then kept here.
  env.cacheDir = fileURLToPath(
    new URL(`..${path.posix.sep}..${path.posix.sep}.models/`, import.meta.url),
  );
  return (await pipeline("feature-extraction", MODEL, {
    dtype: "q8",
  })) as unknown as Model;
}

export async function embed(texts: string[]): Promise<number[][]> {
  loading ??= load();
  let model: Model;
  try {
    model = await loading;
  } catch (error) {
    loading = undefined; // try the download again next time
    throw new Error("The search model could not be loaded", { cause: error });
  }
  const output = await model(texts, { pooling: "mean", normalize: true });
  const vectors = output.tolist();
  if (vectors.some((vector) => vector.length !== DIMENSIONS))
    throw new Error("The search model gave the wrong kind of result");
  return vectors;
}
