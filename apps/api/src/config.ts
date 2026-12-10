import { z } from "zod";

// An empty line in .env ("KEY=") counts as not set.
const optional = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().optional(),
);

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z
    .url()
    .default("http://localhost:3000")
    // A "/" at the end would stop the browser from trusting us.
    .transform((address) => new URL(address).origin),
  SUPABASE_URL: optional,
  SUPABASE_PUBLISHABLE_KEY: optional,
  SUPABASE_SECRET_KEY: optional,
  GROQ_API_KEY: optional,
  GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
  GROQ_CHECK_MODEL: z.string().default("openai/gpt-oss-20b"),
});

export type Config = z.infer<typeof schema>;

const REQUIRED_IN_PRODUCTION = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "GROQ_API_KEY",
] as const;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = schema.parse(env);
  const missing = missingKeys(config);
  // Names only: values never reach the logs.
  if (config.NODE_ENV === "production" && missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }
  return config;
}

export function missingKeys(config: Config): string[] {
  return REQUIRED_IN_PRODUCTION.filter((key) => !config[key]);
}
