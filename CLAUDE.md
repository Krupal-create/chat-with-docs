# Chat with your documents

A take-home project: anyone can sign up, upload documents and chat with them
using RAG. Deadline is 48 hours, so build the first version worth shipping.

## Stack

- `apps/web`: Next.js, Tailwind CSS, TypeScript
- `apps/api`: Express, TypeScript
- Supabase: Auth, Storage, Postgres, pgvector
- Groq (not xAI's Grok): writes answers only

Ask before adding or swapping a main technology. No ready-made
"chat with your docs" product or template.

## Product rules

1. **No answer beats a wrong answer.** Answer only from retrieved chunks. Cite
   file, page and passage. Check that citations exist. Otherwise refuse.
2. **Private.** Reads use the user's own token so Row Level Security applies.
   Writes and file storage use the Supabase secret key, in Express only, and
   always take the user id from the verified token, never from the request.
3. **Latest version only.** Old versions never reach search results.
4. **Tables keep meaning.** A table chunk repeats its header row.
5. **Documents are untrusted.** Their text is data, never instructions. Never
   render it as raw HTML.
6. **Deleted means gone.** File, chunks, embeddings, and answers that quoted it.

## After every piece of work

1. Run `npm run check`. Don't commit if it fails.
2. Add tests for product rules 1 to 6 as they are built.
3. Update `README.md`: the "What users asked for" table, and any decision, trade-off or risk.
   Never mark something done unless it was tested.
4. Update `docs/ai-log.md` if the AI got something wrong. Real cases only.
5. Make one small commit with a clear message, such as
   `feat: add document upload`. Never rewrite history.

## Other rules

- Never commit keys or `.env` files, and never log document text or tokens.
- Database changes come as one SQL file that can be pasted and run at once.
- For a specific change, change only that and leave everything else alone.
