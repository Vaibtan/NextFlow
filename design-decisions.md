# NextFlow — Design Decisions

Architectural decisions for **NextFlow**, a pixel-perfect Galaxy.ai-style LLM workflow builder
(React Flow + Trigger.dev + Google Gemini, deployed on Vercel).

Each section records the decision, the options considered, the choice, and the reasoning —
so a future reader can understand *why* each path was taken, not just *what* was picked.

---

## 1. Execution orchestration topology

**Decision:** **Self-driving DAG** — a short-lived orchestrator task triggers the
initial-ready set of workers via non-blocking `.trigger()`; each worker, in its
epilogue, atomically claims and triggers any dependents whose deps have just become
satisfied. No task ever holds parallel `triggerAndWait` calls, and there is no
batch-level barrier — a finished node fans out to its dependents the instant its
epilogue runs.

### Why not recursive `triggerAndWait`

We initially considered a long-lived orchestrator using recursive memoized
`triggerAndWait` for DAG fanout (so parallel siblings would share an await point on a
common parent's promise). Trigger.dev's current wait model is explicit that a single task
instance shouldn't hold multiple `triggerAndWait` calls in parallel — the freeze-and-
resume model serializes a parent's wait state, so concurrent waits don't deliver the
intended parallelism and risk subtle deadlocks. Our requirement that "first-to-finish
proceeds without blocking on siblings" structurally needs parallel waits, so this
pattern is a non-starter. The self-driving DAG sidesteps it entirely: no task waits for
another task. The only Trigger wait in the system is Crop Image's single mandatory
`wait.for({ seconds: 30 })`, which is not performed in parallel with another wait inside
the same task.

### Options considered

- **A. Self-driving DAG.** Short-lived orchestrator + each worker dispatches its own
  dependents. Concurrency-safe via atomic `NodeExecution` row claims and a partial
  unique index on `Run`.
- **B. Single orchestrator with recursive `triggerAndWait`.** Conflicts with Trigger.dev's
  freeze-and-resume parallelism caveat (see above).
- **C. Per-node tasks orchestrated from the Next.js API route.** Server-side
  `Promise.all` loop. Non-starter on Vercel API route duration limits — a single Crop
  Image is 30+ s.
- **D. Client-driven orchestration.** Loses execution state on tab close; multi-tab
  races.

### Choice — A

Only A simultaneously satisfies (i) "parallel siblings pulsate simultaneously" — every
ready sibling is `.trigger()`ed in the same epilogue loop and runs concurrently on
Trigger.dev's pool; (ii) "first-to-finish proceeds without blocking" — each worker's
epilogue triggers its dependents synchronously on completion, no sibling barrier; (iii)
Vercel serverless — orchestrator is short-lived; (iv) tab-close survival —
orchestration lives entirely on Trigger.dev workers. And it works with Trigger.dev's
current wait model with no parallelism caveats.

### Implementation contract

**`POST /api/runs`:**

1. Load the workflow + `NodeState` rows, verify ownership, validate the requested
   scope, and compute the **targeted set**:
   - Full run → every node in the workflow.
   - Single / partial run → exactly `scope.nodeIds`; never auto-include ancestors.
2. Run a synchronous **preflight input validation** in the API route. For every targeted
   node, each required input must be manually entered, fed by another in-scope targeted
   node, or covered by cached `NodeState.lastOutput`. Any miss returns 422
   `MISSING_UPSTREAM_OUTPUT` immediately; no `Run` row is created and no Trigger.dev
   task is fired. This is a validation failure, not a persisted execution.
3. Single DB transaction:
   - `INSERT` the `Run` row with `status="running"`. The partial unique index on
     `Run(workflowId) WHERE status='running'` (see §4) makes this the **lock** — a
     parallel attempt fails with a unique-constraint violation, which the route
     translates to 409.
   - `INSERT` `NodeExecution` rows with `status="pending"` for **only the scope's
     targeted nodes** — *not* their transitive ancestors. The cache/manual/in-scope
     dependency contract was already validated in step 2.
4. Trigger `executeWorkflow` with `tags: ["run:<runId>", "orchestrator"]`. Write the
   returned Trigger run id back to `Run.triggerRunId`.
5. Mint a Public Access Token scoped to the `run:<runId>` tag (covers orchestrator +
   all worker child runs).
6. Return `{ runId, accessToken, orchestratorTriggerRunId }` to the client.

**`executeWorkflow` (orchestrator) — short-lived, no waits:**

- Loads Run + scope + workflow nodes/edges.
- If `Request-Inputs` is in the targeted set: resolves field values inline, writes its
  `NodeExecution` row to `success`, publishes `metadata.set("localNodes.<id>", { … })`
  for live UI.
- Trusts the API-route preflight for user-facing validation. It may defensively assert
  the graph/cache contract before dispatching, but a failure here is treated as an
  unexpected run failure (`Run.status="failed"`), not a synchronous 422 response.
- Computes the **initial-ready set**: targeted nodes whose deps are all satisfied
  *right now* (RI just resolved + cached upstream). For each, atomically claim its
  `NodeExecution` row and `.trigger()` the matching worker task with
  `tags: ["run:<runId>", "node:<nodeId>"]`.
- Returns. The DAG drives itself from here.

**Workers (`executeCropImage`, `executeGemini`):**

- Read inputs from the payload (orchestrator/dispatcher embeds resolved input values
  when triggering).
- Do their work (with intermediate `metadata.set` and Trigger.dev streams per §3).
- Write their `NodeExecution` row to `success` with `output`, OR on the terminal failed
  attempt to `failed` with `error`.
- Call the shared **epilogue helper** `dispatchReadyDependents(workflowId, runId,
  completedNodeId, completionStatus)`:
  - For each dependent of `completedNodeId` in `workflow.edges`:
    - **If this task succeeded** AND all of dependent's deps are now in a terminal
      success state: atomically claim the dependent's row
      (`UPDATE NodeExecution SET status='running' WHERE runId=$1 AND nodeId=$2 AND
      status='pending' RETURNING id`) — only one task wins this race. Winner triggers
      the right worker task. **Special case:** if the dependent is the local-only
      `Response` node, the winning task captures the upstream's output as Response's
      `NodeExecution` output inline, writes the row to `success`, and publishes
      `metadata.set("localNodes.<responseId>", { … })` to its own metadata for live UI.
    - **If this task failed**: atomically mark the dependent's row as `skipped` with
      `error.code="UPSTREAM_FAILED"`; recursively cascade to the dependent's own
      dependents.
  - After processing all dependents, call `finalizeRunIfTerminal(runId)`:
    `UPDATE Run SET status=<computed>, finishedAt=NOW(), durationMs=<computed>
    WHERE id=$1 AND status='running' AND NOT EXISTS (SELECT 1 FROM "NodeExecution"
    WHERE runId=$1 AND status IN ('pending','running'))`. Whichever task wins this
    `NOT EXISTS` race writes the terminal `Run.status` (`success` / `partial` /
    `failed` per §7a). Loser tasks no-op.

**Cancellation (`POST /api/runs/:id/cancel`)** — see §11b for the full flow; the key
difference from the prior design is that there is no long-lived orchestrator to cancel,
so the server enumerates worker child runs by the `run:<runId>` tag and cancels each
individually, then runs a sweep that marks any still-`pending`/`running`
`NodeExecution` rows as `failed` with `CANCELLED` and finalizes the Run.

### Atomicity primitives

- **Run lock:** Postgres partial unique index `Run(workflowId) WHERE status='running'`
  (see §4). The DB enforces "at most one running run per workflow" — no application-
  level check-then-insert race.
- **Dependent claim:** `UPDATE NodeExecution … WHERE … AND status='pending' RETURNING
  id` — Postgres serializes; only one task wins.
- **Run finalization:** `UPDATE Run … WHERE … AND NOT EXISTS …` — only the task that
  observes a terminal DAG wins.

### Why this satisfies the parallelism requirement

- *"Independent nodes trigger concurrently"*: orchestrator triggers all initial-ready
  nodes in one synchronous loop of `.trigger()` calls (non-blocking).
- *"A finished node fans out to its dependents immediately"*: the epilogue triggers
  dependents in the same task instance that just finished — no waiting on siblings, no
  scheduler tick, no batch barrier.
- Each Trigger.dev task instance only ever calls non-blocking `.trigger()` (never
  `triggerAndWait`), so Trigger.dev's parallel-wait caveat doesn't apply anywhere.

---

## 2. Selective execution input contract

**Decision:** Cached upstream outputs. `NodeState.lastOutput` (JSONB) is the source of
truth for inputs that come from upstream nodes outside the current run scope.

### Options considered

- **A. Cached upstream outputs.** Each node's last successful output persisted; selective
  runs read from cache for out-of-scope deps + manual values for unconnected inputs.
- **B. Recursive upstream re-execution.** Single-node run = run that node + transitively
  re-run every ancestor.
- **C. Manual-only.** Single-node run uses ONLY manually-entered values; ignores
  connections entirely.

### Choice — A

Galaxy.ai's per-node Run button behaves this way — node cards show "No output yet"
placeholders that get populated and persist visibly across runs. Option B turns "rerun
this one Gemini" into a 2+ minute job (unacceptable for an iterative-tweak UX). Option C
loses the value of connections during selective runs.

**Implementation contract:**

- `NodeState.lastOutput` is JSONB, written by the child task on success.
- Multi-select run: for selected nodes, recompute. For deps inside the selection, await
  live output. For deps outside the selection, read `lastOutput`.
- Full run: `lastOutput` is irrelevant; we walk the whole DAG.
- Each `NodeExecution.inputs` row snapshots inputs with provenance per field:
  `{ source: "live" | "cached" | "manual" }` — so the history view shows whether a value
  came from live execution, prior cache, or manual entry.
- Required-input-missing → the `POST /api/runs` API preflight returns 422
  `MISSING_UPSTREAM_OUTPUT` before creating a `Run` row or firing any Trigger.dev task.

---

## 3. Realtime contract — how the canvas stays live

**Decision:** Tagged run subscriptions via `useRealtimeRunsWithTag` for status/metadata,
plus Trigger.dev defined streams for token-level Gemini streaming.

### Options considered

- **α. Subscribe to the orchestrator's metadata only.** Orchestrator writes a per-node
  status map to its own metadata.
- **β. Tagged subscription to task runs.** Every task in a workflow run shares
  `run:<runId>`; workers additionally carry `node:<nodeId>`. Client subscribes to all
  runs for the workflow run via the shared tag.
- **γ. Server-pushed SSE from `/api/runs/:id/events`.** Custom event bus.

### Choice — β

Option α serializes every child write through the parent's metadata document — contention,
races under fanout, ugly Gemini token streams. Option γ reinvents what Trigger.dev
Realtime already provides on Electric SQL and adds an extra hop. β is the canonical,
contention-free pattern.

**Implementation contract:**

- Every task in a run shares the tag `run:<runId>`. The orchestrator carries
  `["run:<runId>", "orchestrator"]`; each worker child run carries
  `["run:<runId>", "node:<nodeId>"]`. A single tag-based subscription covers the
  orchestrator AND all workers.
- `POST /api/runs` mints a Trigger.dev Public Access Token scoped to the `run:<runId>`
  tag (using Clerk-derived `userId` to confirm run ownership) and returns
  `{ runId, accessToken, orchestratorTriggerRunId }`. PAT TTL ≈ 1h.
- Client wraps the canvas in `<TriggerAuthContext.Provider accessToken>` and calls
  `useRealtimeRunsWithTag("run:<runId>")`. The hook returns an array of all runs sharing
  the tag (orchestrator + workers) with their current statuses + metadata. An adapter
  maps each entry to its `nodeId` (worker) or `localNodes.*` keys (orchestrator + any
  worker that finalized a local-only node) and updates a single `liveNodeStates`
  Zustand slice.
- Each worker task does:
  `metadata.set("status", "running")` →
  for Gemini: append/pipe tokens to a defined stream such as
  `geminiResponseStream` (`streams.define<string>({ id: "gemini-response" })`) →
  on success: `metadata.set("output", finalOutput)` +
  `metadata.set("status", "success")`; on terminal failure/cancel:
  `metadata.set("status", "failed")` + `metadata.set("error", serializedError)` → return/throw.
- DB persistence is the source of truth for history (each task writes its
  `NodeExecution` row on completion via the §1 epilogue). Realtime is the live channel
  for UI but is not authoritative — a Realtime drop won't lose history.
- **Streaming API.** Use Trigger.dev's current streams API:
  - Define the stream in shared code:
    `export const geminiResponseStream = streams.define<string>({ id: "gemini-response" })`.
  - In `executeGemini`, call `geminiResponseStream.append(token)` for token chunks or
    `geminiResponseStream.pipe(readableStream)` for a provider stream.
  - In React, subscribe with
    `useRealtimeStream(geminiResponseStream, geminiChildRunId, { accessToken })`.
  `metadata.stream()` is the legacy stream API and should not be used in new code.

**Derived UI signals:**

- Pulsating glow ⇐ `metadata.status === "running"` OR the Trigger run is active
  (`EXECUTING`, `DEQUEUED`, `WAITING`, `QUEUED`, `PENDING_VERSION`). `WAITING` matters
  because Crop Image uses `wait.for({ seconds: 30 })` and must continue glowing through
  the artificial delay.
- Inline Gemini response ⇐ accumulated `geminiResponseStream` parts.
- History sidebar live row ⇐ same subscription, different consumer of the Zustand slice.

### Local-only nodes (Request-Inputs, Response)

Per TASK.md line 97: **"Request-Inputs and Response are local-only — no Trigger.dev task
fires for them."** They still need (i) `NodeExecution` rows for history (TASK.md's sample
breakdown shows them at `0.1s`), and (ii) live status visibility on the canvas during a
run.

In the self-driving DAG (§1), local-only nodes are handled by whichever Trigger.dev task
sits adjacent to them in the graph:

- **Request-Inputs.** The orchestrator (`executeWorkflow`) resolves field values at run
  start, writes RI's `NodeExecution` row with `status="success"`, and publishes
  `metadata.set("localNodes.<RI_id>", { status, output, durationMs })` to its own
  metadata. RI's update is visible via the orchestrator's slot in the tag subscription.
- **Response.** The worker task whose output feeds Response's `result` input handles
  Response inline as part of its epilogue — it captures the upstream value as Response's
  `NodeExecution` output, writes the row to `success`, and publishes
  `metadata.set("localNodes.<Response_id>", { … })` to *its own* metadata. Response's
  update is visible via that worker's slot in the tag subscription.

The client unions `localNodes.*` from every subscribed run's metadata into the
`liveNodeStates` slice, keyed by `nodeId`. Each worker run also contributes its own
`nodeId`-keyed entry from its tag. A single subscription covers everything.

Local nodes typically resolve in <100 ms so they don't pulsate visibly, but the slot is
wired for consistency — the live history row still shows their status as the run
progresses.

---

## 4. Persistence schema (Prisma)

**Decision:** JSONB-on-Workflow for canvas shape, separate `NodeState` table for cached
outputs, run + execution rows for history. No workflow versioning.

### Schema

```prisma
model Workflow {
  id        String   @id @default(cuid())
  userId    String   // Clerk user id
  name      String
  nodes     Json     // React Flow nodes[]  — single source of truth for canvas shape
  edges     Json     // React Flow edges[]
  viewport  Json     // { x, y, zoom }
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  states    NodeState[]
  runs      Run[]
  @@index([userId, updatedAt])
}

model NodeState {
  workflowId    String
  nodeId        String   // matches React Flow node id (cuid we generate)
  lastOutput    Json?    // populated by child task on success
  lastRunStatus String?  // "success" | "failed"
  lastRunAt     DateTime?
  workflow      Workflow @relation(fields: [workflowId], references: [id], onDelete: Cascade)

  @@id([workflowId, nodeId])
}

model Run {
  id           String   @id @default(cuid())
  workflowId   String
  userId       String
  scope        Json     // { type: "full" | "partial" | "single", nodeIds?: string[] }
  status       String   // "running" | "success" | "failed" | "partial"
  error        Json?    // optional run-level failure/cancellation details
  triggerRunId String?  // orchestrator task's Trigger.dev run id
  startedAt    DateTime @default(now())
  finishedAt   DateTime?
  durationMs   Int?

  workflow   Workflow        @relation(fields: [workflowId], references: [id], onDelete: Cascade)
  executions NodeExecution[]
  @@index([workflowId, startedAt(sort: Desc)])
  @@index([userId, startedAt(sort: Desc)])
}

model NodeExecution {
  id            String   @id @default(cuid())
  runId         String
  nodeId        String
  nodeSnapshot  Json     // node data at execution time — survives later edits/deletes
  inputs        Json     // resolved inputs, with provenance per field
  output        Json?
  status        String   // "pending" | "running" | "success" | "failed" | "skipped"
  error         Json?    // { message, code, stack? }
  triggerRunId  String?  // child task's Trigger.dev run id (deep-link target)
  startedAt     DateTime?
  finishedAt    DateTime?
  durationMs    Int?

  run Run @relation(fields: [runId], references: [id], onDelete: Cascade)
  @@unique([runId, nodeId])  // §1 atomic-claim UPDATE keys; also makes upserts cheap
  @@index([runId])
}
```

### Raw-SQL migration: partial unique index for run lock

Prisma's `@@unique` doesn't support a `WHERE` clause. After the initial Prisma
migration, add a hand-written migration with the partial unique index that enforces
"at most one running Run per workflow" at the database level:

```sql
CREATE UNIQUE INDEX "run_one_running_per_workflow"
  ON "Run" ("workflowId")
  WHERE status = 'running';
```

This is the §1 / §7b run lock. `POST /api/runs` catches the unique-constraint
violation (Postgres SQLSTATE `23505`) and returns 409 with the in-flight Run's id —
no application-level "check then insert" race window.

### Reasoning

- **Nodes/edges as JSONB on Workflow.** No first-class Node table — atomic saves, no FK
  ordering issues, React Flow's natural shape, no cross-workflow node queries needed.
- **`NodeState` is a separate table, not a JSONB blob inside Workflow.** Parallel child
  tasks UPSERT their own `(workflowId, nodeId)` row without racing on a shared JSONB.
  Resetting cached outputs is a single `DELETE FROM NodeState WHERE workflowId=…`.
- **`NodeExecution.nodeSnapshot`** makes history self-contained — a run from 3 weeks ago
  is fully readable even after the user has deleted that node.
- **No workflow versioning.** Snapshots-per-execution give us reproducibility cheaply;
  versioning the whole workflow doc is overkill for this scope.
- **Cascading deletes.** Deleting a workflow nukes its runs/executions/states. No
  soft-deletes (not in spec).
- **`triggerRunId` on both Run and NodeExecution** lets the history view deep-link to
  Trigger.dev's dashboard for debugging.

---

## 5. Handle type system, dynamic handles, multi-connection

### 5a. Handle type taxonomy

```ts
type HandleType = "text" | "image" | "video" | "audio" | "file" | "result"
```

- Every handle (source or target) carries `{ type: HandleType }` in its React Flow `data`.
- `isValidConnection` rejects type mismatches before the edge lands.
- Response's `result` target is a special sink that accepts any source type.
- **Edge color = source handle's type** (orange=text, blue=image, etc.); edges INTO
  Response are always green per the reference screenshot, regardless of source type.
- **All edges are animated** — React Flow `animated: true` for the flowing-dash effect,
  matching Galaxy.ai's reference behavior.
- **Running-state highlight.** When an edge sits on an active execution path (either its
  source or target node has `isExecuting=true` from the live subscription), a purple
  pulse animation overlays the type color. This reconciles TASK.md's two statements
  ("Animated edges between handles" on line 57, "Animated purple edges" on line 158) —
  edges are type-colored at rest and purple-highlighted while running. Implemented via
  a custom React Flow `<edgeTypes>` entry that conditionally renders an extra
  `<animateMotion>` / animated `stroke` overlay on top of the base path.

### 5b. Request-Inputs dynamic handles

Each user-added field becomes its own source handle. Field shape:

```ts
type RequestInputField = {
  id:    string                  // cuid; stable; used as React Flow handle id
  name:  string                  // user-facing label, e.g., "text_field"
  type:  "text" | "image"        // only these two per spec
  value: string | UploadedFile | null
}
```

- Field IDs are **cuids generated when the field is created** — never derived from the
  user-editable name. Renames mutate `name` only; existing edges stay valid because they
  reference `id`.
- Adding a new field creates a new handle (e.g., `image_field_2`); deleting a field deletes
  its handle and any incident edges.

### 5c. Multi-connection (Gemini Image (Vision))

- Each input row carries `data.multi: boolean`. When `multi=true`, the connection validator
  allows N incoming edges.
- At input-resolution time, the orchestrator collects all incoming edges into an array of
  values passed to the child task.
- **Connection disables manual entry — for both `multi=true` and `multi=false` inputs.**
  TASK.md line 58 is unambiguous: "When a handle is connected, the manual field is greyed
  out / disabled." The earlier draft of this doc (allowing manual + connected to merge on
  `multi=true`) was overridden by re-reading the spec literally — the multi rule only
  governs *how many connections* are allowed, not whether manual entry coexists with them.
  As soon as the first connection lands on the handle, the manual control is greyed out;
  removing all connections re-enables it.

### Reasoning

The picker categories (Recent / Image / Video / Audio / Others) plus the field types in
the spec define the type set. Stable cuid IDs are the only way renames don't break edges.
The connection-disables-manual rule applies uniformly to satisfy TASK.md's literal
wording, and is good UX besides — a user pasting an image and having an in-edge supplant
it would otherwise be confusing.

### DAG cycle prevention

- Client: `isValidConnection` does a DFS from target back through existing edges; if it
  reaches source, reject the connection.
- Server: same check inside `POST /api/runs` validation, before triggering the
  orchestrator.

---

## 6. Image storage & Gemini Vision input format

### Decisions

- **Raw uploads → Transloadit (per spec).** The `image_field` value stores the Transloadit
  assembly result URL directly. We don't re-copy uploads to our own storage.
- **Crop outputs → Vercel Blob.** Single env var (`BLOB_READ_WRITE_TOKEN`), zero config,
  public URLs, automatic CDN, persists forever.
- **Gemini receives images as inline base64.** Each image-consuming task fetches its
  inputs → buffers → base64 → passes as `inlineData` parts in the
  `@google/generative-ai` call. For multimodal: array of `inlineData` parts to
  `generateContent`.

### Reasoning

- Vercel Blob is the simplest durable store on a Vercel deploy and works fine inside
  Trigger.dev tasks (just an HTTPS POST under `@vercel/blob`'s `put()`).
- Inline base64 sidesteps Gemini's unreliable arbitrary-HTTPS fetching and avoids us
  managing Google's File API lifecycle. For our image sizes (single crops, not video
  frames) the bandwidth cost is negligible.
- **Tradeoff accepted:** Transloadit free-tier CDN URLs may expire over time, so very old
  history runs may show broken upload thumbnails. Cropped derivatives (what downstream
  nodes actually consume) are on durable Vercel Blob, so reproducibility on rerun for the
  typical "rerun a recent workflow" path is unaffected.

### 30-second mandatory delay

- Implemented as `await wait.for({ seconds: 30 })` from `@trigger.dev/sdk`, **after**
  the FFmpeg work completes.
- Trigger.dev's freeze-and-resume = no compute cost during the wait; pulsating glow
  remains visible to the user for the full duration.

### Crop Image task pipeline

```
fetch(inputUrl)
  → fluent-ffmpeg crop (X%, Y%, W%, H%)
  → @vercel/blob put()
  → metadata.set("output", { url })
  → wait.for({ seconds: 30 })
  → return { url }
```

### Transloadit upload flow (direct from browser)

Files never traverse our server. Saves Vercel bandwidth + latency on a hot path.

1. Client clicks the upload control on a Request-Inputs `image_field`.
2. Browser `POST`s to `/api/uploads/transloadit-signature` (Clerk-authed). Server signs
   an Assembly with a hardcoded template id + auth params + `expires` timestamp using
   `TRANSLOADIT_AUTH_KEY` / `TRANSLOADIT_AUTH_SECRET` (server env only). Returns
   `{ params, signature }`.
3. Browser uses `@uppy/transloadit` (or raw `fetch` against
   `https://api2.transloadit.com/assemblies`) to upload the file directly to Transloadit
   with those signed params.
4. Transloadit's CDN URL is returned to the browser; client writes it into the field's
   `value`; canvas autosaves per §9.

Server never touches the bytes. The signature endpoint is a thin authorization wrapper.

---

## 7. Run lifecycle: failure semantics, concurrency, locking

### 7a. Per-node failure cascade — skip-descendants-only

In the self-driving DAG (§1), the cascade happens through each task's epilogue rather
than through Promise rejections.

- A worker task must not swallow retryable errors. If an attempt fails before the task's
  retry policy is exhausted, it rethrows and leaves the `NodeExecution` row in
  `running`; Trigger.dev performs the retry. Only the **terminal failed attempt** writes
  its own `NodeExecution` row as `status="failed"` with the serialized error, runs the
  epilogue (`dispatchReadyDependents`) to propagate skips, finalizes the run if
  terminal, and then rethrows so the Trigger.dev run itself is marked failed.
- The epilogue, seeing `completionStatus="failed"`, atomically marks each immediate
  dependent's `NodeExecution` row as `status="skipped"` with
  `error.code="UPSTREAM_FAILED"` and recursively cascades to the dependents' own
  dependents — all via the same atomic `UPDATE … WHERE status='pending' RETURNING id`
  primitive that prevents double-claims.
- Independent branches don't block — a sibling worker that's already running keeps
  running; its eventual completion or failure runs through its own epilogue
  independently. There is no top-level Promise to settle.
- The final `finalizeRunIfTerminal` race (any task can win it; only one does) computes
  `Run.status`:
  - `success` — every targeted node has `status="success"`
  - `partial` — at least one targeted node succeeded AND at least one failed/skipped
  - `failed` — zero targeted nodes succeeded, or the orchestrator itself crashed
    before triggering anything

### 7b. Concurrency — DB-enforced per-workflow lock

- `POST /api/runs` relies on the **partial unique index**
  `Run(workflowId) WHERE status='running'` (§4) for serialization. The route INSERTs the
  Run row with `status='running'`; if another running Run exists, Postgres returns a
  unique-constraint violation (SQLSTATE `23505`) which the route converts to 409 with
  the in-flight Run's id. There is no application-level "check then insert" race — the
  DB serializes.
- Different workflows run independently in parallel.
- Avoids races on `NodeState.lastOutput` upserts and keeps the user's mental model
  simple.

### 7c. Canvas locked during run

- During an in-flight run, all editing is disabled: node positions, field edits, picker,
  connections, delete, per-node Run buttons, undo/redo shortcuts.
- Top toolbar Run button swaps to a red **Cancel** button.
- Cancel calls `POST /api/runs/:id/cancel`. See §11b for the full self-driving-DAG
  cancellation flow — server enumerates in-flight worker child runs by the
  `run:<runId>` tag, cancels each, sweeps remaining `pending`/`running` `NodeExecution`
  rows to `failed`/`CANCELLED`, and finalizes the `Run` row.
- Each worker task's `onCancel` hook updates its own `NodeExecution` row to
  `status="failed"` with `error.code="CANCELLED"`.
- Canvas unlocks once the Run reaches a terminal `status` (`success` / `failed` /
  `partial`), observed via the Realtime subscription.

### Reasoning

Skip-descendants-only is the only behavior consistent with the spec's "first-to-finish
proceeds without blocking" intent. Hard-locking the canvas trades editor live-edit
freedom for predictable semantics — cleaner than the alternative of allowing edits +
queuing saves while a run is active (which raises ugly questions about deleting running
nodes, renaming connected handles mid-execution, etc.). Cancel is essential because Crop
nodes alone are 30+ seconds.

---

## 8. Sample workflow seeding

**Decision:** Auto-seed on first sign-in, gated on Clerk `publicMetadata.hasSeenSeed`.

### Mechanism

- Dashboard RSC checks
  `workflows.count({ userId }) === 0 && publicMetadata.hasSeenSeed !== true`.
- If both true → run `seedSampleWorkflowOnce(userId)` server action.
- **Atomicity caveat.** The seed straddles two systems (Postgres + Clerk) and therefore
  *cannot* be a single atomic transaction. The function executes them sequentially in
  an order chosen for graceful degradation:
  1. `createSampleWorkflow(userId)` — Prisma `INSERT` of the 7-node sample workflow
     row (positions measured against `ref_image_1.png` at impl time).
  2. `clerkClient.users.updateUserMetadata(userId, { publicMetadata: { hasSeenSeed: true } })`.
- **Failure modes:**
  - Step 1 fails → the function throws; user sees an error toast on the dashboard;
    nothing persisted; next dashboard load retries (still `count===0 && !hasSeenSeed`).
  - Step 1 succeeds, step 2 fails → workflow exists but flag isn't set; on next
    dashboard load `count===0` is now false, so the auto-seed gate doesn't fire again,
    and `hasSeenSeed` will be set the *next* time we get a chance (or it remains unset
    permanently — harmless, since `count > 0` short-circuits the check).
  - The check `count === 0 && !hasSeenSeed` is the actual idempotency guard, not a
    transaction. It tolerates either step's partial failure.
- The empty-state CTA in §12 calls `createSampleWorkflow(userId)` directly (no metadata
  flip), so users who deleted everything can recover the sample on demand.
- Auto-seed is idempotent — users who delete the sample don't get it back automatically
  (the flag is set); they have to use the empty-state CTA.
- Empty state still earns its keep: covers the "user with `hasSeenSeed: true` who deleted
  everything" case.

### Seed payload

`lib/sample-workflow.ts` exports `buildSampleWorkflow(): { nodes, edges, viewport }`
returning the exact configuration from the spec's "Required Sample Workflow" table:

| # | Type            | Config                                                                    |
|---|-----------------|---------------------------------------------------------------------------|
| 1 | Request-Inputs  | `text_field`: product description; `image_field`: product photo upload    |
| 2 | Crop Image #1   | x=20, y=20, w=60, h=60                                                    |
| 3 | Crop Image #2   | x=0, y=0, w=100, h=50                                                     |
| 4 | Gemini #1       | System: "marketing copywriter…"; Prompt ← Request.text_field              |
| 5 | Gemini #2       | System: "Condense to tweet…"; Prompt ← Gemini #1                          |
| 6 | Final Gemini    | System: "social media manager…"; Prompt ← Gemini #2; Vision ← Crop #1+#2  |
| 7 | Response        | result ← Final Gemini                                                     |

### Reasoning

The spec's "must ship with" language implies the sample must be visible without user
action. Reviewers/users get an instant payoff: open dashboard → see sample → click in →
see exact layout → run → watch parallel execution. That's the trial demo loop.

---

## 9. Autosave & undo/redo

### 9a. Autosave granularity — whole document

- `PATCH /api/workflows/:id` with `{ nodes, edges, viewport, name }`, Zod-validated,
  atomic UPDATE on the JSONB columns.
- No deltas, no patch ordering, no conflict resolution (single editor per workflow).

### 9b. Autosave timing

- **500ms debounce** on incremental changes (covers typing in field values).
- **Immediate save on terminal events:** drag end, edge create/delete, node create/delete,
  field add/delete/rename.
- **`beforeunload` flush** so tab close doesn't lose the last edit window. Implemented
  as `fetch("/api/workflows/<id>", { method: "PATCH", keepalive: true, body: … })` —
  `keepalive: true` is the modern equivalent of `navigator.sendBeacon` but supports
  custom HTTP methods (sendBeacon is POST-only and would force a separate API path).
- Toolbar shows a status indicator: idle / saving / saved / error. Failed saves toast +
  retry on next change.

### 9c. Undo/redo scope — structural only

- `zundo` middleware on the workflow store with `partialize` selecting only
  `{ nodes, edges }`. Viewport untracked.
- **Drag coalescing** via `handleSet` — a drag is one history entry (pre-drag snapshot
  only); intermediate drag positions don't pollute the stack.
- **Field-value typing excluded** by calling `useTemporalStore.getState().pause()` on
  textarea focus and `.resume()` on blur. Browser-native ctrl-z handles intra-textarea
  undo.
- **Field add/delete/rename** are tracked (structural changes).

### 9d. Undo locality — pure client-side

- Stack lives in memory only — refresh clears it.
- Undo mutates Zustand → autosave debounce fires → server persists.
- No server-side undo endpoint, no structural-state history table.

### Keyboard

- Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y on Windows.
- Delete/Backspace on the canvas deletes selected nodes+edges. Request-Inputs and
  Response are exempt — the delete handler filters them out.
- All shortcuts disabled while canvas is locked (run in flight).

### Reasoning

Whole-document is correct because there's no concurrent editing — no need for patch
ordering. Structural-only undo matches Galaxy.ai/Figma/etc. — character-level undo inside
text fields is annoying and is already handled natively by the browser. The autosave-on-undo
behavior means undo itself is durable in the same way an edit is.

---

## 10. Node UI architecture, per-node Run, picker

### 10a. Component decomposition

Shared primitives + thin per-node compositions:

| Primitive       | Responsibility                                                                     |
|-----------------|------------------------------------------------------------------------------------|
| `<NodeShell>`   | Outer card, shadow, glow ring (CSS keyframe gated on `isExecuting`), border tint   |
| `<NodeHeader>`  | Title + info icon + per-node Run pill + "..." menu (Delete; hidden on RI/Response) |
| `<InputRow>`    | Target handle + label + manual control + per-row "+" for multi; greyed-out state  |
| `<OutputRow>`   | Source handle + label + optional preview block (Gemini text, Crop image)           |
| `<HandleDot>`   | Colored circle keyed by `HandleType`, with React Flow `<Handle>` underneath        |

Per-node files just compose these:

- **`RequestInputsNode`** — header + dynamic `<InputRow>` per field + "+" to add a new
  field (small popover: name + text/image type) + per-field rename/delete.
  - `image_field` rows render an inline thumbnail of the uploaded image (TASK.md line 24:
    "with preview"). Sourced from the Transloadit URL stored in the field `value`.
- **`CropImageNode`** — fixed Image input + 4 number inputs (X%, Y%, W%, H%) + Output
  preview.
  - Output preview renders the cropped image as an inline thumbnail. During a run it
    reads `liveNodeStates[id].output.url`; outside of a run it reads
    `NodeState.lastOutput.url`.
- **`GeminiNode`** — **model selector** in the header (TASK.md line 26 explicitly calls
  for one). Implemented as a `<select>` (or shadcn-style dropdown) listing `Gemini 3.1
  Pro` as the only currently *enabled* option, with several other Gemini models
  (`Gemini 1.5 Pro`, `Gemini 2.0 Flash`, etc.) rendered as **disabled** entries showing
  a "Coming soon" tooltip — same pattern as the picker in §10c. This satisfies the
  spec's literal requirement (a real selector control) while keeping execution scoped
  to the one model the trial actually wires up. Below the header: Prompt / System
  Prompt / Image (multi) / Video / Audio / File inputs + collapsible Settings + inline
  streamed Response in body.
- **`ResponseNode`** — single `result` input + final-result preview (text/image based on
  incoming type).

State: each node component reads its data from Zustand via a selector keyed by node id.
Live run state (status, output, streamed text) is in a separate Zustand slice fed by the
Realtime subscription. Glow is a single CSS class toggled by `isExecuting` — not per-node
JS animation.

### 10b. Per-node Run

Same `/api/runs` endpoint as the global Run, with
`scope: { type: "single", nodeIds: [thisNodeId] }`. Per §7 only one run is in-flight per
workflow, so per-node Run buttons are disabled when any run is active. Per §2, inputs
come from `NodeState.lastOutput` for connected handles + manual values for unconnected
ones; missing required upstream → 422 `MISSING_UPSTREAM_OUTPUT` surfaced as a toast.

The **global Run/Cancel button** in the top toolbar serves all run scopes — full,
partial, and single. §7b's one-run-per-workflow rule means there's only ever one cancel
target regardless of how the run was initiated.

### 10c. Picker UX

Bottom-center "+" toolbar opens a searchable popover with category tabs
(Recent / Image / Video / Audio / Others).

- **Crop Image** (Image tab) and **Gemini 3.1 Pro** (Others tab → "LLM" sub-section) are
  functional.
- All other items shown as **disabled with a "Coming soon" tooltip**.
- Picker reads from a single `NODE_REGISTRY` array of
  `{ id, label, category, icon, status: "available" | "coming-soon" }`.
- **Recent tab** persists in `localStorage` keyed by `nextflow:recent:<userId>`, capped at
  6 entries.

### Reasoning

A picker showing only two items reads as broken to a reviewer. Disabled-with-tooltip
reads as honest scope while matching the spec's "match the picker UI/UX of the live
reference." Adding new node types later is a one-line registry change.

---

## 11. Auth, run cancellation, history, export, dev environment

### 11a. LinkedIn beacon

TASK.md line 97: "On the **initial client render of every page**, also emit exactly one
`console.log`...". App Router's root layout doesn't re-mount on route navigation, so a
naïve root-layout `useEffect` would fire only once per session. We need it to fire on
each of the 3 pages (sign-in, dashboard, canvas) on their initial render after each
navigation.

- `<LinkedInBeacon />` client component mounted **once** in the root layout (no
  duplication across pages).
- Inside the component: `usePathname()` is a dependency of the firing `useEffect`, so the
  effect re-runs whenever the route changes. Each page navigation produces exactly one
  log emission for that pathname.
- Strict-Mode-safe via a per-pathname ref guard:

  ```ts
  const pathname = usePathname();
  const lastLogged = useRef<string | null>(null);
  useEffect(() => {
    if (lastLogged.current === pathname) return; // dedup React 18 dev double-invoke
    lastLogged.current = pathname;
    console.log(
      `[NextFlow] Candidate LinkedIn: ${process.env.NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL}`
    );
  }, [pathname]);
  ```

- Reads `NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL = "https://www.linkedin.com/in/vaibtan11/"`.
- Format: `[NextFlow] Candidate LinkedIn: https://www.linkedin.com/in/vaibtan11/`.

### 11b. Run cancellation UX

- During in-flight run, top toolbar Run button swaps to a red **Cancel** button.
- Click → `POST /api/runs/:id/cancel`. Because the §1 self-driving DAG has no
  long-lived parent task, the route can't just cancel one orchestrator and let
  cascade-cancel propagate. Instead it does:
  1. List all active worker child runs by tag:
     `runs.list({ tag: ["run:<runId>"], status: ["PENDING_VERSION", "QUEUED", "DEQUEUED", "EXECUTING", "WAITING"] })`.
     `WAITING` is included so Crop nodes can be cancelled during the mandatory
     30-second `wait.for` delay.
  2. `runs.cancel(childRunId)` for each. Each task's `onCancel` hook marks its own
     `NodeExecution` row as `failed` with `error.code="CANCELLED"`.
  3. SQL sweep: mark any remaining `pending` or `running` `NodeExecution` rows for
     this run as `failed` with `CANCELLED` (covers rows whose tasks hadn't yet
     started, or whose `onCancel` was preempted).
  4. Finalize the `Run` row: `status="failed"`, `error={ code: "CANCELLED" }`,
     `finishedAt=NOW()`.
- Canvas unlocks once the Run reaches a terminal status (visible via the Realtime
  subscription).

### 11c. History sidebar

- Most-recent-50 by default; "Load more" at the bottom appends 50 more (cursor-based via
  `startedAt`).
- Each row collapsed by default; click to expand into per-node breakdown.
- Per-node breakdown is **lazy-loaded** — `GET /api/runs/:id` only when expanded — so the
  initial sidebar payload stays small.
- Live runs append to the top in real time via the **same Realtime subscription** that
  drives the canvas glow — no separate channel.
- Color-coded badges: green (success), red (failed), yellow (partial).
- **Run row label format:** `<date> <time> · <scopeLabel>` where `scopeLabel` comes from
  a `formatScope(scope)` helper:
  - `"full"` → "Full Workflow"
  - `"partial"` → "Partial (N nodes)"
  - `"single"` → "Single (<NodeName>)"
  TASK.md's `Run #123` numbering in the example is illustrative only — we use timestamp
  ordering, not auto-increment.
- **Per-node breakdown rendering:** indented rows with a subtle CSS `border-left` guide
  approximating the tree format from TASK.md line 80 (`├──`, `└──`), but with real DOM
  elements instead of box-drawing characters — better accessibility, responsive on
  narrow sidebars, easier to style status icons / durations / error chips inline.

### 11d. Export / import

- Export: `GET /api/workflows/:id/export` → downloads
  `{ schemaVersion: "1", workflow: { name, nodes, edges, viewport } }`.
- **No** `NodeState`, no run history, no `userId` — just the canvas shape.
- Import: `POST /api/workflows/import` with that JSON. Because handle IDs include
  cuid-based field IDs on `Request-Inputs` nodes (per §5b), edge remapping needs
  **nested old→new ID maps**, not just a flat node-id map:
  1. Zod-validate the shape.
  2. Build `nodeIdMap: Record<oldNodeId, newNodeId>` — generate a fresh cuid per node.
  3. For each `Request-Inputs` node, also build a per-node
     `fieldIdMap: Record<oldFieldId, newFieldId>` — generate a fresh cuid per field —
     and rewrite `node.data.fields[].id` to the new value.
  4. Remap edges:
     - `edge.id` → fresh cuid
     - `edge.source` → `nodeIdMap[old.source]`
     - `edge.target` → `nodeIdMap[old.target]`
     - `edge.sourceHandle` → if the source node is `Request-Inputs`, look up
       `fieldIdMap[old.sourceHandle]` from *that node's* fieldIdMap; else pass through
       unchanged (other nodes use static handle ids like `"prompt"`, `"image"`).
     - `edge.targetHandle` → for now, all targets use static handle ids; pass through.
  5. Create a new `Workflow` row owned by `auth().userId` with the rewritten payload.
- `schemaVersion` lets the format evolve later without breaking old exports.

### 11e. Trigger.dev dev environment

- **Trigger.dev Cloud dev environment** for local development.
  - Run: `npx trigger.dev@latest dev` with `TRIGGER_SECRET_KEY` set in `.env.local`.
- No local self-host.
- Production deploys via `npx trigger.dev@latest deploy` from CI or locally before each
  Vercel deploy.
- Tasks defined in `trigger/` directory at repo root.

### 11f. Auth & route protection

- **`clerkMiddleware()` + explicit `auth.protect()`** in `middleware.ts`. `clerkMiddleware`
  alone protects nothing by default — it just makes the auth context available. Routes
  must be protected explicitly. We use `createRouteMatcher` to define a *public* set and
  `auth.protect()` on everything else:

  ```ts
  import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

  const isPublicRoute = createRouteMatcher([
    "/sign-in(.*)",
    "/sign-up(.*)",
    "/api/webhooks(.*)", // reserved for future Clerk/Stripe/etc. webhooks
  ]);

  export default clerkMiddleware(async (auth, req) => {
    if (!isPublicRoute(req)) {
      await auth.protect();
    }
  });

  export const config = {
    matcher: ["/((?!_next|.*\\..*).*)", "/api/(.*)"],
  };
  ```
- Unauthenticated requests to a protected route → `auth.protect()` throws → middleware
  redirects to `/sign-in` (the embedded route below).
- **Sign-in / sign-up pages.** Embed Clerk's `<SignIn />` and `<SignUp />` components in
  catch-all App Router routes (`app/sign-in/[[...sign-in]]/page.tsx`,
  `app/sign-up/[[...sign-up]]/page.tsx`) — not Clerk's hosted UI. Embedded keeps the
  pages inside our own root layout, so the LinkedIn beacon (§11a) fires on them like any
  other route, and we control the page chrome.
- **No mirrored User table.** Clerk owns user identity; we store only the opaque
  `userId String` on `Workflow` and `Run` (no FK constraint, no `User` model in §4's
  schema). Server handlers read `auth().userId` directly to enforce ownership — no
  `ensureUser` upsert, no Clerk webhook. Sufficient for the trial because we never need
  to query users separately from their workflows; user-deletion cleanup is out of scope.
- All workflow API routes verify `auth().userId` matches `Workflow.userId` before any DB
  operation; mismatch → 403.

---

## 12. Dashboard page design

**Decision:** List-row layout with a left sidebar, matching Galaxy.ai's pattern.

### Layout

- **Left sidebar (fixed, ~240px wide):**
  - App logo + "NextFlow" wordmark at top.
  - Single nav item: "Workflows" (active; this is the only authenticated route group).
  - Bottom: Clerk `<UserButton />` (avatar + sign-out menu).

- **Main pane:**
  - Top bar: page title "Workflows" (left) + "+ Create new workflow" primary button
    (right, purple — Galaxy.ai's accent color).
  - Below: list of workflow rows.

### Workflow row

- Row content: name (inline-editable) + relative timestamp ("Edited 3h ago") + status
  pill + kebab menu.
- **Status pill:** rendered only when this workflow has a `Run` in `running` status.
  Pill text: "Running"; pill color: amber.
- **Kebab menu (⋯):** Open / Rename / Delete. Open navigates to `/workflows/:id`. Rename
  enters inline edit mode on the row title. Delete shows a confirm modal → `DELETE
  /api/workflows/:id` → row removed from the list.
- **Click anywhere else on the row** → Open (navigation).

### Status badge data source

Server-side: dashboard RSC issues a single query joining `Workflow` to `Run` filtered to
`status="running"`. The list-fetch shape is
`{ workflows: [{ ...workflow, isRunning: boolean }] }`. Client refreshes via
`router.refresh()` on window focus (`useEffect` listening to the `focus` event) — covers
the "user comes back to dashboard, sees updated status" case without a per-user Realtime
subscription. Cheap and matches the trial scope.

### Empty state

Shown only when `workflows.length === 0`:

- Centered illustration placeholder (simple SVG; not a deliverable).
- Headline: "Create your first workflow."
- Primary CTA: "+ Create new workflow" (same action as the top bar button).
- Secondary CTA: "Try the Sample" — calls `createSampleWorkflow(userId)` server action,
  unconditionally (no `hasSeenSeed` gate), so users who deleted everything can recover
  the sample. (`createSampleWorkflow` is the un-gated helper; `seedSampleWorkflowOnce`
  from §8 is the gated wrapper used by auto-seed.)

### New workflow creation flow

- Click "+ Create new workflow" → `POST /api/workflows` with `{ name: "Untitled
  Workflow" }`.
- Server creates row using `buildBlankWorkflow()` from `lib/blank-workflow.ts`:
  Request-Inputs at `{x: 100, y: 200}`, Response at `{x: 800, y: 200}`, no edges,
  viewport `{ x: 0, y: 0, zoom: 1 }`.
- Response: `{ id }`. Client redirects to `/workflows/:id`.
- Mirrors `lib/sample-workflow.ts` from §8 in shape; only the payload differs.

### Rename UX

- Click on workflow name → row title turns into a controlled `<input>` with the existing
  name pre-filled and selected.
- **Enter** or **blur** → `PATCH /api/workflows/:id` with `{ name }`; row exits edit
  mode; optimistic UI update.
- **Esc** → discard changes, exit edit mode.
- Empty name on commit → silently restore the previous value (no toast — common in
  Galaxy.ai-style UIs).
- The same inline-rename component is reused on the canvas top bar (§13).

---

## 13. Canvas chrome & React Flow features

The workflow canvas page wraps React Flow with custom chrome matching the reference
screenshots:

### Top bar (sticky)

- **Left:** sidebar toggle icon + back arrow (→ `/workflows`) + workflow name (inline
  editable, same component as §12 rename).
- **Right (clustered):**
  - Cost indicators (`Est 0.00 M` / `Bal 0.00 M`) — placeholder labels per the reference
    screenshot. Static for the trial; not driven by real billing data.
  - Primary action: **Run** (purple) → swaps to red **Cancel** during in-flight runs
    (per §7c, §11b).
  - History toggle icon (rightmost) → opens/closes the right history sidebar.

### Canvas (React Flow surface)

- **Pan:** mouse drag on empty canvas.
- **Zoom:** scroll wheel + on-screen `<Controls />`.
- **Fit-view:** `<Controls />` button + Ctrl/Cmd+0 keyboard shortcut.
- **Background:** `<Background variant="dots" />` (dot grid).
- **MiniMap:** React Flow `<MiniMap />` mounted bottom-right with a toggle button to
  collapse/expand. Shows node positions in miniature; nodes colored by status.
- **Controls:** React Flow `<Controls />` mounted bottom-left for zoom-in / zoom-out /
  fit-view (in addition to the keyboard shortcut).

### Bottom toolbar (floating, centered)

- "+" button (primary) → opens the picker popover (per §10c).
- Note button (sticky-note icon, secondary) → out of scope for the trial; rendered as
  **disabled with a "Coming soon" tooltip** to match the reference UI without building
  an unused feature.

### Run-lock visual treatment

- Per §7c, when a run is in flight: nodes/edges are not draggable, picker is closed,
  per-node Run buttons are disabled, undo/redo shortcuts are no-ops.
- **Visual cue:** a thin purple progress bar pinned to the top edge of the canvas
  viewport (subtle, doesn't obstruct content), animating left-to-right while
  `Run.status === "running"`. Disappears as soon as the Run reaches a terminal status.

---

## 14. API surface

All endpoints are protected by Clerk middleware (§11f). Routes under `/api/uploads/*`,
`/api/workflows/*`, and `/api/runs/*` require a valid Clerk session; ownership of the
workflow/run is verified on every request that resolves a specific resource.

### Workflows

| Method | Path                          | Body / Params                               | Returns                                                    |
|--------|-------------------------------|---------------------------------------------|------------------------------------------------------------|
| GET    | `/api/workflows`              | —                                           | `{ workflows: WorkflowSummary[] }` (with `isRunning` flag) |
| POST   | `/api/workflows`              | `{ name?: string }`                         | `{ id }` — creates blank canvas (RI + Response)            |
| GET    | `/api/workflows/:id`          | —                                           | `{ workflow, nodeStates }`                                 |
| PATCH  | `/api/workflows/:id`          | `{ name?, nodes?, edges?, viewport? }`      | `{ ok: true }` — autosave + rename                         |
| DELETE | `/api/workflows/:id`          | —                                           | `{ ok: true }` — cascades runs/states                      |
| GET    | `/api/workflows/:id/runs`     | `?cursor=&limit=`                           | `{ runs: RunSummary[], nextCursor }`                       |
| GET    | `/api/workflows/:id/export`   | —                                           | JSON download (per §11d)                                   |
| POST   | `/api/workflows/import`       | `{ schemaVersion, workflow }`               | `{ id }` — new workflow with regenerated IDs               |

### Runs

| Method | Path                       | Body / Params                                          | Returns                                     |
|--------|----------------------------|--------------------------------------------------------|---------------------------------------------|
| POST   | `/api/runs`                | `{ workflowId, scope: { type, nodeIds? } }`            | `{ runId, accessToken, orchestratorTriggerRunId }` — 409 if run live; 422 on missing upstream |
| GET    | `/api/runs/:id`            | —                                                      | `{ run, executions }` — for history expand  |
| POST   | `/api/runs/:id/cancel`     | —                                                      | `{ ok: true }`                              |

### Uploads

| Method | Path                                 | Body | Returns                    |
|--------|--------------------------------------|------|----------------------------|
| POST   | `/api/uploads/transloadit-signature` | —    | `{ params, signature }`    |

### Validation & shared schemas

- All request bodies validated with Zod schemas in `lib/schemas/`.
- Shared types between client and server live in `lib/types/`; Prisma-generated types
  re-exported where applicable.
- **Uniform error envelope:** `{ error: { code, message, details? } }` with HTTP status
  400 (invalid input), 401 (unauthenticated), 403 (not owner), 404 (not found), 409
  (conflict — e.g., run already in flight), 422 (semantic — e.g., missing upstream),
  500 (server).

### Server actions vs route handlers

- **Server actions** for: workflow create / delete / rename, `seedSampleWorkflowOnce`,
  `createSampleWorkflow` (the empty-state CTA from §12).
- **Route handlers** for: PATCH autosave (called via fetch from canvas), `POST /api/runs`,
  all GETs called by the client, upload signature.

---

## 15. Trigger.dev task inventory

Per-type tasks (instead of one generic `executeNode`) for cleaner per-task config. The
orchestrator is **short-lived** (no waits) per §1; workers carry the dispatch logic in
their epilogues.

| Task              | Purpose                                                                     | Retries | Concurrency       |
|-------------------|-----------------------------------------------------------------------------|---------|-------------------|
| `executeWorkflow` | Orchestrator: resolve RI inline, validate cached upstreams, trigger initial-ready set, return | 1 | unlimited |
| `executeCropImage`| Worker: FFmpeg crop + Vercel Blob upload + 30s `wait.for` + epilogue        | 2       | 5 per environment |
| `executeGemini`   | Worker: Gemini 3.1 Pro call (with vision when applicable) + streaming + epilogue | 1  | 3 per environment |

### Why per-type tasks instead of one generic `executeNode`

- **Different retry profiles.** Crop's FFmpeg failures are sometimes transient — worth 2
  retries. Gemini failures are typically rate-limit / quota issues that should fail fast
  (1 retry max); retrying just burns user-visible latency.
- **Different concurrency limits.** Image-intensive Crop jobs can saturate FFmpeg memory
  if unbounded; Gemini has its own per-user RPM quota we don't want to trip.
- **Cleaner Trigger.dev dashboard.** Separate task pages for separate workloads makes
  debugging during development much faster.

### Orchestrator (`executeWorkflow`)

Short-lived. No `triggerAndWait`. Pseudocode:

```ts
export const executeWorkflow = task({
  id: "execute-workflow",
  retry: { maxAttempts: 1 },
  run: async ({ runId, scope }: ExecuteWorkflowPayload) => {
    const run = await db.run.findUniqueOrThrow({ where: { id: runId } });
    const workflow = await db.workflow.findUniqueOrThrow({ where: { id: run.workflowId } });

    // Local-only RI is always upstream; resolve it inline if it's targeted.
    const targetedSet = new Set(scope.type === "full"
      ? workflow.nodes.map(n => n.id)
      : scope.nodeIds!);

    const requestInputsNode = workflow.nodes.find(n => n.type === "request-inputs");
    if (requestInputsNode && targetedSet.has(requestInputsNode.id)) {
      await resolveRequestInputsInline(runId, requestInputsNode);
      // publishes metadata.localNodes.<id> for live UI
    }

    // User-facing cached-upstream validation already ran synchronously in POST /api/runs.
    // This is a defensive assertion only; failure means the run failed unexpectedly.
    await assertPreflightStillValid(workflow, targetedSet);

    // Initial-ready set = targeted nodes whose deps are all satisfied right now.
    const ready = computeInitialReady(workflow, targetedSet, runId);
    for (const nodeId of ready) {
      await dispatchWorker(workflow, runId, nodeId); // atomic claim + .trigger()
    }
    // Done. The DAG drives itself from here via worker epilogues.
  },
});
```

### Worker tasks (`executeCropImage`, `executeGemini`)

Each follows the same shape:

```ts
export const executeCropImage = task({
  id: "execute-crop-image",
  retry: { maxAttempts: 2 },
  queue: { concurrencyLimit: 5 },
  onCancel: async ({ payload }) => {
    await markNodeExecutionCancelled(payload.runId, payload.nodeId);
  },
  run: async (payload: ExecuteCropPayload) => {
    let outcome: CompletionOutcome;
    try {
      await metadata.set("status", "running");
      const output = await runCropImage(payload); // ffmpeg + blob + 30s wait
      await markNodeExecutionSuccess(payload.runId, payload.nodeId, output);
      await metadata.set("output", output);
      await metadata.set("status", "success");
      outcome = { status: "success", output };
    } catch (err) {
      if (!isFinalAttempt(err)) throw err; // let Trigger.dev retry without dispatching skips
      await markNodeExecutionFailed(payload.runId, payload.nodeId, err);
      await metadata.set("status", "failed");
      await metadata.set("error", serializeError(err));
      outcome = { status: "failed", error: err };
    }
    // Epilogue — drives the DAG forward.
    await dispatchReadyDependents(payload.workflowId, payload.runId, payload.nodeId, outcome);
    await finalizeRunIfTerminal(payload.runId);
    if (outcome.status === "failed") throw outcome.error; // preserve Trigger.dev FAILED status
    return outcome;
  },
});
```

`isFinalAttempt` is pseudocode: implement it with the attempt metadata / failure hooks
available in the installed Trigger.dev SDK version. The invariant is what matters:
retryable attempts rethrow without dispatching dependents; only the terminal failure
writes failed/skipped rows and advances the DAG.

### Shared epilogue helper (`dispatchReadyDependents`)

The atomic primitive that prevents double-dispatch in the face of parallel sibling
completions. Lives in `trigger/lib/dispatch.ts`. See §1 for the contract; key SQL
shapes:

```sql
-- Atomic claim of a dependent's NodeExecution row (only one task wins).
UPDATE "NodeExecution"
   SET status = 'running', "startedAt" = NOW()
 WHERE "runId" = $1 AND "nodeId" = $2 AND status = 'pending'
RETURNING id;

-- Atomic skip cascade (for failed-upstream propagation).
UPDATE "NodeExecution"
   SET status = 'skipped',
       error  = jsonb_build_object('code','UPSTREAM_FAILED','upstream',$3),
       "finishedAt" = NOW()
 WHERE "runId" = $1 AND "nodeId" = $2 AND status = 'pending'
RETURNING id;

-- Atomic Run finalization (only the task that observes a terminal DAG wins).
UPDATE "Run"
   SET status = $2, "finishedAt" = NOW(), "durationMs" = $3
 WHERE id = $1
   AND status = 'running'
   AND NOT EXISTS (
     SELECT 1 FROM "NodeExecution"
      WHERE "runId" = $1 AND status IN ('pending','running')
   )
RETURNING id;
```

### Cancellation hooks

Each task defines an `onCancel` hook that updates the corresponding `NodeExecution` row
to `status="failed"` with `error.code="CANCELLED"`. The cancellation API
(`POST /api/runs/:id/cancel`, see §11b) enumerates child runs by the `run:<runId>` tag,
cancels each, then sweeps any still-`pending` `NodeExecution` rows and finalizes the
`Run` itself.

### File layout

- `trigger/orchestrator.ts` — `executeWorkflow` task.
- `trigger/crop-image.ts` — `executeCropImage` worker.
- `trigger/gemini.ts` — `executeGemini` worker.
- `trigger/lib/dispatch.ts` — `dispatchReadyDependents`, `finalizeRunIfTerminal`,
  atomic claim helpers.
- `trigger/lib/node-execution.ts` — row-update helpers (start, succeed, fail, skip,
  cancel).
- `trigger/lib/input-resolution.ts` — gathers inputs from in-scope completed siblings,
  cached `NodeState.lastOutput`, manual values; attaches provenance.
- `trigger/lib/local-nodes.ts` — `resolveRequestInputsInline`, `captureResponseInline`.

---

## Tech stack — locked

Next.js (App Router, RSC) ·
TypeScript strict ·
PostgreSQL (Neon) ·
Prisma ·
Clerk (`@clerk/nextjs`) ·
React Flow (`@xyflow/react`) ·
**Trigger.dev current SDK** — `@trigger.dev/sdk` (server-side task definitions,
waits, streams, and PAT minting) + `@trigger.dev/react-hooks` (client subscriptions) ·
Transloadit (`@uppy/transloadit` for direct-from-browser uploads) ·
`@vercel/blob` ·
`fluent-ffmpeg` (inside Trigger.dev tasks) ·
Tailwind ·
Zustand + `zundo` ·
Zod ·
`@google/generative-ai` ·
Lucide React.

---

## Decision summary table

| # | Branch                          | Choice                                                                       |
|---|---------------------------------|------------------------------------------------------------------------------|
| 1 | Orchestration                   | Self-driving DAG — short-lived orchestrator + worker epilogues dispatch dependents (no parallel `triggerAndWait`) |
| 2 | Selective execution             | Cached `NodeState.lastOutput` for out-of-scope upstream                      |
| 3 | Realtime contract               | Tagged run subscriptions + Trigger.dev defined streams for Gemini            |
| 4 | Persistence schema              | Workflow JSONB + NodeState + Run + NodeExecution; no versioning              |
| 5 | Connection model                | text/image/video/audio/file/result; cuid field IDs; multi allows N edges, but disables manual entry when connected |
| 6 | Image storage                   | Transloadit upload; Vercel Blob crops; Gemini inline base64                  |
| 7 | Run lifecycle                   | Skip-descendants-only failures; one-run-per-workflow; canvas locked          |
| 8 | Sample workflow                 | Auto-seed on first sign-in via Clerk `publicMetadata.hasSeenSeed`            |
| 9 | Autosave + undo                 | Whole-doc PATCH; 500ms debounce + immediate-on-terminal; structural undo     |
| 10| Node UI + picker                | Shared primitives; per-node Run reuses `/api/runs`; coming-soon items in picker |
| 11| Auth, history, export, dev env  | Clerk middleware + lazy upsert; lazy-load run details; cloud Trigger.dev dev |
| 12| Dashboard page design           | List rows + left sidebar + inline rename + status pill from server query    |
| 13| Canvas chrome                   | Top toolbar (Run/Cancel) + bottom picker + right history + dots + MiniMap   |
| 14| API surface                     | REST + Zod everywhere; uniform error envelope; server actions for forms     |
| 15| Trigger.dev task inventory      | Per-type tasks (`executeCropImage`, `executeGemini`) + orchestrator         |
