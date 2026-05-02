# NextFlow

A pixel-perfect Galaxy.ai-style visual workflow builder for LLM workflows —
built on Next.js 15 (App Router) + React Flow + Trigger.dev v3 + Google Gemini.

The architectural choices behind every part of this codebase are documented in
[`design-decisions.md`](./design-decisions.md). The slice-by-slice build plan
that produced it is in [`IMPLEMENTATION-PLAN.md`](./IMPLEMENTATION-PLAN.md). The
original spec is in [`TASK.md`](./TASK.md).

---

## Tech stack

| Concern | Choice |
| --- | --- |
| Framework | Next.js 15 (App Router) + React 19, TypeScript strict |
| DB | PostgreSQL on Neon, Prisma 6 |
| Auth | Clerk (`@clerk/nextjs`) |
| Canvas | React Flow 12 (`@xyflow/react`) |
| State | Zustand 5 + zundo (canvas + run + toast stores) |
| Background jobs | Trigger.dev v3 (`@trigger.dev/sdk` + `react-hooks`) |
| Image upload | Transloadit (direct-from-browser, signed Assemblies) |
| Crop output | Vercel Blob |
| LLM | Google Gemini (`@google/generative-ai`) |
| Validation | Zod |
| Styling | Tailwind CSS v4 |

---

## Required external accounts

Before running the app you'll need to provision:

1. **Neon Postgres** — copy a `DATABASE_URL` (with `?sslmode=require`)
2. **Clerk** — create an application; copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   and `CLERK_SECRET_KEY`
3. **Trigger.dev Cloud** — create a project; copy `TRIGGER_PROJECT_REF` and a
   dev `TRIGGER_SECRET_KEY`
4. **Vercel Blob** — `BLOB_READ_WRITE_TOKEN` from the Vercel dashboard
5. **Transloadit** — `TRANSLOADIT_AUTH_KEY`, `TRANSLOADIT_AUTH_SECRET`, and an
   Assembly template id (`TRANSLOADIT_TEMPLATE_ID`) configured to take an image
   upload and return a CDN URL (jpg/jpeg/png/webp/gif)
6. **Google AI Studio** — `GOOGLE_GENERATIVE_AI_API_KEY` with Gemini 1.5/3.x
   access

Copy `.env.example` to `.env.local` and fill in every value.

---

## Local development

```bash
# 1. install deps (corepack pins pnpm@10)
corepack enable && corepack prepare pnpm@latest --activate
pnpm install

# 2. apply migrations to your Neon database
pnpm prisma migrate deploy

# 3. start the Next.js dev server
pnpm dev

# 4. in a SECOND terminal, start the Trigger.dev dev daemon so workers register
pnpm trigger:dev
```

Open <http://localhost:3000>; you'll be redirected to Clerk's sign-in. After
signing up, the dashboard auto-seeds the canonical sample workflow.

---

## What's where

```
prisma/
├── schema.prisma                      ← Workflow / NodeState / Run / NodeExecution
└── migrations/
    ├── <ts>_init/migration.sql        ← initial schema
    └── <ts>_run_lock_partial_unique_index/migration.sql
                                       ← partial unique index enforcing the run lock

trigger/                               ← Trigger.dev tasks (the self-driving DAG)
├── orchestrator.ts                    ← short-lived orchestrator
├── crop-image.ts                      ← FFmpeg + 30s wait + Vercel Blob
├── gemini.ts                          ← inline-base64 vision + token streaming
├── streams.ts                         ← `STREAM_KEYS.geminiResponse`
└── lib/
    ├── dispatch.ts                    ← shared epilogue + finalizeRunIfTerminal
    ├── input-resolution.ts            ← live / cached / manual provenance
    ├── node-execution.ts              ← atomic claim + success/fail/skip writes
    ├── local-nodes.ts                 ← RI inline + Response inline
    ├── pat.ts                         ← Public Access Token minter
    ├── dag.ts                         ← computeInitialReady / dependents
    └── task-ids.ts                    ← stable string keys (avoids cycles)

src/
├── app/
│   ├── layout.tsx                     ← ClerkProvider + LinkedInBeacon + Toaster
│   ├── (authenticated)/
│   │   └── workflows/
│   │       ├── page.tsx               ← dashboard (RSC) + auto-seed sample
│   │       └── [id]/page.tsx          ← canvas (RSC) + CanvasShell
│   ├── sign-in/[[...sign-in]]/page.tsx
│   ├── sign-up/[[...sign-up]]/page.tsx
│   └── api/
│       ├── workflows/                 ← GET/POST list/create + [id] CRUD + import/export
│       ├── runs/                      ← POST create + [id] detail + [id]/cancel
│       └── uploads/transloadit-signature/route.ts
├── components/
│   ├── canvas/                        ← React Flow chrome + 4 custom node types
│   │   ├── CanvasShell.tsx            ← controlled-mode bridge to Zustand
│   │   ├── nodes/                     ← Request-Inputs, Crop, Gemini, Response
│   │   ├── picker/                    ← bottom-center "+" picker
│   │   ├── history/                   ← right-side sidebar + per-node tree
│   │   ├── RunSubscriber.tsx          ← Realtime → liveNodeStates adapter
│   │   └── GeminiStreamWatcher.tsx    ← per-Gemini token stream
│   └── dashboard/                     ← list, row, kebab, empty state
├── lib/
│   ├── store/
│   │   ├── canvas-store.ts            ← nodes/edges/viewport + zundo undo
│   │   ├── run-store.ts               ← liveNodeStates + accessToken
│   │   └── toast-store.ts
│   ├── hooks/
│   │   ├── use-canvas-autosave.ts     ← 500ms debounce + beforeunload keepalive
│   │   ├── use-canvas-keyboard.ts     ← Ctrl+Z / Ctrl+Shift+Z
│   │   ├── use-recent-storage.ts      ← per-user picker LRU in localStorage
│   │   └── use-run-controls.ts        ← Run / Cancel API client
│   ├── schemas/                       ← Zod for workflow, run, export
│   ├── transloadit.ts                 ← server-side HMAC-SHA384 Assembly signing
│   ├── uploads.ts                     ← client-side direct-to-Transloadit upload
│   ├── workflow-remap.ts              ← export/import nested ID remap (§11d)
│   ├── connection-validator.ts        ← isValidConnection logic
│   ├── handle-registry.ts             ← per-node handle types + multi flags
│   └── run-preflight.ts               ← MISSING_UPSTREAM_OUTPUT validation
└── middleware.ts                      ← Clerk createRouteMatcher + auth.protect
```

---

## Deployment (Vercel + Trigger.dev)

1. Push the repo to GitHub.
2. Create a Vercel project pointing at the repo.
3. In Vercel project settings, add every server-side env var listed above PLUS
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and
   `NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL`.
4. Run `pnpm prisma migrate deploy` against the production Neon database (e.g.
   from a one-off Vercel build hook or locally with the prod `DATABASE_URL`).
5. Run `npx trigger.dev@latest deploy` with the prod `TRIGGER_SECRET_KEY` to
   register orchestrator + workers in the production Trigger.dev environment.
6. The Vercel deployment URL is the live demo.

---

## Verification matrix (TASK.md deliverables)

Walk the deployed URL through each of these to confirm acceptance:

- [ ] Sign-up redirects to dashboard; sample workflow auto-seeded
- [ ] Open sample → 7 nodes laid out with color-coded edges
- [ ] Click Run → Crop #1, Crop #2, Gemini #1 pulse simultaneously
- [ ] Gemini #2 starts the moment Gemini #1 finishes (Crops still running)
- [ ] Final Gemini's tokens stream into the inline response area
- [ ] Response node captures the final marketing post
- [ ] Force a failure → red border on failed node; gray-out on skipped descendants
- [ ] Cancel mid-run → glow stops, run finalizes as `failed (CANCELLED)`
- [ ] Click Run twice quickly → 409 toast "A run is already in progress"
- [ ] Per-node Run pill on Gemini #2 → only that node pulses; finishes in ~4s
- [ ] Multi-select Crop #1 + Final Gemini → "Run Selected (2)" runs both
- [ ] Export the sample → import the JSON → identical layout reproduces
- [ ] `[NextFlow] Candidate LinkedIn:` log fires on `/sign-in`, `/workflows`,
      `/workflows/<id>`
