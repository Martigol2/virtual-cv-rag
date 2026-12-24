# Working notes for this repo

See [README.md](README.md) for architecture and setup. This file captures operational
lessons from maintaining the live chatbot that aren't obvious from the code alone.

## Deploy pattern

Fix → rebuild index (`npm run build:index`) if knowledge.md/knowledge_es.md changed →
test locally via curl → `npm run build` → commit → `git push` to `main` (Vercel
auto-deploys from `main`) → verify on the live site if the change was severe.

## NVIDIA API gotchas (chat model only — embeddings moved to Cohere, see below)

- **Models get silently retired.** NVIDIA can deprecate a hosted model (HTTP 410, with an
  end-of-life date in the error body) with no advance warning to this app. If the chat
  route starts erroring in production, check for a 410 first. Run `npm run list-models`
  to see what your key can currently use — models listed there can still 404 when
  actually invoked, so test candidates directly before committing to one.
- **Hosted models can also go "DEGRADED" (HTTP 400, "Function cannot be invoked")** —
  an NVIDIA-side infra problem distinct from retirement, reported on their developer
  forums as affecting other hosted models too (not fixable by retrying or switching API
  keys). On 2026-12-24 this took down **both** NVIDIA embedding models at once
  (nemotron-3.5-embed-1b and -8b) with no other embedding model in NVIDIA's entire
  current catalog to fall back to — confirmed by checking build.nvidia.com/explore/retrieval
  directly, not just this account's access. This is why embeddings moved to Cohere: a
  single provider's embedding lineup being this thin is a real production risk.
- Current chat model is set via `NVIDIA_CHAT_MODEL` in `.env.local` (not committed) and
  in Vercel's env vars (production + preview) — keep these in sync manually when it
  changes.

## Cohere embeddings (`src/lib/cohere.ts`, moved here 2026-12-24)

- Model: `embed-multilingual-v3.0` — chosen for strong EN/ES support (this app is
  bilingual) and a free trial key that doesn't expire (rate-limited, but fine for this
  site's traffic).
- `npm run build:index` batches at 90 texts per call — Cohere caps embed requests at 96
  texts.
- `COHERE_API_KEY` / `COHERE_EMBED_MODEL` live in `.env.local` (not committed) and must
  be added to Vercel's env vars (production + preview) too.
- The old NVIDIA embedding gotchas above (content-safety false-positives on benign text,
  e.g. a colon in "Big Data: Técnicas y Conceptos" tripping a 422; batch calls failing
  entirely if one chunk is rejected) were NVIDIA-specific — re-verify whether they still
  apply if anything in the knowledge base starts failing to embed on Cohere; don't
  assume the exact same trigger phrases apply.

## System prompt gotchas (`src/app/api/chat/route.ts`)

- **Model self-identity leakage.** Asked who built the chatbot, the underlying LLM wants
  to say "Nemotron" / "NVIDIA" from its own training, in both languages. Needed an
  explicit, forceful "CRITICAL IDENTITY OVERRIDE" rule — as the *first* rule in the
  prompt — with canned bilingual answers, to reliably override this. A weaker version
  worked in English but not Spanish.
- **Never state anything negative/diminishing about Felipe** that isn't explicitly in the
  context (no unsolicited "but/only/just/however" hedges). This is an explicit standing
  rule from Felipe, not a style preference — see the system prompt's dedicated rule.
- **Anti-repetition rule exists on purpose.** Without it, vague follow-ups ("tell me
  more", "dime más") cause the model to parrot its own previous answer verbatim instead
  of saying it has no more detail.

## Retrieval tuning (`src/lib/retrieve.ts` + route.ts)

- Dual-query pattern: a bare-question query (topK=4) and a history-folded query
  (topK=7), merged and deduped. The asymmetry is deliberate — a vague continuation like
  "tell me more" has broad overview chunks (bio, career goals) dominating the top of the
  ranking on the history query, which can crowd out specific chunks (e.g. a specific
  employer) at a shallow cutoff; the bare query alone on a content-free message like
  "dime mas" contributes little signal, so it only needs a shallow topK.
- "Pinned chunks" (e.g. current employment status) are always included regardless of
  similarity score, since they're asked about often and may not cosine-match well.

## Next.js security-advisory interrupt

`next dev` / `next build` may show a one-time security-advisory nudge that stops the
command — it's unrelated to the task at hand. Retry the same command per its own
embedded instructions. If a *new* advisory (different from ones already resolved by a
framework upgrade) keeps recurring, it's worth investigating rather than just retrying
forever.

## Where job-search context lives

Felipe's broader job-search background, CV-building rules, and content-framing rules
(e.g. never state anything negative about him) are tracked in Claude's persistent memory
for the related `CVs` project, not in this repo.
