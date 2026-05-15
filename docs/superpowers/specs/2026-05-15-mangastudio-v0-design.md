# MangaStudio v0 — Design Spec

**Date:** 2026-05-15
**Status:** Approved

---

## Overview

MangaStudio v0 is a local-first web app that guides a creator from story idea to complete manga episode through a 5-stage wizard. It is a fresh rewrite of MangaMaker, replacing all subprocess-based AI (Codex CLI, openai-oauth proxy) with the Vercel AI SDK.

The app runs on `localhost:3333`. All project data lives on disk in a workspace directory.

---

## Core Design Principles

1. **Inputs visible** — every AI generation shows its composed prompt in an editable textarea before firing. No hidden background magic.
2. **Strong defaults** — prompts are pre-composed from story/art bible data. The user edits, not writes from scratch.
3. **Plug-and-play stages** — the wizard is config-driven. Adding a new stage = add a folder + one registry entry.
4. **Everything is text or image generation** — all AI actions flow through the same `PromptPanel` → `POST /api/generate` → poll pattern.
5. **One API key** — `OPENAI_API_KEY` in `.env.local`. No subprocesses, no proxy.

---

## Stack

| Concern | Choice |
|---------|--------|
| Framework | Next.js 15 (App Router), TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| AI text generation | Vercel AI SDK — `generateObject`, `streamText` |
| AI image generation | Vercel AI SDK — `generateImage` (OpenAI `gpt-image-1`) |
| Image editing (mask) | OpenAI SDK — `/v1/images/edits` (AI SDK doesn't support multi-image edit) |
| Text model | `gpt-4.5` via `@ai-sdk/openai` |
| Image model | `gpt-image-1` via `@ai-sdk/openai` |
| Schema validation | Zod (doubles as TypeScript types) |
| Storage | Local disk, workspace directory |
| Port | 3333 |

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

### How Dynamic Routing Works

`app/[series]/[stage]/page.tsx` receives the `stage` param and does a lookup:

```typescript
import { STAGES } from '@/stages/index';
import dynamic from 'next/dynamic';

export default async function StagePage({ params }: { params: { series: string; stage: string } }) {
  const found = STAGES.find(s => s.id === params.stage);
  if (!found) notFound();
  const StageComponent = dynamic(() => import(`@/stages/${params.stage}/page`));
  return <StageComponent slug={params.series} />;
}
```

Each stage page exports a default component that receives `{ slug: string }` as props.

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
  inputs: Array<{ label: string; value: string }>;
  defaultPrompt: string;          // From prompts.ts composer
  defaultModel: string;
  allowedModels: string[];
  onGenerate: (prompt: string, model: string) => void;
  loading: boolean;
};
```

---

## API Surface

### Unified Generation Endpoint

```
POST /api/generate
Body: {
  slug: string;
  kind: 'text' | 'image';
  prompt: string;                  // User-visible, possibly edited
  schema?: string;                 // Zod schema name (for text jobs)
  artifactMeta?: {
    imageKind?: ImageKind;
    subjectId?: string;
    displayName?: string;
    episodeId?: string;
  };
  styleRefArtifactId?: string;    // For image CREATE with style ref
  baseArtifactId?: string;        // For EDIT mode
  baseVersion?: number;
  variants?: number;
  maskBase64?: string;            // For mask-based image editing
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

### Image Editing — OpenAI SDK (EDIT mode only)

For the `ImageEditorModal` mask flow. AI SDK's `generateImage` is text-to-image only and does not support reference images or masks. This is the only place the raw OpenAI SDK is used:

```typescript
import OpenAI from 'openai';
const client = new OpenAI();

const result = await client.images.edit({
  model: 'gpt-image-1',
  image: fs.createReadStream(sourceAbsPath),
  mask: fs.createReadStream(maskAbsPath),
  prompt,
  size: '1024x1024',
});
```

### Style Reference

Style references are not passed as images to `generateImage` (not supported by the standard API). Instead, the selected concept panel's `scenePrompt` + art bible `styleDirectives` are prepended to every subsequent CREATE prompt. This is handled by `lib/imagePrompts.ts`:

```typescript
export function withStyleContext(basePrompt: string, styleRef: StyleRefContext): string {
  return `Style: ${styleRef.scenePrompt}. ${styleRef.directives.join('. ')}.\n\n${basePrompt}`;
}
```

---

## Job Queue

Handles both text and image jobs. Same disk-manifest + poll pattern.

```typescript
// lib/jobs.ts
type JobKind = 'text' | 'image';

type Job = {
  id: string;
  slug: string;
  kind: JobKind;
  status: 'queued' | 'running' | 'done' | 'error';
  prompt: string;
  schema?: string;          // text jobs
  artifactId: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  result?: unknown;
  error?: string;
};
```

Concurrency cap: 3 simultaneous jobs per project. Text jobs are fast (< 5s) so they rarely queue; image jobs (15–60s) are the primary queue consumer.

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
├── lib/
│   ├── ai.ts                             # textModel, imageModel exports
│   ├── schemas.ts                        # All Zod schemas + SCHEMA_REGISTRY
│   ├── types.ts                          # Types derived from Zod schemas
│   ├── workspace.ts                      # Workspace root, path helpers
│   ├── project.ts                        # Read/write project JSON files
│   ├── library.ts                        # library.json + file lock
│   ├── jobs.ts                           # Disk-based job queue (text + image)
│   ├── generate.ts                       # Job executor: generateObject / generateImage
│   └── imagePrompts.ts                   # Style context injection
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
| 4 | Visuals | Generate character + location refs | `generateImage` | char/location artifacts |
| 5 | Episode | Script + generate panels | `generateObject` + `streamText` + `generateImage` | panel artifacts |

---

## Constraints

- Local-only: single user, no auth, no cloud storage
- Workspace on disk; images stored as PNG files
- `OPENAI_API_KEY` required in `.env.local`
- Dev server: `next dev --turbopack -p 3333`
- No Codex CLI, no openai-oauth proxy subprocess
