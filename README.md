# Chat with your documents

Sign up, upload your own documents, and ask questions in plain language. Every
answer shows where it came from. If the documents don't contain the answer, the
app says so.

**Live: https://chat-with-docs-lilac.vercel.app**

The first visit after a quiet spell takes about a minute, while the free server
wakes up.

## How to run it

You need Node.js 22.13 or newer.

```bash
npm install
npm run setup
npm run setup:chat
npm run dev
```

Open http://localhost:3000. The API runs on http://localhost:4000.

`npm run setup` asks for three values from a Supabase project (project URL,
publishable key, secret key), tests them, and writes `apps/api/.env` and
`apps/web/.env.local`. Both files stay out of Git.

`npm run setup:chat` asks for a free Groq key from https://console.groq.com/keys
and tests it. Turn on Zero Data Retention in Groq's Data Controls first.

Then, in the Supabase dashboard:

1. **SQL Editor:** paste all of [`supabase/schema.sql`](supabase/schema.sql) and
   click **Run**. It is safe to run again.
2. **Authentication > Sign In / Providers > Email:** turn off **Confirm email**
   (the reason is under Decisions).

`npm run check` runs the type checks, tests and production build.

### Putting it online

1. **API on Render:** New > Blueprint, and pick this repo. `render.yaml` sets it
   up and asks for the keys.
2. **Web app on Vercel:** Add New > Project, pick this repo, and set the root
   directory to `apps/web`. Add the values in `apps/web/.env.example`, with
   `NEXT_PUBLIC_API_URL` set to the Render address.
3. **Back on Render:** set `WEB_ORIGIN` to the Vercel address.

On Render's free plan the API sleeps after 15 quiet minutes. The first visit
then takes about a minute.

## How it works

```
UPLOAD  Next.js -> Express -> Supabase Storage -> background job
        -> read pages and tables -> chunks -> embeddings -> pgvector

ASK     Next.js -> Express -> search this user's latest documents only
        -> Groq drafts sentences, each with a quote
        -> our code checks the quotes and numbers -> a second model checks them
        -> answer with sources, or "I couldn't find this"
```

| Part | Choice |
|---|---|
| Frontend | Next.js, Tailwind CSS, TypeScript |
| Backend | Express, TypeScript |
| Login, files, database, vectors | Supabase (Auth, Storage, Postgres, pgvector) |
| Reading files | pdf.js, using text positions to rebuild tables; mammoth for Word |
| Embeddings | `gte-small`, running inside the API |
| Answers | Groq `openai/gpt-oss-120b` |
| Hosting | Vercel (web), Render (API) |

## What users asked for

| They said | What the app does |
|---|---|
| A wrong answer is worse than no answer | Every sentence needs a quote that our code finds in the document, then a second check. Otherwise it is not shown |
| I need to see where each answer came from | Shows the file, page and exact words; opens the PDF page with those words highlighted |
| My documents are private | Row Level Security in the database, and searches run as the signed-in user |
| No answers from the old version | Only the latest version is searched, from the moment it is uploaded |
| Long PDFs full of tables | Read in the background; every piece of a table keeps its headers |
| Documents written by other people | Text that gives orders to an AI is removed in code before the AI sees it, and the person is warned; answers are plain text; files open in a separate process |
| Deleted means gone | Removes the file, its text, and every answer that quoted it; the open chat updates at once |

Also in the app: search, pages of five and "Delete all" for documents; rename
or delete past chats; and a voice assistant ("Hi Chat") that types the
question as it is spoken and reads the answer aloud.

173 automated tests cover this, including the privacy rules on a real Postgres.
The live site was also tested by hand with files made to trip it up. The tests
use a stand-in for the AI, so they don't measure how often it answers well.

## Decisions and trade-offs

- **Supabase for everything stored.** One system for login, files and vectors
  means one place to enforce privacy and deletion. The cost is depending on one
  provider.
- **Groq's free plan for answers.** Its agreement doesn't allow training on our
  inputs without permission, and Zero Data Retention can be turned on. The cost
  is a low rate limit.
- **PDFs are read on our own server.** Groq's token limit is too low for long
  files. The cost is weaker table reading than a model that can see the page.
- **The AI is not trusted to cite.** It must give a quote for every sentence. Our
  code looks for that quote in the document, checks that every number in the
  sentence is there too, and asks a second model whether the passage really
  supports it. A sentence that fails is dropped. The cost is slower answers, and
  sometimes refusing a question the documents do answer.
- **Passages that give orders to an AI are left out completely.** Telling the AI
  to ignore them was not enough: in live testing it repeated what they said. The
  cost is losing real facts in the same passage, and the person is told so.
- **No word-by-word streaming.** Streaming would show sentences before they are
  checked. The cost is a wait of a few seconds.
- **Follow-up questions use earlier questions, never earlier answers.** An
  earlier answer may come from a version that has been replaced. The cost is
  that a follow-up about something only the answer mentioned can miss.
- **Old chats keep answers from replaced versions, with a warning.** They are
  never used for new answers.
- **Browsers can read their own rows and write nothing.** All writes go through
  Express, so there is one place to check them. The cost is a little more
  backend code.
- **A new version replaces the old one as soon as it is uploaded,** before it
  has been read. For a minute the document gives no answers, which is better
  than giving old ones.
- **Deleting a document deletes the answers that quoted it.** Chat history loses
  some messages. Keeping them would keep the deleted text.
- **No vector index.** An approximate index filters by user after searching, so
  it can miss results. Scanning one person's chunks is exact. It will need
  revisiting when one person has very many documents.
- **The browser does not offer to make up or save the password.** Asked for
  by the owner, because the browser's pop-up covered the form. Where the browser
  allows, the password box is a text box with its letters hidden. The cost: a
  password manager won't fill it in, so people type it each time.
- **A voice assistant, using the browser's own speech services.** It needs
  no extra keys or servers. It is on by default, as the owner asked: the browser
  asks for the microphone first, and if that is refused, or the person says
  "turn off voice" or uses the switch, it stays off. It works like a smart
  speaker: the microphone stays open, but nothing is typed or sent until the
  person says "Hi Chat" or presses the mic button, which keeps talk in the room
  out of the chat. After each answer it takes a follow-up for 15 seconds
  without "Hi Chat". A question is sent after a one-second pause, because
  browsers mark words as final at any short breath. In India it listens for
  Indian English. The cost: in Chrome and Edge the audio goes to the browser
  maker's speech service, and a browser cannot tell voices apart. Firefox has
  no speech recognition, so voice is hidden there.
- **No email confirmation.** Supabase's built-in email service is too limited
  for public sign-ups, and testers would get stuck. Before a real launch, add an
  email provider and turn confirmation on.
- **A 3D sign-up page, an opening logo animation and moving smoke behind the
  signed-in pages.** They give a strong first impression. The cost is a larger
  download and some graphics work, so the 3D and smoke code loads after the page,
  the smoke draws at half resolution and pauses in a hidden tab, and everything
  works without them. People who ask their device for less motion get still
  versions.
- **Files are opened in a separate process** with limited memory and time, and
  without our API keys. A hostile or broken file can crash that process, but not
  the app. The cost is about a second more per file.
- **Search embeddings run on our own server,** so documents aren't sent anywhere
  for that step. The cost is memory, a 35 MB download on first use, and weaker
  search in languages other than English.
- **Passages never cross a page,** so a citation's page is always right. The
  cost is that a sentence split over two pages is stored in two halves.
- **Tables are rebuilt from where the text sits on the page.** It is free and
  never invents numbers. Unusual layouts, such as tables inside tables, can
  still be misread.
- **Two separate apps, not Next.js API routes.** The brief asks for Express, and
  it keeps secret keys out of the frontend project.

## What we chose not to build

- **Scanned PDFs (OCR).** Bad OCR produces wrong numbers, and a wrong answer is
  worse than none. The app says which files or pages it could not read.
- **Questions about a whole document,** such as "summarise this". Each answer
  uses the seven best passages, which is right for finding facts but not for
  summaries.
- **Teams and sharing.** Documents are private, and sharing adds risk there.

- **Password reset.** It needs the email provider mentioned above.

## Biggest risks

1. **Misread tables** can produce a wrong answer with a convincing citation.
2. **Prompt injection.** Our filter catches the usual wording in English, and a
   second model looks for the rest, but new wording can get past both. A
   document can also simply state something false, in text too faint to see,
   and the app will quote it.
3. **Rate limits.** The free Groq plan is shared by all users, so a few busy
   users can slow everyone down.
4. **Outside providers.** Document passages are sent to Groq to write answers.
   Zero Data Retention is turned on there. With voice on, Chrome and Edge send
   the microphone audio to their own speech services.
5. **Voice in a noisy room.** A browser cannot tell voices apart, so after
   "Hi Chat" someone nearby can be typed into the question.

## AI setup

- [`CLAUDE.md`](CLAUDE.md): the rules given to Claude
- [`docs/ai-log.md`](docs/ai-log.md): main prompts, and where the AI was wrong
