# Chat with your documents

Sign up, upload your own documents, and ask questions in plain language. Every
answer shows where it came from. If the documents don't contain the answer, the
app says so.

> **Status: in progress.** The project setup is done. See [Progress](#progress)
> for what works today.

## How to run it

You need Node.js 22.13 or newer.

```bash
npm install
npm run setup
npm run dev
```

Open http://localhost:3000. The API runs on http://localhost:4000.

`npm run setup` asks for three values from a Supabase project (project URL,
publishable key, secret key), tests them, and writes `apps/api/.env` and
`apps/web/.env.local`. Both files stay out of Git. The app starts without them,
but login will need them once it is built.

`npm run check` runs the type checks, tests and production build.

## How it works

This is the planned design. Progress shows which parts exist.

```
UPLOAD  Next.js -> Express -> Supabase Storage -> background job
        -> read pages and tables -> chunks -> embeddings -> pgvector

ASK     Next.js -> Express -> search this user's latest documents only
        -> Groq answers from those chunks -> check the citations
        -> answer with sources, or "I couldn't find this"
```

| Part | Choice |
|---|---|
| Frontend | Next.js, Tailwind CSS, TypeScript |
| Backend | Express, TypeScript |
| Login, files, database, vectors | Supabase (Auth, Storage, Postgres, pgvector) |
| Reading PDFs | pdf.js, using text positions to rebuild table rows |
| Embeddings | Supabase `gte-small` |
| Answers | Groq `openai/gpt-oss-120b` |
| Hosting | Vercel (web), Render (API) |

## Progress

| What users asked for | How we plan to meet it | Status |
|---|---|---|
| A wrong answer is worse than no answer | Cite file, page and passage; refuse when evidence is weak | Not started |
| My documents are private | Row Level Security, and queries run as the signed-in user | Not started |
| No answers from the old version | Search the latest version only | Not started |
| Long PDFs full of tables | Background processing; table rows keep their headers | Not started |
| Documents written by other people | Document text is treated as data, never as instructions | Not started |
| Deleted means gone | Remove the file, chunks, embeddings and answers that quoted it | Not started |

Done so far: project setup, guided Supabase setup, health check, tests,
pre-commit secret check.

## Decisions and trade-offs

- **Supabase for everything stored.** One system for login, files and vectors
  means one place to enforce privacy and deletion. The cost is depending on one
  provider.
- **Groq's free plan for answers.** Its agreement doesn't allow training on our
  inputs without permission, and Zero Data Retention can be turned on. The cost
  is a low rate limit.
- **PDFs are read on our own server.** Groq's token limit is too low for long
  files. The cost is weaker table reading than a model that can see the page.
- **Two separate apps, not Next.js API routes.** The brief asks for Express, and
  it keeps secret keys out of the frontend project.

## What we chose not to build

- **Scanned PDFs (OCR).** Bad OCR produces wrong numbers, and a wrong answer is
  worse than none. The app will say the file has no readable text.
- **Teams and sharing.** Documents are private, and sharing adds risk there.

## Biggest risks

1. **Misread tables** can produce a wrong answer with a convincing citation.
2. **Prompt injection.** Instructions hidden in a document can be reduced, but
   not fully prevented.
3. **Rate limits.** The free Groq plan is shared by all users, so a few busy
   users can slow everyone down.
4. **Outside providers.** Document passages are sent to Groq to write answers.

## AI setup

- [`CLAUDE.md`](CLAUDE.md): the rules given to Claude
- [`docs/ai-log.md`](docs/ai-log.md): main prompts, and where the AI was wrong
