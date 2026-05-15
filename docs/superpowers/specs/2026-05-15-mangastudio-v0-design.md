# MangaStudio v0 — Design Spec

**Date:** 2026-05-15
**Status:** Approved

---

## Overview

MangaStudio v0 is a web app deployed on Vercel that guides a creator from story idea to complete manga episode through a 5-stage wizard. It is a fresh rewrite of MangaMaker, replacing all subprocess-based AI (Codex CLI, openai-oauth proxy) with the Vercel AI SDK + Trigger.dev for background image generation.

Data is stored in Vercel Postgres (structured data) and Vercel Blob (images). Auth is handled by Vercel Auth.

---

## Core Design Principles

1. **Inputs visible** — every AI generation shows its composed prompt in an editable textarea before firing. No hidden background magic.
2. **Strong defaults** — prompts are pre-composed from story/art bible data. The user edits, not writes from scratch.
3. **Plug-and-play stages** — the wizard is config-driven. Adding a new stage = add a folder + one registry entry.
4. **Everything is text or image generation** — all AI actions flow through the same `PromptPanel` → `POST /api/generate` → poll pattern.
5. **One AI key** — `OPENAI_API_KEY`. No subprocesses, no proxy. Trigger.dev handles background execution.

---

## Stack

| Concern | Choice |
|---------|--------|
| Framework | Next.js 15 (App Router), TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| AI text generation | Vercel AI SDK — `generateObject` |
| AI image generation | Vercel AI SDK — `generateImage` (`gpt-image-1`) |
| Image editing (mask) | Vercel AI SDK — `generateImage` with `prompt.images` + `prompt.mask` |
| Text model | `gpt-4.5` via `@ai-sdk/openai` |
| Image model | `gpt-image-1` via `@ai-sdk/openai` |
| Background jobs | Trigger.dev — image generation tasks run on dedicated compute |
| Schema validation | Zod (doubles as TypeScript types) |
| Image storage | Vercel Blob |
| Structured data | Vercel Postgres (series, library, bibles, job status) |
| Auth | Vercel Auth (one-click, protects all routes) |
| Deployment | Vercel |

---

## Stage System

Stages are self-contained modules registered in `stages/index.ts`. The `WizardHeader` and `app/[series]/[stage]/page.tsx` dynamic router both read from this registry.

### Stage Config Shape

```typescript
type StageConfig = {
  id: string;       // URL segment: 'story', 'world', 'concept', 'visuals', 'episode'
  title: string;    // Display name in wizard header
  description: string;
};

// stages/index.ts
export const STAGES: StageConfig[] = [
  { id: 'story',   title: 'Story',   description: 'Define narrative foundation' },
  { id: 'world',   title: 'World',   description: 'Define visual vocabulary' },
  { id: 'concept', title: 'Concept', description: 'Choose visual direction' },
  { id: 'visuals', title: 'Visuals', description: 'Generate character & location refs' },
  { id: 'episode', title: 'Episode', description: 'Script and generate panels' },
];
```

### Adding a New Stage

1. Create `stages/new-stage/config.ts`, `page.tsx`, `prompts.ts`
2. Add entry to `STAGES` array in `stages/index.ts`

That's it. Routing, wizard header, and navigation update automatically.

### Stage Registry Shape

The registry uses explicit static imports — not dynamic string imports (which are not reliably enumerable by Webpack/Turbopack):

```typescript
// stages/index.ts
import { StoryStage } from './story/page';
import { WorldStage } from './world/page';
import { ConceptStage } from './concept/page';
import { VisualsStage } from './visuals/page';
import { EpisodeStage } from './episode/page';
import type { ComponentType } from 'react';

export type StageConfig = {
  id: string;
  title: string;
  description: string;
  component: ComponentType<{ slug: string }>;
};

export const STAGES: StageConfig[] = [
  { id: 'story',   title: 'Story',   description: 'Define narrative foundation', component: StoryStage },
  { id: 'world',   title: 'World',   description: 'Define visual vocabulary',    component: WorldStage },
  { id: 'concept', title: 'Concept', description: 'Choose visual direction',      component: ConceptStage },
  { id: 'visuals', title: 'Visuals', description: 'Generate character & location refs', component: VisualsStage },
  { id: 'episode', title: 'Episode', description: 'Script and generate panels',   component: EpisodeStage },
];
```

### How Dynamic Routing Works

`app/[series]/[stage]/page.tsx` receives the `stage` param (awaited as a Promise per Next.js 15) and looks it up in the registry:

```typescript
import { STAGES } from '@/stages/index';
import { notFound } from 'next/navigation';

export default async function StagePage({ params }: { params: Promise<{ series: string; stage: string }> }) {
  const { series, stage } = await params;
  const found = STAGES.find(s => s.id === stage);
  if (!found) notFound();
  const { component: StageComponent } = found;
  return <StageComponent slug={series} />;
}
```

Each stage component exports a named component that receives `{ slug: string }` as props. Adding a new stage requires a real import in `stages/index.ts` — intentional, makes the dependency graph explicit.

### Stage Module Contents

Each stage folder contains:

- **`config.ts`** — exports the `StageConfig` object
- **`page.tsx`** — the stage UI, uses `PromptPanel` for all AI actions
- **`prompts.ts`** — pure functions that compose prompts from structured inputs:

```typescript
// stages/concept/prompts.ts
export function buildDirectionsPrompt(story: StoryBible, art: ArtBible): string {
  // Returns the full prompt string shown in PromptPanel
}
```

Prompt composition is **client-side and pure** — no server round-trip needed to preview the prompt. All required data (story bible, art bible) is loaded into client state.

---

## Generation Flow

The same flow applies to every AI action — text or image:

```
1. Client loads context (story bible, art bible, library state)
2. prompts.ts pure function → composed prompt string
3. PromptPanel renders:
   - Inputs summary (what data fed the prompt)
   - Editable textarea (pre-filled with composed prompt)
   - Model picker (strong default, user-changeable)
   - Generate button
4. User edits prompt if desired
5. POST /api/generate { kind, prompt, schema?, artifactMeta?, ... }
6. Server: generateObject (text) or generateImage (image) via AI SDK
7. Response: { jobId }
8. Client polls GET /api/generate/[jobId]/status
9. Result displayed
```

---

## PromptPanel Component

Central UI component used in every stage for every AI action.

```
┌─────────────────────────────────────────┐
│ Inputs                                  │
│  • 3 characters (Kai, Mira, Rex)        │
│  • Art style: Manga                     │
│  • Style directives: heavy ink lines    │
├─────────────────────────────────────────┤
│ Prompt (editable)                       │
│ ┌───────────────────────────────────┐   │
│ │ Generate 3 visual direction op... │   │
│ │ [full composed prompt, editable]  │   │
│ └───────────────────────────────────┘   │
│ Model: [gpt-4.5 ▾]      [Generate →]   │
└─────────────────────────────────────────┘
```

Props:
```typescript
type PromptPanelProps = {
  inputs: Array<{ label: string; value: string }>;  // Visible inputs summary
  defaultPrompt: string;          // From prompts.ts composer (editable)
  defaultModel: string;
  allowedModels: string[];
  variants?: number;              // For image gen: 1–4
  onGenerate: (prompt: string, model: string, variants: number) => void;
  onReset: () => void;            // Reset prompt to defaultPrompt
  loading: boolean;
  status?: string;                // e.g. "Generating image 3 of 9…"
  error?: string;
  disabled?: { reason: string };  // e.g. "Save story bible first"
};
```

The panel includes:
- **Inputs summary** (read-only chips showing what data fed the prompt)
- **Editable textarea** (pre-filled, user can dirty it; Reset button restores default)
- **Model picker** (strong default, dropdown)
- **Variant stepper** (1–4, image jobs only)
- **Generate button** (disabled with tooltip when `disabled` is set)
- **Progress status** while job is running
- **Error display** with retry button on failure

---

## API Surface

### Unified Generation Endpoint

Server validates all inputs before queuing: slug format, path traversal check, `schema` against `SCHEMA_REGISTRY` whitelist, `model` against allowed models list, `variants` clamped 1–4, mask size cap, artifact ownership.

Server reloads trusted project state (story bible, art bible, library) before executing — client prompt is used as-is but artifact references are re-validated server-side.

```
POST /api/generate
Body: {
  slug: string;
  kind: 'text' | 'image';
  prompt: string;                  // User-visible, possibly edited
  schema?: string;                 // Zod schema name key in SCHEMA_REGISTRY (text jobs)
  model?: string;                  // Must be in server-side allowedModels list
  artifactMeta?: {
    imageKind?: ImageKind;
    subjectId?: string;
    displayName?: string;
    episodeId?: string;
  };
  styleRefArtifactId?: string;    // Validated server-side against library
  baseArtifactId?: string;        // For EDIT mode; must match baseVersion
  baseVersion?: number;
  variants?: number;               // Clamped to 1–4 server-side
  maskBase64?: string;            // Size-capped; saved to disk before job runs
}
Response: { jobId: string }

GET /api/generate/[jobId]/status
Response: {
  status: 'queued' | 'running' | 'done' | 'error';
  result?: TextResult | ImageResult;
  error?: string;
}
```

### Other Routes

| Method | Path | Purpose |
|--------|------|---------|
| GET/POST | `/api/projects` | List / create series |
| GET/PUT | `/api/projects/[slug]` | Read / update series metadata |
| GET | `/api/image/serve` | Serve image files from workspace |
| POST | `/api/concept/[slug]/commit` | Lock chosen panel as style reference |
| GET | `/api/library/[slug]` | Read library |

---

## AI SDK Integration

### `lib/ai.ts`

```typescript
import { createOpenAI } from '@ai-sdk/openai';

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const textModel = openai('gpt-4.5');
export const imageModel = openai.image('gpt-image-1');
```

### Text Generation — `generateObject`

Used for all structured JSON output (style directions, episode scripts):

```typescript
import { generateObject } from 'ai';
import { textModel } from '@/lib/ai';
import { DirectionOptionsSchema } from '@/lib/schemas';

const { object } = await generateObject({
  model: textModel,
  schema: DirectionOptionsSchema,
  prompt,
});
```

### Image Generation — `generateImage`

Used for all CREATE renders (concept panels, character refs, episode panels):

```typescript
import { generateImage } from 'ai';
import { imageModel } from '@/lib/ai';

const { image } = await generateImage({
  model: imageModel,
  prompt,
  size: '1024x1024',
  providerOptions: { openai: { quality: 'medium' } },
});
await fs.writeFile(targetAbsPath, Buffer.from(image.base64, 'base64'));
```

### Image Editing — AI SDK `generateImage` with reference + mask

AI SDK supports inpainting natively for `gpt-image-1`. The `ImageEditorModal` mask flow uses:

```typescript
import { generateImage } from 'ai';
import { imageModel } from '@/lib/ai';
import fs from 'fs';

const sourceBuffer = fs.readFileSync(sourceAbsPath);
const maskBuffer = fs.readFileSync(maskAbsPath);

const { images } = await generateImage({
  model: imageModel,
  prompt: {
    text: prompt,
    images: [sourceBuffer],
    mask: maskBuffer,   // Transparent areas = edit regions
  },
  size: '1024x1024',
  providerOptions: { openai: { quality: 'medium' } },
});
await fs.promises.writeFile(targetAbsPath, images[0].uint8Array);
```

No raw OpenAI SDK needed — AI SDK handles all image generation and editing.

### Style Reference

The selected concept panel's actual image is passed as a style reference via `prompt.images` on CREATE renders:

```typescript
const { images } = await generateImage({
  model: imageModel,
  prompt: {
    text: composedPrompt,       // includes style directives in text
    images: [styleRefBuffer],   // the selected concept panel image
  },
  size: '1024x1024',
});
```

`lib/imagePrompts.ts` also embeds the `scenePrompt` and `styleDirectives` in the text prompt for additional reinforcement.

---

## Job Queue — Trigger.dev

Image generation runs as Trigger.dev tasks on dedicated compute (outside Vercel functions). Text generation (`generateObject`) is fast enough to run inline in the API route — no queue needed.

### Flow

```
POST /api/generate (image job)
  → validate inputs
  → insert job row in Postgres (status: queued)
  → tasks.trigger("generate-image", { jobId, prompt, ... })
  → return { jobId } immediately

Trigger.dev worker picks up the task:
  → generateImage() via AI SDK
  → upload result to Vercel Blob
  → update job row in Postgres (status: done, blobUrl)
  → update artifact row in Postgres

Client polls GET /api/generate/[jobId]/status
  → SELECT from Postgres jobs table
  → returns { status, result? }
```

### Trigger.dev Task

```typescript
// trigger/generate-image.ts
import { task } from "@trigger.dev/sdk";
import { generateImage } from "ai";
import { openai } from "@ai-sdk/openai";
import { put } from "@vercel/blob";
import { db } from "@/lib/db";

export const generateImageTask = task({
  id: "generate-image",
  run: async (payload: GenerateImagePayload) => {
    await db.jobs.updateStatus(payload.jobId, "running");

    const promptInput = payload.styleRefBlobUrl
      ? { text: payload.prompt, images: [await fetchBuffer(payload.styleRefBlobUrl)] }
      : payload.prompt;

    const { images, providerMetadata } = await generateImage({
      model: openai.image("gpt-image-1"),
      prompt: promptInput,
      size: "1024x1024",
      providerOptions: { openai: { quality: "medium" } },
    });

    const { url } = await put(`artifacts/${payload.artifactId}/v${payload.versionN}.png`,
      images[0].uint8Array, { access: "public" });

    await db.artifacts.addVersion({ ...payload, blobUrl: url, providerMetadata });
    await db.jobs.updateStatus(payload.jobId, "done", { blobUrl: url });
  },
});
```

### 9-Panel Concept Generation

Uses `batch.triggerByTaskAndWait` to fire all 9 in parallel:

```typescript
const results = await batch.triggerByTaskAndWait(
  panels.map(p => ({ task: generateImageTask, payload: p }))
);
```

### Job Row Schema (Postgres)

```sql
CREATE TABLE jobs (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL,
  kind        TEXT NOT NULL,       -- 'image' | 'text'
  status      TEXT NOT NULL,       -- 'queued' | 'running' | 'done' | 'error'
  prompt      TEXT NOT NULL,
  model       TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  result      JSONB,               -- { blobUrl, versionN } on done
  error       TEXT,
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);
```

### Metadata Persisted per Artifact Version

Every generated version stores: `model`, `prompt`, `blob_url`, `provider_metadata` (from AI SDK), `size`, `quality`, `created_at`. Enables reproducibility and later edits.

---

## Data Model

Unchanged from v0.md spec. Key types:

```typescript
// Zod schemas in lib/schemas.ts, TypeScript types derived from them

const DirectionOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  tagline: z.string(),
  scenePrompt: z.string(),
});

const StoryBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(CharacterSchema),
  worldRules: z.array(WorldRuleSchema),
  factions: z.array(FactionSchema),
  seasonArc: z.string(),
});

const ArtBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(ArtCharacterSchema),
  locations: z.array(ArtLocationSchema),
  props: z.array(ArtPropSchema),
  styleDirectives: z.array(z.string()),
});

// All schemas exported from lib/schemas.ts and referenced by name in jobs
export const SCHEMA_REGISTRY = {
  DirectionOptions: z.object({ directions: z.array(DirectionOptionSchema).length(3) }),
  StoryBible: StoryBibleSchema,
  ArtBible: ArtBibleSchema,
  EpisodeScript: z.object({
    panels: z.array(z.object({
      panelNumber: z.number(),
      sceneDescription: z.string(),
      dialogue: z.array(z.object({ character: z.string(), text: z.string() })),
      caption: z.string().optional(),
      characterIds: z.array(z.string()),
      locationId: z.string().optional(),
    })),
  }),
};
```

---

## File Structure

```
mangastudio_v0/
├── app/
│   ├── page.tsx                          # Landing / series list
│   ├── [series]/
│   │   ├── layout.tsx                    # WizardHeader (reads stages registry)
│   │   └── [stage]/page.tsx              # Dynamic router → loads stage module
│   └── api/
│       ├── projects/route.ts
│       ├── projects/[slug]/route.ts
│       ├── generate/route.ts             # Unified text + image generation
│       ├── generate/[jobId]/status/route.ts
│       ├── image/serve/route.ts
│       ├── concept/[slug]/commit/route.ts
│       └── library/[slug]/route.ts
├── stages/                               # Plug-and-play stage modules
│   ├── index.ts                          # STAGES registry array
│   ├── story/
│   │   ├── config.ts
│   │   ├── page.tsx
│   │   └── prompts.ts
│   ├── world/
│   │   └── ...
│   ├── concept/
│   │   └── ...
│   ├── visuals/
│   │   └── ...
│   └── episode/
│       └── ...
├── trigger/
│   ├── generate-image.ts                 # Trigger.dev image generation task
│   └── generate-image-batch.ts          # Batch task for concept panel fan-out
├── lib/
│   ├── ai.ts                             # textModel, imageModel exports
│   ├── schemas.ts                        # All Zod schemas + SCHEMA_REGISTRY
│   ├── types.ts                          # Types derived from Zod schemas + Drizzle
│   ├── db.ts                             # Drizzle client + typed query helpers
│   ├── db/
│   │   └── schema.ts                     # Drizzle schema (series, artifacts, jobs, episodes)
│   ├── blob.ts                           # Vercel Blob helpers (upload, getUrl)
│   ├── generate.ts                       # Inline text generation (generateObject)
│   └── imagePrompts.ts                   # Style context injection for prompts
└── components/
    ├── ui/                               # shadcn/ui primitives
    ├── PromptPanel.tsx                   # Central AI action component
    ├── WizardHeader.tsx                  # Stage-aware, reads from stages/index.ts
    ├── GenerationResult.tsx              # Text or image result display
    └── ImageEditorModal.tsx              # Mask painting + EDIT mode
```

---

## Wizard Stages Summary

| # | Stage | Primary AI Action | AI SDK Function | Output |
|---|-------|------------------|-----------------|--------|
| 1 | Story | (form only, no AI) | — | `story_bible.json` |
| 2 | World | (form only, no AI) | — | `art_bible.json` |
| 3 | Concept | Generate 3 style directions → 9 panels | `generateObject` + `generateImage` | `style-ref` artifact |
| 4 | Visuals | Generate character + location refs | `generateImage` (+ `prompt.images` for style ref) | char/location artifacts |
| 5 | Episode | Script panels → generate images | `generateObject` (structured script) + `generateImage` | panel artifacts |

Note: `streamText` is not used in v0. Episode script generation uses `generateObject` with `EpisodeScript` schema (synchronous, returns full structured result). Streaming can be added in a future stage if the script takes too long.

---

## Data Storage

### Vercel Blob — Images

All generated images are stored in Vercel Blob with public access URLs:

```
artifacts/{artifactId}/v{n}.png        # generated image
artifacts/{artifactId}/v{n}.mask.png   # mask used for edit (if any)
```

`put()` from `@vercel/blob` returns a stable public URL stored in Postgres.

### Vercel Postgres — Structured Data

All structured data lives in Postgres. ORM: Drizzle (lightweight, TypeScript-first, works well with Vercel Postgres).

```sql
-- Series
CREATE TABLE series (
  slug        TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  title       TEXT NOT NULL,
  genre       TEXT[] NOT NULL,
  art_style   TEXT NOT NULL,
  logline     TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ DEFAULT now()
);

-- Story + Art Bible stored as JSONB columns on series
ALTER TABLE series ADD COLUMN story_bible JSONB;
ALTER TABLE series ADD COLUMN art_bible   JSONB;

-- Artifacts (library)
CREATE TABLE artifacts (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL REFERENCES series(slug),
  kind          TEXT NOT NULL,     -- 'image' | 'text' | ...
  image_kind    TEXT,              -- 'char' | 'location' | 'panel' | 'misc'
  subject_id    TEXT,
  display_name  TEXT NOT NULL,
  active_version INT NOT NULL DEFAULT 1,
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);

-- Artifact versions
CREATE TABLE artifact_versions (
  id                TEXT PRIMARY KEY,
  artifact_id       TEXT NOT NULL REFERENCES artifacts(id),
  n                 INT NOT NULL,
  blob_url          TEXT,          -- Vercel Blob URL (image versions)
  content           JSONB,         -- structured content (text versions)
  prompt            TEXT,
  composed_prompt   TEXT,
  model             TEXT,
  size              TEXT,
  quality           TEXT,
  provider_metadata JSONB,
  is_candidate      BOOLEAN DEFAULT false,
  parent_version    INT,
  created_at        TIMESTAMPTZ DEFAULT now(),
  UNIQUE(artifact_id, n)
);

-- Jobs (see Job Queue section above)
-- Episodes
CREATE TABLE episodes (
  id         TEXT PRIMARY KEY,
  slug       TEXT NOT NULL REFERENCES series(slug),
  title      TEXT NOT NULL,
  script     JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### `lib/db.ts`

Thin typed wrapper around Drizzle queries. No raw SQL in route handlers or tasks — all DB access goes through `lib/db.ts`.

---

## Environment Variables

```env
# AI
OPENAI_API_KEY=

# Trigger.dev
TRIGGER_SECRET_KEY=

# Vercel (auto-injected on Vercel, set manually for local dev)
POSTGRES_URL=
BLOB_READ_WRITE_TOKEN=

# Vercel Auth (auto-injected)
AUTH_SECRET=
```

## Constraints

- Requires Vercel deployment (Postgres + Blob + Auth are Vercel-native)
- Local dev: use `vercel env pull .env.local` to get credentials, `trigger dev` to run tasks locally
- No Codex CLI, no openai-oauth proxy
- No disk storage — all data in Postgres + Vercel Blob
- `streamText` not used in v0 (all text via `generateObject`)
