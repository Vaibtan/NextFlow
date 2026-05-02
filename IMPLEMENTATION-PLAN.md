# NextFlow — Implementation Plan

Build checklist for **NextFlow**, derived from `design-decisions.md` and `TASK.md`.

The work is broken into **vertical slices** that each ship incremental, demo-able
end-to-end value (tracer-bullet style — never months of horizontal layers before the
first runnable demo). Each slice has:

- **Goal** — what's working after the slice ships.
- **Demo loop** — how to manually verify it works (the slice's exit criteria).
- **Checkbox tasks** — granular work items.

Slices are mostly sequential; parallelizable lanes are noted at the bottom.

> **Conventions used throughout** (apply to every slice):
> - All API request bodies validated with Zod.
> - All API errors use the uniform `{ error: { code, message, details? } }` envelope.
> - All workflow/run handlers verify `auth().userId` ownership before any DB op.
> - Strict TypeScript — no `any` leaks.
> - Server actions for form submissions; route handlers for client `fetch`.
> - Multi-row DB writes (Run + NodeExecution creation, Prisma-only seed inserts) wrapped in transactions; external Clerk metadata updates cannot be part of those DB transactions.
> - The slice's "Demo loop" is the manual test plan — no automated test suite is in scope for the trial.

---

## 🔧 Pre-flight (one-time setup, before Slice 0)

Accounts and credentials provisioned outside the codebase. Have these ready before Slice 0.

- [ ] Vercel account + project linked to a Git repo
- [ ] Neon Postgres database created; `DATABASE_URL` ready (with `?sslmode=require`)
- [ ] Clerk application created; `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` ready
- [ ] Trigger.dev Cloud account; project created; **dev** + **prod** `TRIGGER_SECRET_KEY`s ready
- [ ] Vercel Blob token: `BLOB_READ_WRITE_TOKEN`
- [ ] Transloadit account; `TRANSLOADIT_AUTH_KEY` + `TRANSLOADIT_AUTH_SECRET`; one Assembly template id for image upload (jpg/jpeg/png/webp/gif → return CDN URL)
- [ ] Google AI Studio API key: `GOOGLE_GENERATIVE_AI_API_KEY` (Gemini 3.1 Pro enabled)

---

## Slice 0 — Repo & tooling foundation

**Goal:** repo compiles and the dev server boots a hello-world page; tsc + lint pass clean.

**Demo loop:** `pnpm dev` boots; visit `localhost:3000` and see a page; `pnpm typecheck && pnpm lint` are green.

- [ ] `pnpm create next-app@latest` — Next.js (App Router), TypeScript, Tailwind, ESLint, `src/` dir
- [ ] `tsconfig.json` — `"strict": true`, `"noUncheckedIndexedAccess": true`
- [ ] Prettier configured; format-on-save in editor
- [ ] Install runtime deps:
  - `@clerk/nextjs`
  - `@xyflow/react`
  - `zustand`, `zundo`
  - `zod`
  - `lucide-react`
  - `@google/generative-ai`
  - `@vercel/blob`
  - `@uppy/core`, `@uppy/transloadit`, `@uppy/react`
  - `@trigger.dev/sdk`, `@trigger.dev/react-hooks`
  - `@trigger.dev/build`, `trigger.dev` (dev)
  - `prisma` (dev), `@prisma/client`
  - `fluent-ffmpeg`, `@types/fluent-ffmpeg`
  - `@paralleldrive/cuid2`
- [ ] `pnpm prisma init` → `provider = "postgresql"`, `DATABASE_URL` from env
- [ ] Define all 4 models (`Workflow`, `NodeState`, `Run`, `NodeExecution`) per `design-decisions.md` §4 — including `@@unique([runId, nodeId])` on `NodeExecution` (atomic-claim key)
- [ ] `pnpm prisma migrate dev --name init` (against Neon)
- [ ] **Add raw-SQL follow-on migration** `prisma migrate dev --create-only --name run_lock_partial_unique_index` — edit the generated `migration.sql` to: `CREATE UNIQUE INDEX "run_one_running_per_workflow" ON "Run" ("workflowId") WHERE status = 'running';`. Then `prisma migrate dev` to apply. (This is the §1 / §7b run lock.)
- [ ] `lib/db.ts` — singleton Prisma client with dev-mode `globalThis` cache; helper to map Postgres unique-violation `23505` on `Run` to a domain `RUN_ALREADY_IN_FLIGHT` error
- [ ] `.env.example` listing every env var (server + `NEXT_PUBLIC_*`); `.env.local` for development
- [ ] `middleware.ts` with **`clerkMiddleware` + `createRouteMatcher` + explicit `auth.protect()`** (per design-decisions.md §11f) — `clerkMiddleware()` alone protects nothing by default; the public matcher covers `/sign-in(.*)`, `/sign-up(.*)`, `/api/webhooks(.*)`, and `auth.protect()` runs on everything else
- [ ] `<ClerkProvider>` wrapping the root `<html>` in `app/layout.tsx`
- [ ] `trigger.config.ts` — project ref, runtime "node", logLevel
- [ ] `trigger/hello.ts` placeholder task to verify dev daemon
- [ ] `pnpm dlx trigger.dev@latest dev` launches and registers the placeholder

---

## Slice 1 — Auth pages + empty dashboard

**Goal:** unauthenticated traffic redirects to `/sign-in`; signed-in user lands on a dashboard showing the empty state. LinkedIn beacon fires on each of the three pages.

**Demo loop:** open `/`, redirected to `/sign-in`; sign up; redirected to `/workflows`; see empty state ("Create your first workflow"); open the browser console — three `[NextFlow] Candidate LinkedIn: …` logs across the navigation flow.

- [ ] `app/sign-in/[[...sign-in]]/page.tsx` — embedded `<SignIn />`
- [ ] `app/sign-up/[[...sign-up]]/page.tsx` — embedded `<SignUp />`
- [ ] `app/page.tsx` — RSC redirects to `/workflows` (or `/sign-in` if unauth, via Clerk middleware)
- [ ] `components/LinkedInBeacon.tsx` — `usePathname()` dep + per-pathname `useRef` guard; reads `NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL`
- [ ] Mount `<LinkedInBeacon />` in root `app/layout.tsx`
- [ ] `.env.local`: `NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL=https://www.linkedin.com/in/vaibtan11/`
- [ ] `app/(authenticated)/layout.tsx` — left sidebar (logo + "Workflows" nav + `<UserButton />` at bottom)
- [ ] `app/(authenticated)/workflows/page.tsx` (RSC) — fetch user's workflows; if zero → empty state
- [ ] `components/dashboard/EmptyState.tsx` — illustration placeholder + "Create your first workflow" + "Try the Sample" buttons (handlers stubbed for Slice 2/3)
- [ ] Tailwind theme tokens: purple accent (Galaxy.ai-style), neutral grays
- [ ] Verify: redirect flow + LinkedIn beacon logs (use the React 18 strict-mode dev double-invoke as a test of the ref guard)

---

## Slice 2 — Workflow CRUD + dashboard list + blank canvas shell

**Goal:** user can create, list, rename, and delete workflows. Creating opens a canvas page with Request-Inputs + Response pre-placed on a dot-grid background — not yet styled, just the right two nodes in the right rough positions.

**Demo loop:** click "+ Create new workflow" → redirected to `/workflows/<id>` → see two default React Flow nodes labeled "Request-Inputs" and "Response" on a dot-grid canvas; back to dashboard; rename inline (Enter saves, Esc cancels); delete via kebab → row removed.

- [ ] `lib/blank-workflow.ts` — `buildBlankWorkflow()` returns `{ nodes: [RI, Response], edges: [], viewport: { x:0, y:0, zoom:1 } }`
- [ ] `lib/schemas/workflow.ts` — Zod schemas (`CreateWorkflowInput`, `PatchWorkflowInput`)
- [ ] `lib/api-error.ts` — uniform `{ error: { code, message, details? } }` helper + status code constants
- [ ] `app/api/workflows/route.ts` — `GET` (list with `isRunning` join) + `POST` (create from blank)
- [ ] `app/api/workflows/[id]/route.ts` — `GET` (read with nodeStates), `PATCH` (rename + autosave), `DELETE` (cascading)
- [ ] `components/dashboard/WorkflowList.tsx` — list of rows
- [ ] `components/dashboard/WorkflowRow.tsx` — name + relative timestamp + status pill placeholder + kebab menu
- [ ] `components/dashboard/CreateWorkflowButton.tsx` — server action → `POST /api/workflows` → redirect
- [ ] `components/InlineRename.tsx` — controlled input, Enter/blur saves, Esc cancels (will be reused on canvas)
- [ ] `components/dashboard/DeleteConfirmDialog.tsx`
- [ ] Window-focus refresh: client component with `useEffect` listening to `focus` → `router.refresh()`
- [ ] `app/(authenticated)/workflows/[id]/page.tsx` (RSC) — fetch workflow + nodeStates, pass to client canvas
- [ ] `components/canvas/CanvasShell.tsx` — bare `<ReactFlow>` with `<Background variant="dots" />`, `<Controls />`, `<MiniMap />`, default node rendering (custom node types come in Slice 4)
- [ ] Verify full CRUD loop + initial canvas render

---

## Slice 3 — Sample workflow seeding

**Goal:** brand-new sign-up auto-seeds the sample workflow on first dashboard visit; reviewer instantly sees the canonical demo. Empty-state "Try the Sample" button creates a fresh sample on demand.

**Demo loop:** sign up as a new user → land on dashboard → see the sample workflow row → click → land on canvas with the 7-node layout (still default node styling for now). Delete the workflow, click "Try the Sample" on the empty state → sample reappears.

- [ ] `lib/sample-workflow.ts` — `buildSampleWorkflow()` returning the 7-node payload (positions measured against `ref_image_1.png` at impl time)
- [ ] `lib/server-actions/seed.ts`:
  - [ ] `createSampleWorkflow(userId)` — un-gated; creates the row
  - [ ] `seedSampleWorkflowOnce(userId)` — gated wrapper; checks `publicMetadata.hasSeenSeed`; runs `createSampleWorkflow` first, then updates Clerk metadata; document/handle the non-atomic cross-system failure modes from `design-decisions.md` §8
- [ ] Dashboard RSC: call `seedSampleWorkflowOnce` before listing
- [ ] Empty-state "Try the Sample" button → server action → `createSampleWorkflow`
- [ ] Verify: new user → sample auto-appears; deleting it doesn't auto-recreate; "Try the Sample" works

---

## Slice 4 — Custom node types + handle system + connection validation

**Goal:** all four node types render with correct visual structure (header, input rows, output rows, handles). Edges are color-coded by source handle type. Connection validation works (type matching + DAG cycle prevention).

**Demo loop:** open the seeded sample workflow → all 7 nodes render with proper headers, input rows, color-coded handle dots; edges are color-coded; try connecting an image output to a text input — rejected with no edge created; try creating a cycle — rejected.

- [ ] `lib/handle-types.ts` — `HandleType` union (`text` | `image` | `video` | `audio` | `file` | `result`) + edge color map + helper `colorForType(type)`
- [ ] `components/canvas/HandleDot.tsx` — wraps React Flow `<Handle>` with colored dot
- [ ] `components/canvas/NodeShell.tsx` — outer card, drop shadow, hover state, glow ring CSS class (gated on `isExecuting` for Slice 8)
- [ ] `components/canvas/NodeHeader.tsx` — title + info icon + per-node Run pill (stubbed) + "..." menu (Delete; hidden on RI/Response)
- [ ] `components/canvas/InputRow.tsx` — left handle + label + manual control + per-row "+" + **manual control greyed-out as soon as ANY connection lands** (per TASK.md line 58 — applies uniformly to single-connection AND multi-connection inputs; the `multi:true` flag only governs how many connections are allowed, not whether manual entry coexists)
- [ ] `components/canvas/OutputRow.tsx` — right handle + label + optional preview block
- [ ] `components/canvas/nodes/RequestInputsNode.tsx` — dynamic field rows, "+" to add field (popover: name + text/image type), per-field rename/delete; image_field shows uploaded thumbnail (URL hooked up in Slice 6)
- [ ] `components/canvas/nodes/CropImageNode.tsx` — Image input + 4 number inputs (X%, Y%, W%, H%, defaults 0/0/100/100) + Output preview
- [ ] `components/canvas/nodes/GeminiNode.tsx` — **model selector** in header (per TASK.md line 26): a `<select>` listing `Gemini 3.1 Pro` (only enabled) + `Gemini 1.5 Pro`, `Gemini 2.0 Flash`, etc. as disabled "Coming soon" entries (mirrors the picker pattern from §10c). Body: Prompt / System Prompt / Image (Vision, `multi:true`) / Video / Audio / File inputs + collapsible Settings + inline streamed Response area
- [ ] `components/canvas/nodes/ResponseNode.tsx` — single `result` input + final-result preview area
- [ ] Register node types via React Flow `nodeTypes` prop on `<ReactFlow>`
- [ ] `lib/dag.ts` — `wouldCreateCycle(source, target, edges)` DFS helper
- [ ] `isValidConnection`:
  - Type match (with Response.`result` accepting any source)
  - Multi rule (`data.multi: true` allows N edges; `multi: false` is single-source)
  - No cycles
- [ ] `components/canvas/AnimatedEdge.tsx` — custom edge: `animated: true`, type-color stroke, special-case green for edges into Response, purple-pulse overlay when on active execution path (live wiring in Slice 8)
- [ ] Register `edgeTypes` on `<ReactFlow>`
- [ ] Verify: sample workflow renders correctly; type-mismatched / cyclic drags rejected

---

## Slice 5 — Picker + node creation + autosave + undo/redo

**Goal:** user can add nodes from the bottom picker, drag them around, connect them, and edits persist via autosave. Ctrl+Z works for structural ops.

**Demo loop:** open a blank workflow; click the bottom-center "+" → picker opens with category tabs; pick Crop Image, place it; pick Gemini 3.1 Pro; connect RI.text_field → Gemini.Prompt; refresh page → state persists exactly; Ctrl+Z removes the last edge; Ctrl+Shift+Z restores it; verify "coming-soon" picker items show disabled tooltip.

- [ ] `lib/node-registry.ts` — `NODE_REGISTRY` array of `{ id, label, category, icon, status: "available" | "coming-soon" }` covering Crop Image + Gemini 3.1 Pro (available) and a few placeholders (coming-soon) per Recent / Image / Video / Audio / Others tabs
- [ ] `components/canvas/picker/Picker.tsx` — popover with search input + category tabs
- [ ] `components/canvas/picker/NodeTile.tsx` — disabled-with-tooltip rendering for `coming-soon`
- [ ] Recent tab: `localStorage` key `nextflow:recent:<userId>`, capped at 6 entries (LRU)
- [ ] `components/canvas/BottomBar.tsx` — floating bottom-center: "+" opens picker; sticky-note button (disabled, "Coming soon" tooltip)
- [ ] Picker selection → insert new node (cuid id) at the click anchor; closes picker
- [ ] `useCanvasStore` (Zustand) — `nodes`, `edges`, `viewport`, `dirty`, `saveStatus` ("idle" | "saving" | "saved" | "error")
- [ ] `useTemporalStore` from `zundo` middleware — `partialize({ nodes, edges })`
- [ ] Drag coalescing via `handleSet` — one history entry per drag (pre-drag snapshot only)
- [ ] Field-typing pause/resume on textarea focus/blur (so character-level edits don't pollute the undo stack)
- [ ] Autosave hook — 500ms debounce on incremental changes; immediate on terminal events (drag end, edge create/delete, node create/delete, field add/delete/rename)
- [ ] `beforeunload` flush via `fetch('/api/workflows/:id', { method: 'PATCH', keepalive: true, headers: {'content-type':'application/json'}, body: JSON.stringify(state) })` — `keepalive: true` is the modern equivalent of `navigator.sendBeacon` and supports PATCH (sendBeacon is POST-only)
- [ ] Toolbar status indicator: idle / saving / saved / error pill; failed save shows toast + retries on next change
- [ ] Keyboard shortcuts: Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y, Delete/Backspace
- [ ] Delete handler exempts Request-Inputs and Response (filter the deletion target list)
- [ ] All shortcuts disabled when canvas is locked (state flag from Slice 8)
- [ ] Verify full editing loop; verify refresh persistence; verify undo/redo for structural ops only (typing inside a textarea does NOT create canvas-undo entries)

---

## Slice 6 — Transloadit upload flow

**Goal:** user can upload an image to Request-Inputs' `image_field`; the image lands directly on Transloadit's CDN; thumbnail renders inline; URL persists in the field value.

**Demo loop:** open the sample workflow → click upload control on RI's `image_field` → file picker → pick a JPG → progress indicator → thumbnail appears → refresh page → still there.

- [ ] `app/api/uploads/transloadit-signature/route.ts` — Clerk-authed; signs Assembly with template id + auth params + expires; returns `{ params, signature }`
- [ ] `lib/transloadit.ts` — server-side signing helper (HMAC-SHA384)
- [ ] `components/canvas/ImageUploadField.tsx` — Uppy with `@uppy/transloadit` plugin, or raw `fetch` to `https://api2.transloadit.com/assemblies` with signed params
- [ ] On upload completion → write CDN URL to field `value` via Zustand action → autosave fires
- [ ] Thumbnail rendering on RI's image_field row (sourced from field `value`)
- [ ] Verify: bytes never traverse our server (check Network tab); URL persists; thumbnail shown after refresh

---

## Slice 7 — Trigger.dev tasks (self-driving DAG, no client wiring yet)

**Goal:** the three tasks (`executeWorkflow`, `executeCropImage`, `executeGemini`) work in isolation. Verify with manual triggers from a temp script before wiring up the API in Slice 8.

**Demo loop:** trigger `executeWorkflow` from a local script with a hardcoded payload pointing at the seeded sample workflow → observe in Trigger.dev dashboard: orchestrator returns quickly after triggering the initial-ready set → both Crops and Gemini #1 fire concurrently → Gemini #2 fires the moment Gemini #1's epilogue runs (without waiting for Crops) → Final Gemini fires after the last of Crop #1, Crop #2, Gemini #2 completes → some terminal task wins the `finalizeRunIfTerminal` race and marks `Run.status="success"` → DB rows reflect the run.

> Architecture per `design-decisions.md` §1: short-lived orchestrator + worker epilogues that atomically claim and dispatch dependents. **No `triggerAndWait` anywhere** (would conflict with Trigger.dev's parallel-wait caveat).

- [ ] `trigger/lib/node-execution.ts` — helpers keyed by `(runId, nodeId)` (the `@@unique` from §4): `startExecution`, `succeedExecution`, `failExecution`, `skipExecution`, `cancelExecution`
- [ ] `trigger/lib/input-resolution.ts` — for a node, gathers inputs from: completed in-scope siblings' `NodeExecution.output` + out-of-scope `NodeState.lastOutput` + manual values; attaches provenance per field
- [ ] `trigger/lib/dag.ts` — server-side helpers: parse workflow nodes/edges; **`computeInitialReady`** (targeted nodes whose deps are all satisfied right now); **`findDependents(nodeId)`**; **`allDepsTerminallySucceeded(nodeId, runId)`**
- [ ] `trigger/lib/dispatch.ts` — the **shared epilogue helper** `dispatchReadyDependents(workflowId, runId, completedNodeId, outcome)`:
  - On success: for each dependent, if `allDepsTerminallySucceeded` → atomic claim (`UPDATE NodeExecution SET status='running' WHERE runId=$1 AND nodeId=$2 AND status='pending' RETURNING id`) → dispatch worker via `.trigger()` (or, for local-only Response, finalize inline + publish `metadata.localNodes.<responseId>`)
  - On failure: cascade `skipped` to dependents recursively (atomic UPDATE, only one task wins each row)
  - After dispatch loop: call `finalizeRunIfTerminal(runId)` — atomic `UPDATE Run … WHERE status='running' AND NOT EXISTS (pending|running NodeExecution)` — winner writes terminal `Run.status` (success/partial/failed)
- [ ] `trigger/lib/pat.ts` — Public Access Token minter scoped to `read:runs:tags=run:<runId>` (used by Slice 8's `POST /api/runs`)
- [ ] `trigger/streams.ts` — define `geminiResponseStream = streams.define<string>({ id: "gemini-response" })` for Gemini token streaming
- [ ] `trigger/lib/local-nodes.ts` — `resolveRequestInputsInline(runId, riNode)` (writes its NodeExecution row + publishes `metadata.localNodes.<id>`); `captureResponseInline(runId, responseNodeId, upstreamOutput)` (called from a worker's epilogue)
- [ ] `trigger/crop-image.ts` — `executeCropImage` worker:
  - `retry: { maxAttempts: 2 }`, queue concurrency 5
  - `run`: `metadata.set("status","running")` → fetch input URL → `fluent-ffmpeg` crop → `@vercel/blob` `put()` → `metadata.set("output", { url })` → `await wait.for({ seconds: 30 })` → write success NodeExecution row → `metadata.set("status","success")` → call `dispatchReadyDependents(...)`
  - Error handling: do **not** swallow retryable errors. Before the final attempt, rethrow so Trigger.dev retries. On the terminal failed attempt, call `metadata.set("status","failed")` + `metadata.set("error", serializedError)`, mark NodeExecution failed, run the failure epilogue/skip cascade, finalize if terminal, then rethrow so the Trigger run is `FAILED`.
  - `onCancel`: mark NodeExecution `failed` with `error.code="CANCELLED"`
- [ ] `trigger/gemini.ts` — `executeGemini` worker:
  - `retry: { maxAttempts: 1 }`, queue concurrency 3
  - For each Image (Vision) connection: fetch URL → buffer → base64 → `inlineData` part
  - Build `contents` from prompt + system prompt + parts
  - `model.generateContentStream()` → append/pipe chunks to `geminiResponseStream` using Trigger.dev's current streams API; no `metadata.stream()`
  - On completion: `metadata.set("output", { text })` → write success NodeExecution row → `metadata.set("status","success")` → call `dispatchReadyDependents(...)`
  - Error handling: same retry/final-attempt rule as Crop (Gemini has `maxAttempts: 1`, so most failures are immediately terminal)
  - `onCancel` hook
- [ ] `trigger/orchestrator.ts` — `executeWorkflow` task (**short-lived**, no waits):
  - `retry: { maxAttempts: 1 }`, unlimited concurrency
  - Resolve `Request-Inputs` inline if it's targeted (write success row + `metadata.localNodes.<id>`)
  - Defensive graph/cache assertion only. User-facing `MISSING_UPSTREAM_OUTPUT` validation happens synchronously in `POST /api/runs` before the Run is created; if this assertion fails, mark the Run failed as an unexpected consistency error.
  - Compute initial-ready set; for each, atomic claim + `.trigger()` the right worker (tagged `["run:<runId>", "node:<nodeId>"]`)
  - Return immediately. The DAG drives itself from here.
- [ ] `scripts/test-trigger.ts` — local script that creates a Run row + targeted NodeExecution rows for the seeded sample workflow, then triggers `executeWorkflow`; reads back final Run state via the DB
- [ ] Verify: all three tasks visible in Trigger.dev dashboard; orchestrator returns within ~1 s; child runs fire concurrently; parallelism + dependency ordering observable in the dashboard timeline; `Run.status` ends as `success`

---

## Slice 8 — Run API + Realtime client + first end-to-end full run

**Goal:** click Run on the sample workflow → watch parallel pulsating glow → Gemini text streams in real time → final result lands on the Response node. This is the **trial's headline demo**.

**Demo loop:** open the seeded sample workflow → upload a product image to RI → click Run (top toolbar) → Crop #1, Crop #2, and Gemini #1 all glow simultaneously → Gemini #2 starts pulsing the instant Gemini #1's epilogue runs (Crops still running) → Crops finish at ~30s each → Final Gemini starts → its response text streams in token-by-token → Response node shows the final result. Click Run again mid-run → **409 returned because a run is already in flight**; click Cancel → all glow stops, run status flips to "failed (cancelled)".

- [ ] `lib/schemas/run.ts` — Zod schemas
- [ ] `app/api/runs/route.ts` — `POST`:
  1. Validate request body, load workflow + nodeStates, verify ownership, compute targeted set.
  2. Synchronous preflight: every targeted node's required inputs must be manual, in-scope-live, or cached. On miss, return 422 `MISSING_UPSTREAM_OUTPUT` before creating a Run or firing Trigger.dev.
  3. Transaction: `INSERT` Run row with `status="running"` (Postgres partial unique index from Slice 0 enforces the lock — if another running Run exists for this workflow, the INSERT fails with SQLSTATE `23505`, which the route catches and returns as 409 with the in-flight Run's id); `INSERT` NodeExecution rows with `status="pending"` for **only the targeted nodes** (per `design-decisions.md` §1 — out-of-scope deps come from `NodeState.lastOutput`, not pre-created rows).
  4. `executeWorkflow.trigger({ runId, scope }, { tags: ["run:<runId>", "orchestrator"] })` → write the returned Trigger run id to `Run.triggerRunId`.
  5. Mint PAT scoped to `read:runs:tags=run:<runId>` (covers orchestrator + all worker child runs since they share the tag).
  6. Return `{ runId, accessToken, orchestratorTriggerRunId }`.
- [ ] `app/api/runs/[id]/cancel/route.ts` — `POST`: verify ownership; list active workers via `runs.list({ tag: ["run:<runId>"], status: ["PENDING_VERSION", "QUEUED", "DEQUEUED", "EXECUTING", "WAITING"] })`; cancel each; SQL sweep of remaining `pending`/`running` NodeExecution rows → `failed`/`CANCELLED`; finalize Run row with `status="failed"` and `error={ code: "CANCELLED" }` (per `design-decisions.md` §11b)
- [ ] `useRunStore` (Zustand) — `currentRunId`, `accessToken`, `orchestratorTriggerRunId`, `liveNodeStates: Record<nodeId, { status, output, streamedText, durationMs, error }>`, `isRunActive`
- [ ] `<TriggerAuthContext.Provider>` wrapping the canvas with the PAT
- [ ] `useRealtimeRunsWithTag("run:<runId>")` adapter — receives orchestrator + all worker runs in one stream (all share the `run:<runId>` tag); for each entry, map `node:<nodeId>` tag → `liveNodeStates[nodeId]`; ALSO union every entry's `metadata.localNodes.*` into `liveNodeStates` (covers RI from orchestrator + Response from whichever worker finalized it)
- [ ] `useRealtimeStream(geminiResponseStream, geminiChildRunId, { accessToken })` for each Gemini node → accumulates streamed parts into `liveNodeStates[id].streamedText`
- [ ] CSS pulsating-glow keyframe; `<NodeShell>` toggles class when `metadata.status === "running"` or the Trigger run is active (`PENDING_VERSION` / `QUEUED` / `DEQUEUED` / `EXECUTING` / `WAITING`), so Crop still glows during the 30s `wait.for`
- [ ] Crop Image output preview reads `liveNodeStates[id].output?.url` while running, falls back to `NodeState.lastOutput?.url` after
- [ ] Gemini node's inline response area renders `streamedText` accumulator (or `output.text` after completion)
- [ ] Response node final-result preview wired the same way
- [ ] Edge running-state highlight: each edge checks if either endpoint has `liveNodeStates[id].status === "running"` → applies the purple overlay
- [ ] Top toolbar Run button → `POST /api/runs` with `scope: { type: "full" }`
- [ ] Run button swaps to red **Cancel** button when `isRunActive` → click calls `/cancel`
- [ ] Canvas-lock state flag → disables drag, picker, per-node Run, undo/redo when active
- [ ] Run-lock progress bar (thin purple bar, top edge of viewport) — animates while `Run.status === "running"`
- [ ] Verify the full demo loop above; confirm `[NextFlow] Candidate LinkedIn:` log still fires on canvas page

---

## Slice 9 — Selective execution (single + multi-select)

**Goal:** per-node Run executes that one node using cached upstream values. Multi-select runs a subset. **Out-of-scope upstreams are NEVER auto-executed** — they must be cached, manually entered, or in-scope-live, otherwise the run fails fast with `MISSING_UPSTREAM_OUTPUT` (per `design-decisions.md` §1, §2; matches TASK.md line 138 "execute only the targeted nodes").

**Demo loop:** with the sample already run once → click Gemini #2's per-node Run pill → only Gemini #2 pulses; uses Gemini #1's cached output; finishes in ~4s. Multi-select Crop #1 + Final Gemini → click toolbar Run (now showing "Run Selected (2)") → Crop #1 runs live; Final Gemini stays `pending` until Crop #1 finishes, then dispatches with Crop #2 + Gemini #2 read from cache. Click per-node Run on a node whose required upstream has never run → 422 toast: "Required upstream missing — run upstream first".

- [ ] Wire per-node Run pill in `<NodeHeader>` → `POST /api/runs` with `scope: { type: "single", nodeIds: [thisId] }`
- [ ] React Flow selection events → maintain `selectedNodeIds` in `useCanvasStore`
- [ ] Top toolbar Run button changes label / `scope.type` based on selection: "Run" (full) → "Run Selected (N)" (partial)
- [ ] Server: in `POST /api/runs` and inside the orchestrator, the targeted set = exactly the nodes named in `scope.nodeIds` (or all nodes for `scope.type === "full"`). **Do not** auto-include uncached ancestors.
- [ ] Server: `POST /api/runs` preflight consumes `NodeState.lastOutput` for out-of-scope deps; surfaces `MISSING_UPSTREAM_OUTPUT` 422 immediately if any required input is neither manual nor cached nor in-scope-live. The orchestrator only performs a defensive assertion after the Run exists.
- [ ] Server: `dispatchReadyDependents` from Slice 7 — when checking "all deps satisfied" for an in-scope dependent, treat out-of-scope deps as satisfied iff `NodeState.lastOutput` exists for them (already-validated upstream)
- [ ] Client: 422 → toast "Required upstream missing — run upstream nodes first" (with the failing field name)
- [ ] Verify: provenance in `NodeExecution.inputs` correctly labels each input as `"live" | "cached" | "manual"`; verify a single-node run leaves all *non-targeted* nodes' `liveNodeStates` untouched (no glow on Crops when running just Gemini #2)

---

## Slice 10 — History sidebar

**Goal:** runs appear in the right sidebar with badges, timestamps, and scope labels; clicking expands to per-node breakdown with status icons, durations, and errors.

**Demo loop:** after several runs of the sample workflow, click the history icon in the top toolbar → right sidebar opens → see runs newest-first with green/red/yellow badges and scope labels ("Full Workflow" / "Single (Gemini #2)" / "Partial (3 nodes)"); click a row → expands to indented per-node tree showing status, duration, and short output excerpt; live runs append to the top during execution.

- [ ] `app/api/workflows/[id]/runs/route.ts` — cursor-paginated `GET` (50 per page), ordered by `startedAt desc`
- [ ] `app/api/runs/[id]/route.ts` — `GET` with full `executions` array (lazy-loaded on row expand)
- [ ] `lib/format-scope.ts` — `formatScope(scope, nodeNamesById)` → string
- [ ] `components/canvas/HistorySidebar.tsx` — slide-in right sidebar, list, "Load more" button
- [ ] `components/canvas/HistoryRow.tsx` — collapsed view: badge + `formatDate` + scope label + duration
- [ ] `components/canvas/HistoryRowExpanded.tsx` — per-node breakdown: indented rows with subtle CSS `border-left` tree guide, status icon (✅/❌/⏭/⏳), duration, output excerpt, error chip
- [ ] Live runs append to top via existing `useRealtimeRunsWithTag` subscription (or a workflow-scoped variant if needed)
- [ ] Top toolbar history icon toggles sidebar
- [ ] Verify: history loads correctly; live row updates in real time as a run progresses; a partial run shows yellow with red-marked inner failed nodes

---

## Slice 11 — Failure paths + cancellation polish

**Goal:** all failure modes work as designed. The skip-descendants-only cascade is observable; cancel is clean; concurrent-run rejection is visible.

**Demo loop:** force a Gemini failure (temporary `throw` inside the task or invalid model name) → run sample → that Gemini node turns red, downstream nodes go gray ("Skipped — upstream failed") via the worker's epilogue cascade, sibling Crops still complete, Run.status = `partial` (yellow badge). Cancel a Crop mid-30s-wait → cancellation API enumerates in-flight workers and cancels each, all relevant rows mark `CANCELLED`, canvas unlocks once Run finalizes. Open two tabs of the same workflow, run from both → second tab gets 409 from the partial-unique-index violation with helpful toast.

- [ ] Verify skip-descendants-only cascade by introducing a temporary failure; confirm worker epilogue propagates `UPSTREAM_FAILED` to dependents; confirm parent + descendant statuses
- [ ] Verify `MISSING_UPSTREAM_OUTPUT` 422 → toast renders with the missing field name (returned synchronously from `POST /api/runs` before any worker is triggered)
- [ ] Verify cancel flow: API enumerates `runs.list({ tag: ["run:<id>"], status: ["PENDING_VERSION","QUEUED","DEQUEUED","EXECUTING","WAITING"] })` and cancels each; SQL sweep marks remaining `pending`/`running` NodeExecutions as `failed`/`CANCELLED`; Run row finalized to `status="failed"` with `error.code="CANCELLED"`
- [ ] Verify canvas unlocks correctly post-cancel (state cleanup driven by Run terminal status)
- [ ] Verify 409 conflict response on a second concurrent Run via the partial-unique-index violation → client shows toast: "A run is already in progress (#…)" (server returns the in-flight Run id)
- [ ] Failed/skipped node visual styling: red border + ✗ icon for failed; gray-out + ⏭ for skipped
- [ ] Toast component (if not already in place) — small library or hand-rolled

---

## Slice 12 — Export / Import

**Goal:** user can export a workflow as JSON and import it back as a fresh workflow with regenerated IDs. Layout + edges + field configs preserved exactly; a re-imported workflow runs identically.

**Demo loop:** export the sample workflow → download `workflow.json`; on dashboard, click Import → file picker → pick the JSON → new workflow appears in the list; open it → identical layout to the original; run it → produces equivalent output.

- [ ] `app/api/workflows/[id]/export/route.ts` — `GET`: returns `{ schemaVersion: "1", workflow: { name, nodes, edges, viewport } }` (no NodeState, no runs, no userId); sets `Content-Disposition` for download
- [ ] `lib/schemas/workflow-export.ts` — Zod schema for exported shape
- [ ] `app/api/workflows/import/route.ts` — `POST`: Zod validate → build `nodeIdMap: Record<oldNodeId, newNodeId>` (fresh cuid per node) → for each `Request-Inputs` node, build a per-node `fieldIdMap: Record<oldFieldId, newFieldId>` and rewrite `node.data.fields[].id` → remap edges using BOTH maps (`edge.sourceHandle` for an RI source goes through that node's `fieldIdMap`; other handles are static and pass through) → fresh edge ids → create new workflow row owned by `auth().userId` → return `{ id }` (per `design-decisions.md` §11d nested-map flow)
- [ ] Top-bar (or kebab) Export action on canvas → triggers download
- [ ] Dashboard "Import" button (or kebab on dashboard) → file picker → POSTs to `/api/workflows/import` → redirect to new workflow
- [ ] Verify: roundtrip works; sample runs identically after import

---

## Slice 13 — Visual polish + reference parity

**Goal:** dashboard, canvas, picker, history sidebar visually approximate the reference screenshots. Galaxy.ai-feel.

**Demo loop:** screenshot side-by-side with `ref_image_2.png` — node card shadows, edge palette, top bar layout, picker tabs, history rows should be visually close. Hover/active states feel polished.

- [ ] Pixel-pass on top bar — sidebar toggle, back arrow, workflow name pill, cost indicator pills (`Est 0.00 M` / `Bal 0.00 M`), Run/Cancel button, history icon
- [ ] Pixel-pass on node cards — drop shadow, border-radius, header padding, divider line, output preview frame
- [ ] Pixel-pass on edge palette — exact orange/blue/green colors matching `ref_image_2.png`; smooth Bezier curves; running-state purple overlay subtle
- [ ] Pixel-pass on picker — tabs, search input, item rows, hover states, "Coming soon" tooltip
- [ ] Pixel-pass on history sidebar — width, badges, row spacing, expand chevron, tree guide
- [ ] Pixel-pass on dashboard rows — name typography, timestamp color, kebab placement
- [ ] Empty state SVG illustration (simple, on-brand)
- [ ] Status pill styling (amber, rounded-full, slim)
- [ ] MiniMap node coloring keyed by run state
- [ ] Smooth transitions on canvas-lock, picker open/close, sidebar slide-in
- [ ] Loading skeletons where data fetches

---

## Slice 14 — Deployment + final QA

**Goal:** trial deployed on Vercel, end-to-end functional under prod conditions. Final acceptance pass against TASK.md's deliverables checklist.

**Demo loop:** deployed URL → sign up as a fresh user → see seeded sample → upload a product image → click Run → watch parallel execution → final marketing post lands on Response node. All console logs, all checkboxes in TASK.md verified.

- [ ] Vercel project: connect Git repo
- [ ] Set all server-side env vars in Vercel: `DATABASE_URL`, `CLERK_SECRET_KEY`, `TRIGGER_SECRET_KEY`, `BLOB_READ_WRITE_TOKEN`, `TRANSLOADIT_AUTH_KEY`, `TRANSLOADIT_AUTH_SECRET`, `TRANSLOADIT_TEMPLATE_ID`, `GOOGLE_GENERATIVE_AI_API_KEY`
- [ ] Set client-side env vars in Vercel: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL`, `NEXT_PUBLIC_TRIGGER_PUBLIC_API_KEY` (if used)
- [ ] `npx trigger.dev@latest deploy` with prod `TRIGGER_SECRET_KEY`
- [ ] Verify: signed-in user gets seeded sample on first visit
- [ ] Verify: full sample workflow run produces final marketing post
- [ ] Verify: Crop #1, Crop #2, Gemini #1 pulsate concurrently
- [ ] Verify: Gemini #2 starts the instant Gemini #1 finishes (Crops still running)
- [ ] Verify: a forced failure produces partial run status with red on failed + gray on skipped
- [ ] Verify: cancel mid-run cleans up Run + NodeExecution rows correctly
- [ ] Verify: per-node Run uses cached upstream (Gemini #2 alone runs in seconds)
- [ ] Verify: multi-select Run respects scope
- [ ] Verify: export → import roundtrip preserves layout, edges, field values, system prompts
- [ ] Verify: LinkedIn beacon log fires on each of `/sign-in`, `/workflows`, `/workflows/<id>` initial renders
- [ ] Verify: TypeScript strict mode (`pnpm typecheck`) passes; no `any` leaks
- [ ] Verify: every TASK.md `🧪 Deliverables` checkbox is materially satisfied
- [ ] (Optional) README with local-setup steps and env var list

---

## Parallelization notes (if multiple engineers)

These lanes can run concurrently after Slice 3 ships:

- **Lane A — canvas/UX:** Slice 4 → 5 → 6
- **Lane B — execution backend:** Slice 7

Both lanes converge at Slice 8. After Slice 8, Slices 9 / 10 / 11 / 12 can each be worked in parallel. Slice 13 (polish) is best done in passes interleaved with Slices 9–12. Slice 14 is the final sequential gate.

For a single engineer, the lane structure still helps: when blocked or context-fatigued on the UI lane, switch to the backend lane (or vice versa).

---

## "Done" definition

NextFlow ships when:

1. All checkboxes in Slices 0–14 are checked.
2. Slice 14's demo loop succeeds end-to-end on the deployed Vercel URL.
3. All 20 deliverables in TASK.md's `🧪 Deliverables` section are materially satisfied.
4. The deployed app's three pages (`/sign-in`, `/workflows`, `/workflows/<id>`) each emit the `[NextFlow] Candidate LinkedIn: https://www.linkedin.com/in/vaibtan11/` console log on first navigation.
