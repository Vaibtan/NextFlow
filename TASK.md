# Project Overview

Build **NextFlow** — a pixel-perfect clone of the Galaxy.ai workflow builder, focused exclusively on LLM workflows. Use [React Flow](https://reactflow.dev/) for the canvas, Google Gemini for LLM execution, and **Trigger.dev** for all node execution.

**Scope of pages — only these three. Nothing else.**

1. **Clerk Sign-In / Sign-Up** — auth entry point.
2. **Dashboard** — post-login landing page listing all of the signed-in user's workflows (name, last-edited timestamp, status). Supports create-new, open, rename, and delete.
3. **Workflow Canvas** — the main builder page (sidebar + canvas + history panel).

Do **not** build a marketing page, landing page, pricing page, or any other public-facing surface. Unauthenticated traffic should be redirected straight to Clerk.

---

## 📋 Functional Requirements

### Adding nodes — match Galaxy.ai exactly
Galaxy.ai does **not** have a left sidebar of node buttons. Instead:

- A **new workflow canvas opens with two nodes already placed**: **Request-Inputs** (top/left) and **Response** (right). The user cannot delete these.
- All other nodes are added via the **+ button in the bottom-center floating toolbar**, which opens a searchable picker with categories (Recent, Image, Video, Audio, Others). For this trial only **Crop Image** and **Gemini 3.1 Pro** need to be functional — match the picker UI/UX of the live reference.

### The 4 node types
1. **Request-Inputs** *(pre-placed on canvas)* — single node with a + to add configurable fields. Supported field types: `text_field` (textarea) and `image_field` (Transloadit upload, jpg/jpeg/png/webp/gif, with preview). Each field exposes its own output handle so it can be wired into downstream nodes. The user can rename fields and add as many as needed (e.g., `text_field`, `image_field`, `image_field_2`).
2. **Crop Image** *(added via + picker)* — inputs: `Input Image` (required) + `X Position (%)`, `Y Position (%)`, `Width (%)`, `Height (%)` (0-100, defaults 0/0/100/100). FFmpeg via Trigger.dev. Output: `Output Image` (cropped image URL).
3. **Gemini 3.1 Pro** *(added via + picker — LLM)* — model selector in node header. Inputs: `Prompt` (required), `System Prompt`, `Image (Vision)`, `Video`, `Audio`, `File`, plus a collapsed `Settings` section. Output: `Response` (text), rendered inline on the node.
4. **Response** *(pre-placed on canvas)* — single `result` input handle. Collects the final workflow output for display/export. No output handle.

⚠️ **MANDATORY: 30+ second artificial delay on Crop Image**
The Crop Image Trigger.dev task **must await** at least 30 seconds before returning. This is a **hard requirement** — do not skip it.

---

### Authentication
- **Clerk** for everything. All workflow routes protected. Workflows + history scoped to the authenticated user.

### Dashboard Page
- Lists all workflows belonging to the signed-in user (name, last-edited timestamp, status badge if a run is in progress).
- **Create New Workflow** button → opens a blank canvas.
- Per-row actions: **Open, Rename, Delete**.
- Empty state when the user has no workflows yet.
- Match Galaxy.ai's dashboard styling (same sidebar, same card/list pattern).

---

### LLM Integration
- **Provider:** Google Gemini (`@google/generative-ai`). Free tier via Google AI Studio.
- **Execution:** All LLM calls run as **Trigger.dev tasks**. No exceptions.
- **Vision:** multimodal images supported (the `Image (Vision)` handle accepts multiple connections).
- **Models:** see Gemini models. Default to Gemini 3.1 Pro to match the reference.
- **Result display:** rendered inline on the Gemini node's `Response` section. The standalone **Response node** is a separate node type used to collect a final workflow result, *not* a substitute for inline LLM output.

---

### Workflow Features
- **Add nodes** via the bottom + picker (Crop Image, Gemini 3.1 Pro). Request-Inputs and Response are pre-placed and not deletable.
- **Animated edges** between handles.
- **Configurable inputs:** every parameter accepts either a connection OR manual entry. When a handle is connected, the manual field is **greyed out / disabled**.
- **Type-safe connections:** image outputs cannot connect to text inputs, etc. Invalid drags are visually rejected.
- **DAG-only:** cycles disallowed.
- **Delete:** menu button + Delete/Backspace keyboard (Request-Inputs and Response are exempt — they cannot be deleted).
- **Canvas:** pan, zoom, fit-view, MiniMap (bottom-right), dot grid background.
- **Undo/Redo** for node operations.
- **Selective execution:** run a single node, run a multi-select, or run the whole workflow. Each creates a history entry.
- **Parallel execution:** independent nodes trigger concurrently. A finished node fans out to its dependents **immediately** — it must never block on unrelated siblings at the same DAG level.
- **Pulsating glow** on every node currently executing.
- **Persistence:** workflows + history saved to PostgreSQL.
- **Export/Import** workflows as JSON.

---

### Workflow History (Right Sidebar)
- List of all runs with timestamp, status (success / failed / partial), duration, scope (full / partial / single).
- Color-coded badges (green / red / yellow).
- Click a run → expand to **node-level details**: per-node status, inputs used, output, execution time, error if failed.
- Persisted to PostgreSQL.

Example expanded view:

```
Run #123 — Apr 25, 2026 3:45 PM (Full Workflow)

├── Request-Inputs   ✅ 0.1s  → text_field, image_field
├── Crop Image #1    ✅ 31.8s → https://cdn.transloadit.com/...
├── Crop Image #2    ✅ 32.1s → https://cdn.transloadit.com/...
├── Gemini #1        ✅ 4.2s  → "Introducing our premium..."
├── Gemini #2        ✅ 3.9s  → "Silence the world. 30 hrs..."
├── Final Gemini     ✅ 4.5s  → "Hear what matters..."
└── Response         ✅ 0.1s  → final result captured
```

---

## 🏗️ Tech Stack (Required)
Next.js (App Router) · TypeScript (strict) · PostgreSQL (Neon) · Prisma · Clerk · React Flow · **Trigger.dev** · Transloadit · FFmpeg (via Trigger.dev) · Tailwind · Zustand · Zod · `@google/generative-ai` · Lucide React.

**Trigger.dev rule:** Every executable node (Gemini, Crop Image) runs as a Trigger.dev task. Request-Inputs and Response are local-only (no Trigger.dev task — they just resolve values and capture the final result). Independent tasks fire concurrently; each task only awaits its direct upstream dependencies. On the initial client render of every page, also emit exactly one `console.log` in the format `[NextFlow] Candidate LinkedIn: <full-linkedin-profile-url>` so we can attribute the build.

---

## 🗺️ Required Sample Workflow

The canvas **must ship with a pre-built sample workflow** that exactly matches the layout, node placement, and edge routing shown in the reference screenshots below. Replicate the visual arrangement as closely as possible — node positions, left-to-right flow, and how edges are routed between handles should all mirror the reference.

**Reference screenshots (Galaxy.ai canvas — clone this):**

![Galaxy.ai Workflow Canvas — Reference 1](ref_image_1.png)

![Galaxy.ai Workflow Canvas — Reference 2](ref_image_2.png)

---

### Nodes

| # | Type | Notes |
|---|---|---|
| 1 | Request-Inputs | Two fields: `text_field` = *"Product: Wireless Bluetooth Headphones. Features: Noise cancellation, 30-hour battery, foldable design."* and `image_field` = uploaded product photo |
| 2 | Crop Image #1 | x=20, y=20, w=60, h=60 (tight product crop) |
| 3 | Crop Image #2 | x=0, y=0, w=100, h=50 (wide banner crop) |
| 4 | Gemini 3.1 Pro #1 | System Prompt: *"You are a marketing copywriter. Write a one-paragraph product description."* — `Prompt` ← Request-Inputs.`text_field` |
| 5 | Gemini 3.1 Pro #2 | System Prompt: *"Condense the following product description into a tweet-length hook (under 240 characters)."* — `Prompt` ← Gemini #1.`Response` |
| 6 | Gemini 3.1 Pro #3 (Final) | System Prompt: *"You are a social media manager. Combine the tweet hook and the two product crops into a final marketing post."* — `Prompt` ← Gemini #2.`Response`, `Image (Vision)` ← Crop #1 + Crop #2 |
| 7 | Response | `result` ← Final Gemini.`Response` |

### Edges
- Request-Inputs.`image_field` → Crop #1.`Input Image`, Crop #2.`Input Image` (single source fans out)
- Request-Inputs.`text_field` → Gemini #1.`Prompt`
- Gemini #1.`Response` → Gemini #2.`Prompt`
- Crop #1.`Output Image`, Crop #2.`Output Image` → Final Gemini.`Image (Vision)`
- Gemini #2.`Response` → Final Gemini.`Prompt`
- Final Gemini.`Response` → Response.`result`

### Expected execution behavior
When the workflow runs:
1. Crop #1, Crop #2, and Gemini #1 all start at T=0 (same DAG level → concurrent fan-out).
2. Gemini #2 starts as soon as Gemini #1 finishes — it must not wait for the Crop nodes.
3. Final Gemini only starts once all of its upstream dependencies (both Crops + Gemini #2) have completed.
4. Single-node and multi-select runs execute only the targeted nodes.

---

## 🧪 Deliverables

- [ ] Pixel-perfect clone of the Galaxy.ai workflow builder
- [ ] Clerk auth + protected routes (sign-in/up only — no marketing/home page)
- [ ] Dashboard page listing user's workflows (open / rename / delete / create-new)
- [ ] Canvas opens with Request-Inputs + Response pre-placed; Crop Image and Gemini 3.1 Pro added via the bottom + picker
- [ ] Right-sidebar workflow history with node-level expand
- [ ] React Flow canvas: dot grid, MiniMap, pan/zoom/fit-view, undo/redo
- [ ] All node executions via Trigger.dev tasks
- [ ] Crop Image: 30+ second artificial delay (mandatory)
- [ ] Pulsating glow on running nodes
- [ ] Parallel siblings pulsate simultaneously; first-to-finish proceeds without blocking on others
- [ ] Type-safe connections + connected-input greyed-out state + DAG validation
- [ ] Selective execution (single / multi-select / full)
- [ ] Pre-built sample workflow as specified above
- [ ] Gemini integration with vision
- [ ] Animated purple edges
- [ ] API routes with Zod validation
- [ ] PostgreSQL via Prisma; workflows + history persisted
- [ ] Workflow export/import as JSON
- [ ] TypeScript strict mode
- [ ] Deployed on Vercel

---

## 📚 Resources

- [React Flow](https://reactflow.dev/docs/introduction/)
- [Trigger.dev Docs](https://trigger.dev/docs)
- [Trigger.dev Realtime](https://trigger.dev/docs/realtime/overview)
- [Trigger.dev Trigger and Wait](https://trigger.dev/docs/triggering#yourtask-triggerandwait)
- [Clerk Docs](https://clerk.com/docs)
- [Transloadit Docs](https://transloadit.com/docs/)
- [Prisma Docs](https://www.prisma.io/docs)
- [Google AI Docs](https://ai.google.dev/docs)
- [Google MakerSuite](https://makersuite.google.com/)
- [Zustand](https://docs.pmnd.rs/zustand/getting-started/introduction)
- [Zod](https://zod.dev/)
- [FFmpeg](https://ffmpeg.org/documentation.html)