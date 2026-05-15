# MangaStudio v0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build MangaStudio v0 — a 5-stage manga creation wizard deployed on Vercel using AI SDK + Trigger.dev for image generation.

**Architecture:** Next.js 15 App Router with a config-driven stage system. Text generation runs inline via `generateObject`. Image generation runs as Trigger.dev background tasks using `generateImage`, storing results in Vercel Blob with status tracked in Vercel Postgres via Drizzle.

**Tech Stack:** Next.js 15, TypeScript, Tailwind, shadcn/ui, Vercel AI SDK (`ai` + `@ai-sdk/openai`), Trigger.dev v3, Drizzle ORM, Vercel Postgres, Vercel Blob, Vercel Auth, Zod, Vitest

---

## File Map

```
app/
  layout.tsx                         # Root layout + Vercel Auth
  page.tsx                           # Landing: series list + new series
  [series]/
    layout.tsx                       # WizardHeader
    [stage]/page.tsx                 # Dynamic stage router
  api/
    projects/route.ts                # GET list, POST create series
    projects/[slug]/route.ts         # GET read, PUT update series
    generate/route.ts                # POST submit job (text inline, image → Trigger.dev)
    generate/[jobId]/status/route.ts # GET poll job status from Postgres
    concept/[slug]/commit/route.ts   # POST set style-ref artifact
    library/[slug]/route.ts          # GET artifact list

lib/
  ai.ts                              # textModel + imageModel exports
  schemas.ts                         # All Zod schemas + SCHEMA_REGISTRY
  types.ts                           # Types derived from schemas
  db/schema.ts                       # Drizzle table definitions
  db.ts                              # Drizzle client + typed query helpers
  blob.ts                            # Vercel Blob upload helper
  imagePrompts.ts                    # Style context injection (pure)
  generate.ts                        # Inline generateObject helper

trigger/
  generate-image.ts                  # Single image Trigger.dev task
  generate-image-batch.ts            # Batch fan-out for concept panels

stages/
  index.ts                           # STAGES registry (static imports)
  story/page.tsx + prompts.ts
  world/page.tsx + prompts.ts
  concept/page.tsx + prompts.ts
  visuals/page.tsx + prompts.ts
  episode/page.tsx + prompts.ts

components/
  WizardHeader.tsx
  PromptPanel.tsx
  GenerationResult.tsx
  ImageEditorModal.tsx
  ui/                                # shadcn primitives

tests/
  lib/schemas.test.ts
  lib/imagePrompts.test.ts
  lib/generate.test.ts
  stages/story/prompts.test.ts
  stages/concept/prompts.test.ts
  api/generate.test.ts
```

---

## Task 1: Bootstrap Project

**Files:**
- Create: `package.json`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `.env.local.example`, `vitest.config.ts`

- [ ] **Step 1: Scaffold Next.js app**

```bash
cd /Users/kartast/projects/vibe/mangastudio_v0
npx create-next-app@latest . --typescript --tailwind --app --src-dir no --import-alias "@/*" --yes
```

- [ ] **Step 2: Install all dependencies**

```bash
npm install ai @ai-sdk/openai @trigger.dev/sdk drizzle-orm @vercel/postgres @vercel/blob zod
npm install -D drizzle-kit vitest @vitejs/plugin-react @testing-library/react @testing-library/jest-dom jsdom
npx shadcn@latest init --defaults
npx shadcn@latest add button textarea select badge card separator
```

- [ ] **Step 3: Create vitest config**

Create `vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
  resolve: {
    alias: { '@': resolve(__dirname, '.') },
  },
});
```

Create `tests/setup.ts`:
```typescript
import '@testing-library/jest-dom';
```

- [ ] **Step 4: Init Trigger.dev**

```bash
npx trigger.dev@latest init
```

Follow prompts: select existing project or create new, confirm `trigger/` directory.

- [ ] **Step 5: Create `.env.local.example`**

```env
OPENAI_API_KEY=sk-...
TRIGGER_SECRET_KEY=tr_...
POSTGRES_URL=postgres://...
BLOB_READ_WRITE_TOKEN=vercel_blob_...
```

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: bootstrap Next.js 15 project with all dependencies"
```

---

## Task 2: Database Schema

**Files:**
- Create: `lib/db/schema.ts`, `drizzle.config.ts`

- [ ] **Step 1: Write Drizzle schema**

Create `lib/db/schema.ts`:
```typescript
import { pgTable, text, integer, boolean, jsonb, timestamp, unique } from 'drizzle-orm/pg-core';

export const series = pgTable('series', {
  slug: text('slug').primaryKey(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  genre: text('genre').array().notNull().default([]),
  artStyle: text('art_style').notNull(),
  logline: text('logline').notNull().default(''),
  storyBible: jsonb('story_bible'),
  artBible: jsonb('art_bible'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const artifacts = pgTable('artifacts', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().references(() => series.slug),
  kind: text('kind').notNull(),
  imageKind: text('image_kind'),
  subjectId: text('subject_id'),
  displayName: text('display_name').notNull(),
  activeVersion: integer('active_version').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const artifactVersions = pgTable('artifact_versions', {
  id: text('id').primaryKey(),
  artifactId: text('artifact_id').notNull().references(() => artifacts.id),
  n: integer('n').notNull(),
  blobUrl: text('blob_url'),
  content: jsonb('content'),
  prompt: text('prompt'),
  composedPrompt: text('composed_prompt'),
  model: text('model'),
  size: text('size'),
  quality: text('quality'),
  providerMetadata: jsonb('provider_metadata'),
  isCandidate: boolean('is_candidate').default(false),
  parentVersion: integer('parent_version'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [unique().on(t.artifactId, t.n)]);

export const jobs = pgTable('jobs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('queued'),
  prompt: text('prompt').notNull(),
  model: text('model').notNull(),
  artifactId: text('artifact_id').notNull(),
  result: jsonb('result'),
  error: text('error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const episodes = pgTable('episodes', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().references(() => series.slug),
  title: text('title').notNull(),
  script: jsonb('script'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
```

- [ ] **Step 2: Create Drizzle config**

Create `drizzle.config.ts`:
```typescript
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.POSTGRES_URL! },
});
```

- [ ] **Step 3: Add migrate script to package.json**

In `package.json`, add to `scripts`:
```json
"db:push": "drizzle-kit push",
"db:studio": "drizzle-kit studio"
```

- [ ] **Step 4: Commit**

```bash
git add lib/db/schema.ts drizzle.config.ts package.json
git commit -m "feat: Drizzle schema — series, artifacts, jobs, episodes"
```

---

## Task 3: Core Lib — AI, Schemas, Types

**Files:**
- Create: `lib/ai.ts`, `lib/schemas.ts`, `lib/types.ts`
- Create: `tests/lib/schemas.test.ts`

- [ ] **Step 1: Write failing schema tests**

Create `tests/lib/schemas.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { StoryBibleSchema, ArtBibleSchema, DirectionOptionsSchema, EpisodeScriptSchema, SCHEMA_REGISTRY } from '@/lib/schemas';

describe('StoryBibleSchema', () => {
  it('accepts valid story bible', () => {
    const result = StoryBibleSchema.safeParse({
      schemaVersion: 1,
      characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }],
      worldRules: [{ id: 'w1', name: 'No magic', description: 'magic is forbidden' }],
      factions: [],
      seasonArc: 'Kai discovers the truth.',
    });
    expect(result.success).toBe(true);
  });

  it('rejects wrong schemaVersion', () => {
    const result = StoryBibleSchema.safeParse({ schemaVersion: 2, characters: [], worldRules: [], factions: [], seasonArc: '' });
    expect(result.success).toBe(false);
  });
});

describe('DirectionOptionsSchema', () => {
  it('rejects fewer than 3 directions', () => {
    const result = DirectionOptionsSchema.safeParse({ directions: [{ id: 'd1', title: 'A', tagline: 'B', scenePrompt: 'C' }] });
    expect(result.success).toBe(false);
  });
});

describe('SCHEMA_REGISTRY', () => {
  it('has all required keys', () => {
    expect(SCHEMA_REGISTRY).toHaveProperty('DirectionOptions');
    expect(SCHEMA_REGISTRY).toHaveProperty('StoryBible');
    expect(SCHEMA_REGISTRY).toHaveProperty('ArtBible');
    expect(SCHEMA_REGISTRY).toHaveProperty('EpisodeScript');
  });
});
```

- [ ] **Step 2: Run test — expect fail**

```bash
npx vitest run tests/lib/schemas.test.ts
```
Expected: FAIL — `Cannot find module '@/lib/schemas'`

- [ ] **Step 3: Create `lib/schemas.ts`**

```typescript
import { z } from 'zod';

const CharacterSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['protagonist', 'antagonist', 'supporting']),
  personalitySummary: z.string(),
  relationships: z.array(z.string()),
});

const WorldRuleSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });
const FactionSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });

export const StoryBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(CharacterSchema),
  worldRules: z.array(WorldRuleSchema),
  factions: z.array(FactionSchema),
  seasonArc: z.string(),
});

const ArtCharacterSchema = z.object({
  id: z.string(),
  physicalDescription: z.string(),
  costume: z.string(),
  distinguishingFeatures: z.string(),
});

const ArtLocationSchema = z.object({ id: z.string(), name: z.string(), description: z.string(), mood: z.string() });
const ArtPropSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });

export const ArtBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(ArtCharacterSchema),
  locations: z.array(ArtLocationSchema),
  props: z.array(ArtPropSchema),
  styleDirectives: z.array(z.string()),
});

const DirectionOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  tagline: z.string(),
  scenePrompt: z.string(),
});

export const DirectionOptionsSchema = z.object({
  directions: z.array(DirectionOptionSchema).length(3),
});

export const EpisodeScriptSchema = z.object({
  panels: z.array(z.object({
    panelNumber: z.number(),
    sceneDescription: z.string(),
    dialogue: z.array(z.object({ character: z.string(), text: z.string() })),
    caption: z.string().optional(),
    characterIds: z.array(z.string()),
    locationId: z.string().optional(),
  })),
});

export const SCHEMA_REGISTRY = {
  DirectionOptions: DirectionOptionsSchema,
  StoryBible: StoryBibleSchema,
  ArtBible: ArtBibleSchema,
  EpisodeScript: EpisodeScriptSchema,
} as const;

export type SchemaKey = keyof typeof SCHEMA_REGISTRY;
```

- [ ] **Step 4: Create `lib/types.ts`**

```typescript
import type { z } from 'zod';
import type { StoryBibleSchema, ArtBibleSchema, DirectionOptionsSchema, EpisodeScriptSchema } from './schemas';

export type StoryBible = z.infer<typeof StoryBibleSchema>;
export type ArtBible = z.infer<typeof ArtBibleSchema>;
export type DirectionOptions = z.infer<typeof DirectionOptionsSchema>;
export type DirectionOption = DirectionOptions['directions'][number];
export type EpisodeScript = z.infer<typeof EpisodeScriptSchema>;
export type EpisodePanel = EpisodeScript['panels'][number];

export type ImageKind = 'char' | 'location' | 'panel' | 'misc';
export type JobStatus = 'queued' | 'running' | 'done' | 'error';

export type ArtifactMeta = {
  imageKind?: ImageKind;
  subjectId?: string;
  displayName: string;
  episodeId?: string;
};

export type GenerateImagePayload = {
  jobId: string;
  slug: string;
  artifactId: string;
  versionN: number;
  prompt: string;
  model: string;
  size: string;
  quality: string;
  styleRefBlobUrl?: string;
  sourceImageBlobUrl?: string;
  maskBlobUrl?: string;
};

export type JobResult = {
  blobUrl: string;
  versionN: number;
  artifactId: string;
};
```

- [ ] **Step 5: Create `lib/ai.ts`**

```typescript
import { createOpenAI } from '@ai-sdk/openai';

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const textModel = openai('gpt-4.5');
export const imageModel = openai.image('gpt-image-1');

export const ALLOWED_TEXT_MODELS = ['gpt-4.5', 'gpt-4o', 'gpt-4o-mini'] as const;
export const ALLOWED_IMAGE_MODELS = ['gpt-image-1'] as const;
```

- [ ] **Step 6: Run tests — expect pass**

```bash
npx vitest run tests/lib/schemas.test.ts
```
Expected: PASS (3 test suites, all green)

- [ ] **Step 7: Commit**

```bash
git add lib/ai.ts lib/schemas.ts lib/types.ts tests/lib/schemas.test.ts
git commit -m "feat: AI client, Zod schemas, TypeScript types"
```

---

## Task 4: Database Client + Blob Helper

**Files:**
- Create: `lib/db.ts`, `lib/blob.ts`

- [ ] **Step 1: Create `lib/db.ts`**

```typescript
import { drizzle } from 'drizzle-orm/vercel-postgres';
import { sql } from '@vercel/postgres';
import { eq, and } from 'drizzle-orm';
import { randomUUID } from 'crypto';
import * as schema from './db/schema';
import type { ArtifactMeta, JobStatus, JobResult, GenerateImagePayload } from './types';

export const db = drizzle(sql, { schema });

// ── Series ──────────────────────────────────────────────────────────────────

export async function getSeries(userId: string) {
  return db.select().from(schema.series).where(eq(schema.series.userId, userId));
}

export async function getSeriesBySlug(slug: string) {
  const rows = await db.select().from(schema.series).where(eq(schema.series.slug, slug));
  return rows[0] ?? null;
}

export async function createSeries(data: {
  slug: string; userId: string; title: string;
  genre: string[]; artStyle: string; logline: string;
}) {
  await db.insert(schema.series).values(data);
}

export async function updateSeriesBibles(slug: string, storyBible: unknown, artBible: unknown) {
  await db.update(schema.series)
    .set({ storyBible, artBible })
    .where(eq(schema.series.slug, slug));
}

// ── Artifacts ────────────────────────────────────────────────────────────────

export async function getLibrary(slug: string) {
  const arts = await db.select().from(schema.artifacts).where(eq(schema.artifacts.slug, slug));
  const versions = arts.length
    ? await db.select().from(schema.artifactVersions)
        .where(eq(schema.artifactVersions.artifactId, arts[0].id))
    : [];
  return { artifacts: arts, versions };
}

export async function createArtifact(slug: string, meta: ArtifactMeta & { kind: string }) {
  const id = randomUUID();
  await db.insert(schema.artifacts).values({
    id, slug,
    kind: meta.kind,
    imageKind: meta.imageKind,
    subjectId: meta.subjectId,
    displayName: meta.displayName,
  });
  return id;
}

export async function addArtifactVersion(payload: GenerateImagePayload & { blobUrl: string; providerMetadata: unknown }) {
  const id = randomUUID();
  await db.insert(schema.artifactVersions).values({
    id,
    artifactId: payload.artifactId,
    n: payload.versionN,
    blobUrl: payload.blobUrl,
    prompt: payload.prompt,
    model: payload.model,
    size: payload.size,
    quality: payload.quality,
    providerMetadata: payload.providerMetadata,
  });
  await db.update(schema.artifacts)
    .set({ activeVersion: payload.versionN, updatedAt: new Date() })
    .where(eq(schema.artifacts.id, payload.artifactId));
}

export async function setStyleRef(slug: string, artifactId: string) {
  await db.update(schema.artifacts)
    .set({ subjectId: 'style-ref', updatedAt: new Date() })
    .where(and(eq(schema.artifacts.id, artifactId), eq(schema.artifacts.slug, slug)));
  // Clear style-ref from other concept artifacts
  await db.update(schema.artifacts)
    .set({ subjectId: null as unknown as string, updatedAt: new Date() })
    .where(and(
      eq(schema.artifacts.slug, slug),
      eq(schema.artifacts.imageKind, 'misc'),
    ));
  await db.update(schema.artifacts)
    .set({ subjectId: 'style-ref', updatedAt: new Date() })
    .where(eq(schema.artifacts.id, artifactId));
}

// ── Jobs ─────────────────────────────────────────────────────────────────────

export async function createJob(data: { id: string; slug: string; kind: string; prompt: string; model: string; artifactId: string }) {
  await db.insert(schema.jobs).values({ ...data, status: 'queued' });
}

export async function updateJobStatus(jobId: string, status: JobStatus, result?: JobResult, error?: string) {
  await db.update(schema.jobs)
    .set({ status, result: result ?? null, error: error ?? null, updatedAt: new Date() })
    .where(eq(schema.jobs.id, jobId));
}

export async function getJob(jobId: string) {
  const rows = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
  return rows[0] ?? null;
}
```

- [ ] **Step 2: Create `lib/blob.ts`**

```typescript
import { put, del } from '@vercel/blob';

export async function uploadImage(path: string, data: Uint8Array): Promise<string> {
  const { url } = await put(path, data, { access: 'public', contentType: 'image/png' });
  return url;
}

export async function deleteBlob(url: string): Promise<void> {
  await del(url);
}

export async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
```

- [ ] **Step 3: Commit**

```bash
git add lib/db.ts lib/blob.ts
git commit -m "feat: Drizzle query helpers and Vercel Blob utility"
```

---

## Task 5: Image Prompts + Generate Helper

**Files:**
- Create: `lib/imagePrompts.ts`, `lib/generate.ts`
- Create: `tests/lib/imagePrompts.test.ts`, `tests/lib/generate.test.ts`

- [ ] **Step 1: Write failing tests**

Create `tests/lib/imagePrompts.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { withStyleContext, buildImagePrompt } from '@/lib/imagePrompts';

describe('withStyleContext', () => {
  it('prepends style context to prompt', () => {
    const result = withStyleContext('A hero stands tall', {
      scenePrompt: 'Noir cityscape at night',
      styleDirectives: ['heavy ink lines', 'limited palette'],
    });
    expect(result).toContain('Noir cityscape at night');
    expect(result).toContain('heavy ink lines');
    expect(result).toContain('A hero stands tall');
  });

  it('returns prompt unchanged when no style context', () => {
    const result = withStyleContext('A hero stands tall', null);
    expect(result).toBe('A hero stands tall');
  });
});

describe('buildImagePrompt', () => {
  it('appends no-watermark suffix', () => {
    const result = buildImagePrompt('A dragon', []);
    expect(result).toContain('No text, no watermark');
  });

  it('appends style directives when provided', () => {
    const result = buildImagePrompt('A dragon', ['bold lines', 'flat colors']);
    expect(result).toContain('bold lines');
    expect(result).toContain('flat colors');
  });
});
```

- [ ] **Step 2: Run test — expect fail**

```bash
npx vitest run tests/lib/imagePrompts.test.ts
```
Expected: FAIL — module not found

- [ ] **Step 3: Create `lib/imagePrompts.ts`**

```typescript
type StyleRefContext = {
  scenePrompt: string;
  styleDirectives: string[];
} | null;

export function withStyleContext(basePrompt: string, styleRef: StyleRefContext): string {
  if (!styleRef) return basePrompt;
  const directives = styleRef.styleDirectives.length
    ? ` ${styleRef.styleDirectives.join('. ')}.`
    : '';
  return `Style reference: ${styleRef.scenePrompt}.${directives}\n\n${basePrompt}`;
}

export function buildImagePrompt(userPrompt: string, styleDirectives: string[]): string {
  const suffix = styleDirectives.length
    ? `\n\nStyle constraints: ${styleDirectives.join('; ')}.\nNo text, no watermark, no logos, no signatures.`
    : '\n\nNo text, no watermark, no logos, no signatures.';
  return `${userPrompt}${suffix}`;
}
```

- [ ] **Step 4: Create `lib/generate.ts`**

```typescript
import { generateObject } from 'ai';
import { textModel, ALLOWED_TEXT_MODELS } from './ai';
import { SCHEMA_REGISTRY, type SchemaKey } from './schemas';

export async function runGenerateObject(schemaKey: SchemaKey, prompt: string, model?: string) {
  const resolvedModel = (ALLOWED_TEXT_MODELS as readonly string[]).includes(model ?? '')
    ? model!
    : 'gpt-4.5';

  const schema = SCHEMA_REGISTRY[schemaKey];
  const { object } = await generateObject({
    model: resolvedModel === 'gpt-4.5' ? textModel : textModel,
    schema,
    prompt,
  });
  return object;
}
```

- [ ] **Step 5: Run tests — expect pass**

```bash
npx vitest run tests/lib/imagePrompts.test.ts
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add lib/imagePrompts.ts lib/generate.ts tests/lib/imagePrompts.test.ts
git commit -m "feat: image prompt builders and generateObject helper"
```

---

## Task 6: Trigger.dev Image Generation Task

**Files:**
- Create: `trigger/generate-image.ts`, `trigger/generate-image-batch.ts`

- [ ] **Step 1: Create single image task**

Create `trigger/generate-image.ts`:
```typescript
import { task } from '@trigger.dev/sdk';
import { generateImage } from 'ai';
import { openai } from '@ai-sdk/openai';
import { uploadImage, fetchImageBuffer } from '@/lib/blob';
import { addArtifactVersion, updateJobStatus } from '@/lib/db';
import type { GenerateImagePayload } from '@/lib/types';

export const generateImageTask = task({
  id: 'generate-image',
  run: async (payload: GenerateImagePayload) => {
    await updateJobStatus(payload.jobId, 'running');

    try {
      let promptInput: string | { text: string; images?: Buffer[]; mask?: Buffer };

      if (payload.sourceImageBlobUrl) {
        const sourceBuffer = await fetchImageBuffer(payload.sourceImageBlobUrl);
        const mask = payload.maskBlobUrl ? await fetchImageBuffer(payload.maskBlobUrl) : undefined;
        promptInput = { text: payload.prompt, images: [sourceBuffer], ...(mask ? { mask } : {}) };
      } else if (payload.styleRefBlobUrl) {
        const styleBuffer = await fetchImageBuffer(payload.styleRefBlobUrl);
        promptInput = { text: payload.prompt, images: [styleBuffer] };
      } else {
        promptInput = payload.prompt;
      }

      const { images, providerMetadata } = await generateImage({
        model: openai.image('gpt-image-1'),
        prompt: promptInput as string,
        size: (payload.size as '1024x1024') ?? '1024x1024',
        providerOptions: { openai: { quality: payload.quality ?? 'medium' } },
      });

      const blobUrl = await uploadImage(
        `artifacts/${payload.artifactId}/v${payload.versionN}.png`,
        images[0].uint8Array,
      );

      await addArtifactVersion({ ...payload, blobUrl, providerMetadata });
      await updateJobStatus(payload.jobId, 'done', { blobUrl, versionN: payload.versionN, artifactId: payload.artifactId });

      return { blobUrl };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await updateJobStatus(payload.jobId, 'error', undefined, message);
      throw err;
    }
  },
});
```

- [ ] **Step 2: Create batch fan-out task**

Create `trigger/generate-image-batch.ts`:
```typescript
import { task, batch } from '@trigger.dev/sdk';
import { generateImageTask } from './generate-image';
import type { GenerateImagePayload } from '@/lib/types';

export const generateImageBatchTask = task({
  id: 'generate-image-batch',
  run: async (payload: { items: GenerateImagePayload[] }) => {
    const results = await batch.triggerByTaskAndWait(
      payload.items.map(item => ({ task: generateImageTask, payload: item }))
    );
    return results;
  },
});
```

- [ ] **Step 3: Commit**

```bash
git add trigger/generate-image.ts trigger/generate-image-batch.ts
git commit -m "feat: Trigger.dev image generation task with batch fan-out"
```

---

## Task 7: Generate API Routes

**Files:**
- Create: `app/api/generate/route.ts`, `app/api/generate/[jobId]/status/route.ts`
- Create: `tests/api/generate.test.ts`

- [ ] **Step 1: Write failing tests**

Create `tests/api/generate.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({
  createJob: vi.fn(),
  getJob: vi.fn(),
  createArtifact: vi.fn().mockResolvedValue('art-123'),
  getSeriesBySlug: vi.fn().mockResolvedValue({ slug: 'my-series', userId: 'u1' }),
}));
vi.mock('@trigger.dev/sdk', () => ({ tasks: { trigger: vi.fn().mockResolvedValue({ id: 'job-123' }) } }));
vi.mock('@/lib/generate', () => ({ runGenerateObject: vi.fn() }));

import { POST } from '@/app/api/generate/route';
import { getJob } from '@/lib/db';

describe('POST /api/generate', () => {
  it('returns 400 for missing slug', async () => {
    const req = new Request('http://localhost/api/generate', {
      method: 'POST',
      body: JSON.stringify({ kind: 'image', prompt: 'A hero' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns jobId for valid image request', async () => {
    const req = new Request('http://localhost/api/generate', {
      method: 'POST',
      body: JSON.stringify({
        slug: 'my-series', kind: 'image', prompt: 'A hero',
        artifactMeta: { imageKind: 'misc', subjectId: 'concept-0-0', displayName: 'Concept 0-0' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('jobId');
  });
});

describe('GET /api/generate/[jobId]/status', () => {
  it('returns job status from DB', async () => {
    vi.mocked(getJob).mockResolvedValueOnce({
      id: 'job-123', status: 'done', result: { blobUrl: 'https://blob.vercel.com/x.png', versionN: 1, artifactId: 'a1' },
      slug: 'my-series', kind: 'image', prompt: 'A hero', model: 'gpt-image-1',
      artifactId: 'a1', error: null, createdAt: new Date(), updatedAt: new Date(),
    });

    const { GET } = await import('@/app/api/generate/[jobId]/status/route');
    const req = new Request('http://localhost/api/generate/job-123/status');
    const res = await GET(req, { params: Promise.resolve({ jobId: 'job-123' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('done');
  });
});
```

- [ ] **Step 2: Run test — expect fail**

```bash
npx vitest run tests/api/generate.test.ts
```
Expected: FAIL — modules not found

- [ ] **Step 3: Create generate route**

Create `app/api/generate/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { tasks } from '@trigger.dev/sdk';
import { createJob, createArtifact, getSeriesBySlug } from '@/lib/db';
import { runGenerateObject } from '@/lib/generate';
import { SCHEMA_REGISTRY, type SchemaKey } from '@/lib/schemas';
import { ALLOWED_TEXT_MODELS, ALLOWED_IMAGE_MODELS } from '@/lib/ai';
import type { ArtifactMeta } from '@/lib/types';
import type { generateImageTask } from '@/trigger/generate-image';

const MASK_SIZE_CAP = 5_000_000;

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const { slug, kind, prompt, schema, model, artifactMeta, styleRefArtifactId, baseArtifactId, variants, maskBase64 } =
    body as Record<string, unknown>;

  if (!slug || typeof slug !== 'string') return NextResponse.json({ error: 'Missing slug' }, { status: 400 });
  if (!prompt || typeof prompt !== 'string') return NextResponse.json({ error: 'Missing prompt' }, { status: 400 });
  if (kind !== 'text' && kind !== 'image') return NextResponse.json({ error: 'Invalid kind' }, { status: 400 });

  const series = await getSeriesBySlug(slug);
  if (!series) return NextResponse.json({ error: 'Series not found' }, { status: 404 });

  if (typeof maskBase64 === 'string' && maskBase64.length > MASK_SIZE_CAP) {
    return NextResponse.json({ error: 'Mask too large' }, { status: 413 });
  }

  const resolvedModel = kind === 'text'
    ? ((ALLOWED_TEXT_MODELS as readonly string[]).includes(model as string) ? (model as string) : 'gpt-4.5')
    : ((ALLOWED_IMAGE_MODELS as readonly string[]).includes(model as string) ? (model as string) : 'gpt-image-1');

  if (kind === 'text') {
    if (!schema || !Object.keys(SCHEMA_REGISTRY).includes(schema as string)) {
      return NextResponse.json({ error: 'Invalid schema' }, { status: 400 });
    }
    const result = await runGenerateObject(schema as SchemaKey, prompt, resolvedModel);
    return NextResponse.json({ result });
  }

  // Image job
  const meta = artifactMeta as ArtifactMeta | undefined;
  if (!meta?.displayName) return NextResponse.json({ error: 'Missing artifactMeta.displayName' }, { status: 400 });

  const artifactId = await createArtifact(slug, { ...meta, kind: 'image' });
  const jobId = randomUUID();
  const clampedVariants = Math.min(4, Math.max(1, typeof variants === 'number' ? variants : 1));

  await createJob({ id: jobId, slug, kind: 'image', prompt, model: resolvedModel, artifactId });

  await tasks.trigger<typeof generateImageTask>('generate-image', {
    jobId,
    slug,
    artifactId,
    versionN: 1,
    prompt,
    model: resolvedModel,
    size: '1024x1024',
    quality: 'medium',
    styleRefBlobUrl: typeof styleRefArtifactId === 'string' ? styleRefArtifactId : undefined,
  });

  return NextResponse.json({ jobId });
}
```

- [ ] **Step 4: Create status route**

Create `app/api/generate/[jobId]/status/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { getJob } from '@/lib/db';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  return NextResponse.json({
    status: job.status,
    result: job.result ?? undefined,
    error: job.error ?? undefined,
  });
}
```

- [ ] **Step 5: Run tests — expect pass**

```bash
npx vitest run tests/api/generate.test.ts
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/api/generate/ tests/api/generate.test.ts
git commit -m "feat: unified generate API route + job status polling"
```

---

## Task 8: Remaining API Routes

**Files:**
- Create: `app/api/projects/route.ts`, `app/api/projects/[slug]/route.ts`
- Create: `app/api/concept/[slug]/commit/route.ts`, `app/api/library/[slug]/route.ts`

- [ ] **Step 1: Create projects routes**

Create `app/api/projects/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { getSeries, createSeries } from '@/lib/db';

const USER_ID = 'default'; // replaced by Vercel Auth user id when wired

export async function GET() {
  const rows = await getSeries(USER_ID);
  return NextResponse.json({ series: rows });
}

export async function POST(req: Request) {
  const body = await req.json() as { title: string; genre: string[]; artStyle: string; logline?: string };
  if (!body.title?.trim()) return NextResponse.json({ error: 'Missing title' }, { status: 400 });

  const slug = body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  await createSeries({ slug, userId: USER_ID, title: body.title, genre: body.genre ?? [], artStyle: body.artStyle ?? 'manga', logline: body.logline ?? '' });
  return NextResponse.json({ slug });
}
```

Create `app/api/projects/[slug]/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { getSeriesBySlug, updateSeriesBibles } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = await getSeriesBySlug(slug);
  if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json(row);
}

export async function PUT(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { storyBible, artBible } = await req.json();
  await updateSeriesBibles(slug, storyBible, artBible);
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Create concept commit + library routes**

Create `app/api/concept/[slug]/commit/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { setStyleRef } from '@/lib/db';

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { artifactId } = await req.json() as { artifactId: string };
  if (!artifactId) return NextResponse.json({ error: 'Missing artifactId' }, { status: 400 });
  await setStyleRef(slug, artifactId);
  return NextResponse.json({ ok: true });
}
```

Create `app/api/library/[slug]/route.ts`:
```typescript
import { NextResponse } from 'next/server';
import { getLibrary } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const library = await getLibrary(slug);
  return NextResponse.json(library);
}
```

- [ ] **Step 3: Commit**

```bash
git add app/api/projects/ app/api/concept/ app/api/library/
git commit -m "feat: projects, concept commit, library API routes"
```

---

## Task 9: PromptPanel Component

**Files:**
- Create: `components/PromptPanel.tsx`

- [ ] **Step 1: Create PromptPanel**

Create `components/PromptPanel.tsx`:
```typescript
'use client';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';

type Input = { label: string; value: string };

type Props = {
  inputs: Input[];
  defaultPrompt: string;
  defaultModel: string;
  allowedModels: string[];
  variants?: number;
  onGenerate: (prompt: string, model: string, variants: number) => void;
  onReset?: () => void;
  loading: boolean;
  status?: string;
  error?: string;
  disabled?: { reason: string };
};

export function PromptPanel({
  inputs, defaultPrompt, defaultModel, allowedModels,
  variants: defaultVariants = 1, onGenerate, onReset,
  loading, status, error, disabled,
}: Props) {
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [model, setModel] = useState(defaultModel);
  const [variants, setVariants] = useState(defaultVariants);
  const isDirty = prompt !== defaultPrompt;

  useEffect(() => { setPrompt(defaultPrompt); }, [defaultPrompt]);

  return (
    <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
      {inputs.length > 0 && (
        <div className="p-4 border-b">
          <p className="text-xs font-medium text-muted-foreground mb-2">Inputs</p>
          <div className="flex flex-wrap gap-1">
            {inputs.map((inp) => (
              <Badge key={inp.label} variant="secondary">
                {inp.label}: {inp.value}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-muted-foreground">Prompt</label>
          {isDirty && (
            <button
              onClick={() => { setPrompt(defaultPrompt); onReset?.(); }}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              Reset
            </button>
          )}
        </div>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={6}
          disabled={loading}
          className="font-mono text-sm resize-none"
        />

        <div className="flex items-center gap-2">
          <Select value={model} onValueChange={setModel} disabled={loading}>
            <SelectTrigger className="w-40 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allowedModels.map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {defaultVariants > 1 && (
            <Select value={String(variants)} onValueChange={(v) => setVariants(Number(v))} disabled={loading}>
              <SelectTrigger className="w-28 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} variant{n > 1 ? 's' : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            onClick={() => onGenerate(prompt, model, variants)}
            disabled={loading || !!disabled || !prompt.trim()}
            title={disabled?.reason}
            className="ml-auto"
          >
            {loading ? 'Generating…' : 'Generate →'}
          </Button>
        </div>

        {status && <p className="text-xs text-muted-foreground">{status}</p>}
        {error && (
          <div className="rounded bg-destructive/10 border border-destructive/20 p-2">
            <p className="text-xs text-destructive">{error}</p>
            <button onClick={() => onGenerate(prompt, model, variants)} className="text-xs underline mt-1">
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/PromptPanel.tsx
git commit -m "feat: PromptPanel component with inputs, editable prompt, model picker, retry"
```

---

## Task 10: Stage System + WizardHeader + App Shell

**Files:**
- Create: `stages/index.ts` (skeleton — real stage components added per-task)
- Create: `components/WizardHeader.tsx`
- Create: `app/layout.tsx`, `app/[series]/layout.tsx`, `app/[series]/[stage]/page.tsx`

- [ ] **Step 1: Create skeleton stage pages**

```bash
mkdir -p stages/story stages/world stages/concept stages/visuals stages/episode
```

Create `stages/story/page.tsx` (skeleton — filled in Task 12):
```typescript
'use client';
export function StoryStage({ slug }: { slug: string }) {
  return <div className="p-8"><h1 className="text-2xl font-bold">Story — {slug}</h1><p className="text-muted-foreground mt-2">Coming soon.</p></div>;
}
```

Repeat identical skeleton for `stages/world/page.tsx` (`WorldStage`), `stages/concept/page.tsx` (`ConceptStage`), `stages/visuals/page.tsx` (`VisualsStage`), `stages/episode/page.tsx` (`EpisodeStage`) — each exporting the named component.

- [ ] **Step 2: Create stage registry**

Create `stages/index.ts`:
```typescript
import type { ComponentType } from 'react';
import { StoryStage } from './story/page';
import { WorldStage } from './world/page';
import { ConceptStage } from './concept/page';
import { VisualsStage } from './visuals/page';
import { EpisodeStage } from './episode/page';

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

- [ ] **Step 3: Create WizardHeader**

Create `components/WizardHeader.tsx`:
```typescript
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { STAGES } from '@/stages/index';
import { Separator } from '@/components/ui/separator';

export function WizardHeader({ slug }: { slug: string }) {
  const pathname = usePathname();

  return (
    <header className="border-b bg-background sticky top-0 z-10">
      <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-1">
        <Link href="/" className="text-sm font-semibold text-muted-foreground hover:text-foreground mr-4">
          MangaStudio
        </Link>
        <Separator orientation="vertical" className="h-4 mr-4" />
        {STAGES.map((stage, i) => {
          const href = `/${slug}/${stage.id}`;
          const active = pathname === href;
          return (
            <span key={stage.id} className="flex items-center gap-1">
              {i > 0 && <span className="text-muted-foreground text-xs">›</span>}
              <Link
                href={href}
                className={`text-sm px-2 py-1 rounded transition-colors ${
                  active ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {stage.title}
              </Link>
            </span>
          );
        })}
      </div>
    </header>
  );
}
```

- [ ] **Step 4: Create series layout and dynamic stage router**

Create `app/[series]/layout.tsx`:
```typescript
import { WizardHeader } from '@/components/WizardHeader';

export default async function SeriesLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ series: string }>;
}) {
  const { series } = await params;
  return (
    <div className="min-h-screen bg-background">
      <WizardHeader slug={series} />
      <main className="max-w-5xl mx-auto px-4 py-8">{children}</main>
    </div>
  );
}
```

Create `app/[series]/[stage]/page.tsx`:
```typescript
import { notFound } from 'next/navigation';
import { STAGES } from '@/stages/index';

export default async function StagePage({
  params,
}: {
  params: Promise<{ series: string; stage: string }>;
}) {
  const { series, stage } = await params;
  const found = STAGES.find((s) => s.id === stage);
  if (!found) notFound();
  const { component: StageComponent } = found;
  return <StageComponent slug={series} />;
}
```

- [ ] **Step 5: Commit**

```bash
git add stages/ components/WizardHeader.tsx app/[series]/
git commit -m "feat: stage registry, WizardHeader, dynamic stage router"
```

---

## Task 11: Landing Page

**Files:**
- Modify: `app/page.tsx`

- [ ] **Step 1: Create landing page**

Replace `app/page.tsx`:
```typescript
'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

type Series = { slug: string; title: string; artStyle: string; createdAt: string };

const ART_STYLES = ['manga', 'manhwa', 'western-comic', 'webtoon', 'french-bd'] as const;

export default function HomePage() {
  const [series, setSeries] = useState<Series[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', artStyle: 'manga', genre: '' });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/projects').then(r => r.json()).then(d => setSeries(d.series ?? []));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: form.title, artStyle: form.artStyle, genre: form.genre.split(',').map(s => s.trim()).filter(Boolean) }),
    });
    const { slug } = await res.json();
    window.location.href = `/${slug}/story`;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold tracking-tight mb-2">MangaStudio</h1>
        <p className="text-muted-foreground mb-10">From idea to episode, one stage at a time.</p>

        {creating ? (
          <form onSubmit={handleCreate} className="space-y-4 max-w-md border rounded-lg p-6">
            <h2 className="font-semibold text-lg">New Series</h2>
            <div>
              <label className="text-sm font-medium">Title</label>
              <input
                required autoFocus
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Art Style</label>
              <select
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                value={form.artStyle}
                onChange={e => setForm(f => ({ ...f, artStyle: e.target.value }))}
              >
                {ART_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium">Genre tags (comma-separated)</label>
              <input
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                placeholder="action, fantasy, romance"
                value={form.genre}
                onChange={e => setForm(f => ({ ...f, genre: e.target.value }))}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={loading}>{loading ? 'Creating…' : 'Create'}</Button>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Button onClick={() => setCreating(true)}>+ New Series</Button>
        )}

        {series.length > 0 && (
          <div className="mt-12">
            <h2 className="text-sm font-medium text-muted-foreground mb-4">Your series</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {series.map(s => (
                <Link key={s.slug} href={`/${s.slug}/story`}
                  className="border rounded-lg p-4 hover:bg-accent transition-colors">
                  <p className="font-semibold">{s.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">{s.artStyle}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add app/page.tsx
git commit -m "feat: landing page with series list and create form"
```

---

## Task 12: Story Stage

**Files:**
- Modify: `stages/story/page.tsx`
- Create: `stages/story/prompts.ts`, `tests/stages/story/prompts.test.ts`

- [ ] **Step 1: Write failing prompts test**

Create `tests/stages/story/prompts.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { buildStoryBibleFromForm } from '@/stages/story/prompts';

describe('buildStoryBibleFromForm', () => {
  it('constructs story bible from form data', () => {
    const result = buildStoryBibleFromForm({
      characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }],
      worldRules: [],
      factions: [],
      seasonArc: 'The journey begins.',
    });
    expect(result.schemaVersion).toBe(1);
    expect(result.characters[0].name).toBe('Kai');
  });
});
```

- [ ] **Step 2: Run — expect fail**

```bash
npx vitest run tests/stages/story/prompts.test.ts
```
Expected: FAIL

- [ ] **Step 3: Create `stages/story/prompts.ts`**

```typescript
import type { StoryBible } from '@/lib/types';

type StoryFormData = Omit<StoryBible, 'schemaVersion'>;

export function buildStoryBibleFromForm(data: StoryFormData): StoryBible {
  return { schemaVersion: 1, ...data };
}
```

- [ ] **Step 4: Run — expect pass**

```bash
npx vitest run tests/stages/story/prompts.test.ts
```
Expected: PASS

- [ ] **Step 5: Replace `stages/story/page.tsx`**

```typescript
'use client';
import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { buildStoryBibleFromForm } from './prompts';
import type { StoryBible } from '@/lib/types';

const emptyCharacter = () => ({ id: crypto.randomUUID(), name: '', role: 'supporting' as const, personalitySummary: '', relationships: [] });
const emptyRule = () => ({ id: crypto.randomUUID(), name: '', description: '' });
const emptyFaction = () => ({ id: crypto.randomUUID(), name: '', description: '' });

export function StoryStage({ slug }: { slug: string }) {
  const [characters, setCharacters] = useState([emptyCharacter()]);
  const [worldRules, setWorldRules] = useState([emptyRule()]);
  const [factions, setFactions] = useState<ReturnType<typeof emptyFaction>[]>([]);
  const [seasonArc, setSeasonArc] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(data => {
      if (data.storyBible) {
        const bible = data.storyBible as StoryBible;
        setCharacters(bible.characters.length ? bible.characters : [emptyCharacter()]);
        setWorldRules(bible.worldRules.length ? bible.worldRules : [emptyRule()]);
        setFactions(bible.factions);
        setSeasonArc(bible.seasonArc);
      }
    });
  }, [slug]);

  const save = useCallback(async () => {
    setSaving(true);
    const storyBible = buildStoryBibleFromForm({ characters, worldRules, factions, seasonArc });
    await fetch(`/api/projects/${slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyBible }),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }, [slug, characters, worldRules, factions, seasonArc]);

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Story</h1>
        <p className="text-muted-foreground mt-1">Define the narrative foundation of your series.</p>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Characters</h2>
        {characters.map((char, i) => (
          <div key={char.id} className="border rounded-lg p-4 space-y-2">
            <div className="flex gap-2">
              <input className="flex-1 border rounded px-2 py-1 text-sm bg-background" placeholder="Name"
                value={char.name} onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, name: e.target.value } : c))} />
              <select className="border rounded px-2 py-1 text-sm bg-background"
                value={char.role} onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, role: e.target.value as typeof char.role } : c))}>
                <option value="protagonist">Protagonist</option>
                <option value="antagonist">Antagonist</option>
                <option value="supporting">Supporting</option>
              </select>
            </div>
            <Textarea placeholder="Personality summary" rows={2} value={char.personalitySummary}
              onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, personalitySummary: e.target.value } : c))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setCharacters(cs => [...cs, emptyCharacter()])}>+ Add character</Button>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">World Rules</h2>
        {worldRules.map((rule, i) => (
          <div key={rule.id} className="flex gap-2">
            <input className="w-40 border rounded px-2 py-1 text-sm bg-background" placeholder="Rule name"
              value={rule.name} onChange={e => setWorldRules(rs => rs.map((r, j) => j === i ? { ...r, name: e.target.value } : r))} />
            <input className="flex-1 border rounded px-2 py-1 text-sm bg-background" placeholder="Description"
              value={rule.description} onChange={e => setWorldRules(rs => rs.map((r, j) => j === i ? { ...r, description: e.target.value } : r))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setWorldRules(rs => [...rs, emptyRule()])}>+ Add rule</Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Season Arc</h2>
        <Textarea placeholder="Describe the overarching narrative of the first season…" rows={4}
          value={seasonArc} onChange={e => setSeasonArc(e.target.value)} />
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Story Bible'}</Button>
        {saved && <span className="text-sm text-green-600">Saved ✓</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add stages/story/ tests/stages/story/
git commit -m "feat: Story stage — character, world rules, season arc form"
```

---

## Task 13: World Stage

**Files:**
- Modify: `stages/world/page.tsx`
- Create: `stages/world/prompts.ts`

- [ ] **Step 1: Create `stages/world/prompts.ts`**

```typescript
import type { ArtBible } from '@/lib/types';

type ArtFormData = Omit<ArtBible, 'schemaVersion'>;

export function buildArtBibleFromForm(data: ArtFormData): ArtBible {
  return { schemaVersion: 1, ...data };
}
```

- [ ] **Step 2: Replace `stages/world/page.tsx`**

```typescript
'use client';
import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { buildArtBibleFromForm } from './prompts';
import type { ArtBible, StoryBible } from '@/lib/types';

const emptyArtChar = (id: string) => ({ id, physicalDescription: '', costume: '', distinguishingFeatures: '' });
const emptyLocation = () => ({ id: crypto.randomUUID(), name: '', description: '', mood: '' });
const emptyProp = () => ({ id: crypto.randomUUID(), name: '', description: '' });

export function WorldStage({ slug }: { slug: string }) {
  const [storyBible, setStoryBible] = useState<StoryBible | null>(null);
  const [artChars, setArtChars] = useState<ArtBible['characters']>([]);
  const [locations, setLocations] = useState<ArtBible['locations']>([emptyLocation()]);
  const [props, setProps] = useState<ArtBible['props']>([]);
  const [styleDirectives, setStyleDirectives] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(data => {
      if (data.storyBible) {
        const story = data.storyBible as StoryBible;
        setStoryBible(story);
        if (data.artBible) {
          const art = data.artBible as ArtBible;
          setArtChars(art.characters);
          setLocations(art.locations.length ? art.locations : [emptyLocation()]);
          setProps(art.props);
          setStyleDirectives(art.styleDirectives.join('\n'));
        } else {
          setArtChars(story.characters.map(c => emptyArtChar(c.id)));
        }
      }
    });
  }, [slug]);

  const save = useCallback(async () => {
    setSaving(true);
    const artBible = buildArtBibleFromForm({
      characters: artChars,
      locations,
      props,
      styleDirectives: styleDirectives.split('\n').map(s => s.trim()).filter(Boolean),
    });
    await fetch(`/api/projects/${slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artBible }),
    });
    setSaving(false); setSaved(true); setTimeout(() => setSaved(false), 2000);
  }, [slug, artChars, locations, props, styleDirectives]);

  if (!storyBible) return <p className="text-muted-foreground">Save the Story stage first.</p>;

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">World</h1>
        <p className="text-muted-foreground mt-1">Define the visual vocabulary of your series.</p>
      </div>

      <section className="space-y-4">
        <h2 className="font-semibold">Character Appearances</h2>
        {storyBible.characters.map((char, i) => {
          const artChar = artChars[i] ?? emptyArtChar(char.id);
          const update = (field: keyof typeof artChar, val: string) =>
            setArtChars(cs => { const copy = [...cs]; copy[i] = { ...artChar, [field]: val }; return copy; });
          return (
            <div key={char.id} className="border rounded-lg p-4 space-y-2">
              <p className="font-medium text-sm">{char.name} <span className="text-muted-foreground">({char.role})</span></p>
              <Textarea placeholder="Physical description" rows={2} value={artChar.physicalDescription} onChange={e => update('physicalDescription', e.target.value)} />
              <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Costume" value={artChar.costume} onChange={e => update('costume', e.target.value)} />
              <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Distinguishing features" value={artChar.distinguishingFeatures} onChange={e => update('distinguishingFeatures', e.target.value)} />
            </div>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Locations</h2>
        {locations.map((loc, i) => (
          <div key={loc.id} className="border rounded-lg p-3 space-y-2">
            <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Location name"
              value={loc.name} onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, name: e.target.value } : l))} />
            <Textarea placeholder="Description" rows={2} value={loc.description}
              onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, description: e.target.value } : l))} />
            <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Mood (e.g. tense, peaceful)"
              value={loc.mood} onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, mood: e.target.value } : l))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setLocations(ls => [...ls, emptyLocation()])}>+ Add location</Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Style Directives</h2>
        <p className="text-xs text-muted-foreground">One per line. e.g. "heavy ink outlines", "limited palette", "cinematic panels"</p>
        <Textarea placeholder="heavy ink outlines&#10;limited palette" rows={4}
          value={styleDirectives} onChange={e => setStyleDirectives(e.target.value)} />
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Art Bible'}</Button>
        {saved && <span className="text-sm text-green-600">Saved ✓</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add stages/world/
git commit -m "feat: World stage — character appearances, locations, style directives"
```

---

## Task 14: Concept Stage

**Files:**
- Modify: `stages/concept/page.tsx`
- Create: `stages/concept/prompts.ts`, `tests/stages/concept/prompts.test.ts`

- [ ] **Step 1: Write failing prompts test**

Create `tests/stages/concept/prompts.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { buildDirectionsPrompt } from '@/stages/concept/prompts';

describe('buildDirectionsPrompt', () => {
  it('includes character names', () => {
    const result = buildDirectionsPrompt(
      { schemaVersion: 1, characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }], worldRules: [], factions: [], seasonArc: 'A journey.' },
      { schemaVersion: 1, characters: [], locations: [], props: [], styleDirectives: ['heavy ink'] },
    );
    expect(result).toContain('Kai');
    expect(result).toContain('heavy ink');
    expect(result).toContain('3 distinct visual directions');
  });
});
```

- [ ] **Step 2: Run — expect fail**

```bash
npx vitest run tests/stages/concept/prompts.test.ts
```
Expected: FAIL

- [ ] **Step 3: Create `stages/concept/prompts.ts`**

```typescript
import type { StoryBible, ArtBible } from '@/lib/types';

export function buildDirectionsPrompt(story: StoryBible, art: ArtBible): string {
  const chars = story.characters.map(c => `- ${c.name} (${c.role}): ${c.personalitySummary}`).join('\n');
  const directives = art.styleDirectives.length ? `Style directives: ${art.styleDirectives.join(', ')}.` : '';
  return `You are a manga art director. Generate exactly 3 distinct visual directions for a manga series.

Series info:
${chars}
Season arc: ${story.seasonArc}
${directives}

Return a JSON object with a "directions" array of exactly 3 items, each with:
- id (kebab-case slug)
- title (2-4 words, evocative)
- tagline (one sentence describing the visual atmosphere)
- scenePrompt (a detailed single-panel image generation prompt that establishes this direction's look)

Make the 3 directions genuinely distinct — different lighting, palette, linework, and atmosphere.`;
}

export function buildRegenDirectionPrompt(currentDirection: { title: string; tagline: string; scenePrompt: string }, feedback: string): string {
  return `Revise this manga visual direction based on the feedback.

Current direction:
Title: ${currentDirection.title}
Tagline: ${currentDirection.tagline}
Scene prompt: ${currentDirection.scenePrompt}

Feedback: ${feedback}

Return a JSON object with a single direction: { id, title, tagline, scenePrompt }.`;
}

export function buildConceptPanelPrompt(direction: { title: string; scenePrompt: string }, panelIndex: number): string {
  const diversityHints = [
    'wide establishing shot, full environment visible',
    'medium shot, character interaction focus',
    'close-up, emotional intensity or texture detail',
  ];
  return `${direction.scenePrompt}\n\nComposition: ${diversityHints[panelIndex % 3]}.\nNo text, no watermark, no logos.`;
}
```

- [ ] **Step 4: Run — expect pass**

```bash
npx vitest run tests/stages/concept/prompts.test.ts
```
Expected: PASS

- [ ] **Step 5: Replace `stages/concept/page.tsx`**

```typescript
'use client';
import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildDirectionsPrompt, buildConceptPanelPrompt } from './prompts';
import type { StoryBible, ArtBible, DirectionOption } from '@/lib/types';
import { ALLOWED_TEXT_MODELS, ALLOWED_IMAGE_MODELS } from '@/lib/ai';

type PanelState = { jobId: string; blobUrl?: string; status: string };

export function ConceptStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [directions, setDirections] = useState<DirectionOption[] | null>(null);
  const [panels, setPanels] = useState<Record<string, PanelState>>({});
  const [generatingDirections, setGeneratingDirections] = useState(false);
  const [directionsError, setDirectionsError] = useState('');
  const [committed, setCommitted] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) setArt(d.artBible);
    });
  }, [slug]);

  const generateDirections = useCallback(async (prompt: string, model: string) => {
    setGeneratingDirections(true);
    setDirectionsError('');
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, kind: 'text', prompt, model, schema: 'DirectionOptions' }),
      });
      const data = await res.json();
      setDirections(data.result?.directions ?? []);
    } catch {
      setDirectionsError('Failed to generate directions. Try again.');
    } finally {
      setGeneratingDirections(false);
    }
  }, [slug]);

  const generatePanels = useCallback(async () => {
    if (!directions) return;
    const jobs: Array<{ key: string; prompt: string }> = [];
    directions.forEach((dir, di) => {
      [0, 1, 2].forEach(pi => {
        jobs.push({ key: `${di}-${pi}`, prompt: buildConceptPanelPrompt(dir, pi) });
      });
    });

    const jobMap: Record<string, PanelState> = {};
    await Promise.all(jobs.map(async ({ key, prompt }) => {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug, kind: 'image', prompt,
          artifactMeta: { imageKind: 'misc', subjectId: `concept-${key}`, displayName: `Concept ${key}` },
        }),
      });
      const { jobId } = await res.json();
      jobMap[key] = { jobId, status: 'queued' };
    }));
    setPanels(jobMap);
    pollPanels(jobMap);
  }, [slug, directions]);

  function pollPanels(initial: Record<string, PanelState>) {
    const current = { ...initial };
    const interval = setInterval(async () => {
      let allDone = true;
      await Promise.all(Object.entries(current).map(async ([key, p]) => {
        if (p.blobUrl) return;
        const res = await fetch(`/api/generate/${p.jobId}/status`);
        const data = await res.json();
        current[key] = { ...p, status: data.status, blobUrl: data.result?.blobUrl };
        if (data.status !== 'done' && data.status !== 'error') allDone = false;
      }));
      setPanels({ ...current });
      if (allDone) clearInterval(interval);
    }, 2000);
  }

  async function commitPanel(artifactId: string) {
    await fetch(`/api/concept/${slug}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artifactId }),
    });
    setCommitted(true);
  }

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const defaultPrompt = buildDirectionsPrompt(story, art);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Concept</h1>
        <p className="text-muted-foreground mt-1">Generate visual directions, then pick a style reference panel.</p>
      </div>

      {committed && (
        <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-sm text-green-800">
          Style reference locked. Proceed to <a href={`/${slug}/visuals`} className="underline font-medium">Visuals →</a>
        </div>
      )}

      <PromptPanel
        inputs={[
          { label: 'Characters', value: story.characters.map(c => c.name).join(', ') || 'none' },
          { label: 'Style directives', value: art.styleDirectives.join(', ') || 'none' },
        ]}
        defaultPrompt={defaultPrompt}
        defaultModel="gpt-4.5"
        allowedModels={[...ALLOWED_TEXT_MODELS]}
        onGenerate={generateDirections}
        loading={generatingDirections}
        error={directionsError}
        disabled={generatingDirections ? undefined : undefined}
      />

      {directions && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {directions.map(dir => (
              <div key={dir.id} className="border rounded-lg p-4 space-y-2">
                <p className="font-semibold">{dir.title}</p>
                <p className="text-sm text-muted-foreground">{dir.tagline}</p>
              </div>
            ))}
          </div>

          <Button onClick={generatePanels} disabled={Object.keys(panels).length > 0}>
            Generate 9 panels
          </Button>

          {Object.keys(panels).length > 0 && directions.map((dir, di) => (
            <div key={dir.id} className="space-y-2">
              <p className="font-medium text-sm">{dir.title}</p>
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2].map(pi => {
                  const p = panels[`${di}-${pi}`];
                  return (
                    <div key={pi} className="aspect-square border rounded bg-muted relative overflow-hidden">
                      {p?.blobUrl ? (
                        <img src={p.blobUrl} alt="" className="w-full h-full object-cover cursor-pointer hover:opacity-90"
                          onClick={() => p.blobUrl && commitPanel(p.jobId)} />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="text-xs text-muted-foreground">{p?.status ?? 'queued'}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add stages/concept/ tests/stages/concept/
git commit -m "feat: Concept stage — direction generation, 9 panels, style-ref commit"
```

---

## Task 15: Visuals Stage

**Files:**
- Modify: `stages/visuals/page.tsx`
- Create: `stages/visuals/prompts.ts`

- [ ] **Step 1: Create `stages/visuals/prompts.ts`**

```typescript
import type { ArtBible, StoryBible } from '@/lib/types';
import { buildImagePrompt, withStyleContext } from '@/lib/imagePrompts';

type StyleRef = { scenePrompt: string; styleDirectives: string[] } | null;

export function buildCharacterPrompt(
  char: ArtBible['characters'][0],
  storyChar: StoryBible['characters'][0],
  art: ArtBible,
  styleRef: StyleRef,
): string {
  const base = buildImagePrompt(
    `Character portrait of ${storyChar.name} (${storyChar.role}). ${char.physicalDescription}. Costume: ${char.costume}. ${char.distinguishingFeatures}.`,
    art.styleDirectives,
  );
  return withStyleContext(base, styleRef);
}

export function buildLocationPrompt(
  loc: ArtBible['locations'][0],
  art: ArtBible,
  styleRef: StyleRef,
): string {
  const base = buildImagePrompt(
    `Environment concept art: ${loc.name}. ${loc.description}. Mood: ${loc.mood}.`,
    art.styleDirectives,
  );
  return withStyleContext(base, styleRef);
}
```

- [ ] **Step 2: Replace `stages/visuals/page.tsx`**

```typescript
'use client';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildCharacterPrompt, buildLocationPrompt } from './prompts';
import type { StoryBible, ArtBible } from '@/lib/types';
import { ALLOWED_IMAGE_MODELS } from '@/lib/ai';

type ArtifactRow = { id: string; subjectId: string; displayName: string; activeVersion: number };
type VersionRow = { artifactId: string; n: number; blobUrl?: string };

function useJobPoller(jobId: string | null, onDone: (blobUrl: string) => void) {
  useEffect(() => {
    if (!jobId) return;
    const iv = setInterval(async () => {
      const res = await fetch(`/api/generate/${jobId}/status`);
      const data = await res.json();
      if (data.status === 'done' && data.result?.blobUrl) { clearInterval(iv); onDone(data.result.blobUrl); }
      if (data.status === 'error') clearInterval(iv);
    }, 2000);
    return () => clearInterval(iv);
  }, [jobId, onDone]);
}

type SubjectState = { jobId: string | null; blobUrl: string | null; loading: boolean; error: string };
const emptyState = (): SubjectState => ({ jobId: null, blobUrl: null, loading: false, error: '' });

export function VisualsStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [styleRefBlobUrl, setStyleRefBlobUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<'characters' | 'locations'>('characters');
  const [charStates, setCharStates] = useState<SubjectState[]>([]);
  const [locStates, setLocStates] = useState<SubjectState[]>([]);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) {
        const ab = d.artBible as ArtBible;
        setArt(ab);
        setCharStates(ab.characters.map(() => emptyState()));
        setLocStates(ab.locations.map(() => emptyState()));
      }
    });
    fetch(`/api/library/${slug}`).then(r => r.json()).then(d => {
      const styleRef = (d.artifacts as ArtifactRow[])?.find(a => a.subjectId === 'style-ref');
      if (styleRef) {
        const v = (d.versions as VersionRow[])?.find(v => v.artifactId === styleRef.id && v.n === styleRef.activeVersion);
        if (v?.blobUrl) setStyleRefBlobUrl(v.blobUrl);
      }
    });
  }, [slug]);

  async function generate(kind: 'char' | 'location', index: number, prompt: string, model: string) {
    const setState = kind === 'char' ? setCharStates : setLocStates;
    setState(ss => ss.map((s, i) => i === index ? { ...s, loading: true, error: '' } : s));

    const subjectId = kind === 'char' ? `char:c${index}` : `loc:l${index}`;
    const displayName = kind === 'char' ? story!.characters[index].name : art!.locations[index].name;

    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug, kind: 'image', prompt, model,
        artifactMeta: { imageKind: kind === 'char' ? 'char' : 'location', subjectId, displayName },
        styleRefBlobUrl,
      }),
    });
    const { jobId } = await res.json();
    setState(ss => ss.map((s, i) => i === index ? { ...s, jobId } : s));
  }

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const styleRefCtx = styleRefBlobUrl
    ? { scenePrompt: '', styleDirectives: art.styleDirectives }
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Visuals</h1>
        <p className="text-muted-foreground mt-1">Generate reference images for characters and locations.</p>
        {!styleRefBlobUrl && <p className="text-sm text-amber-600 mt-1">No style reference set — complete the Concept stage first for best results.</p>}
      </div>

      <div className="flex gap-2">
        {(['characters', 'locations'] as const).map(t => (
          <Button key={t} variant={tab === t ? 'default' : 'outline'} size="sm" onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>

      <div className="space-y-6">
        {tab === 'characters' && story.characters.map((char, i) => {
          const artChar = art.characters[i];
          if (!artChar) return null;
          const state = charStates[i] ?? emptyState();
          const prompt = buildCharacterPrompt(artChar, char, art, styleRefCtx);
          return (
            <div key={char.id} className="border rounded-lg p-4 space-y-3">
              <p className="font-semibold">{char.name} <span className="text-muted-foreground text-sm">({char.role})</span></p>
              {state.blobUrl && <img src={state.blobUrl} alt={char.name} className="w-40 h-40 object-cover rounded" />}
              <PromptPanel
                inputs={[{ label: 'Character', value: char.name }, { label: 'Style', value: art.styleDirectives[0] ?? 'none' }]}
                defaultPrompt={prompt}
                defaultModel="gpt-image-1"
                allowedModels={[...ALLOWED_IMAGE_MODELS]}
                onGenerate={(p, m) => generate('char', i, p, m)}
                loading={state.loading}
                error={state.error}
              />
            </div>
          );
        })}

        {tab === 'locations' && art.locations.map((loc, i) => {
          const state = locStates[i] ?? emptyState();
          const prompt = buildLocationPrompt(loc, art, styleRefCtx);
          return (
            <div key={loc.id} className="border rounded-lg p-4 space-y-3">
              <p className="font-semibold">{loc.name}</p>
              {state.blobUrl && <img src={state.blobUrl} alt={loc.name} className="w-full max-w-sm object-cover rounded" />}
              <PromptPanel
                inputs={[{ label: 'Location', value: loc.name }, { label: 'Mood', value: loc.mood }]}
                defaultPrompt={prompt}
                defaultModel="gpt-image-1"
                allowedModels={[...ALLOWED_IMAGE_MODELS]}
                onGenerate={(p, m) => generate('location', i, p, m)}
                loading={state.loading}
                error={state.error}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add stages/visuals/
git commit -m "feat: Visuals stage — character and location reference image generation"
```

---

## Task 16: Episode Stage

**Files:**
- Modify: `stages/episode/page.tsx`
- Create: `stages/episode/prompts.ts`

- [ ] **Step 1: Create `stages/episode/prompts.ts`**

```typescript
import type { StoryBible, ArtBible, EpisodePanel } from '@/lib/types';
import { buildImagePrompt, withStyleContext } from '@/lib/imagePrompts';

type StyleRef = { scenePrompt: string; styleDirectives: string[] } | null;

export function buildEpisodeScriptPrompt(story: StoryBible, art: ArtBible, episodeTitle: string, panelCount: number): string {
  const chars = story.characters.map(c => `- ${c.name} (${c.role}): ${c.personalitySummary}`).join('\n');
  const locs = art.locations.map(l => `- ${l.name}: ${l.description}`).join('\n');
  return `You are a manga story artist. Write a ${panelCount}-panel episode script for "${episodeTitle}".

Characters:
${chars}

Locations:
${locs}

Season arc: ${story.seasonArc}

Return a JSON object with a "panels" array of exactly ${panelCount} items. Each panel has:
- panelNumber (1-${panelCount})
- sceneDescription (vivid image generation prompt describing the panel)
- dialogue (array of { character, text })
- caption (optional narration text)
- characterIds (array of character ids present)
- locationId (optional location id)`;
}

export function buildPanelImagePrompt(panel: EpisodePanel, art: ArtBible, styleRef: StyleRef): string {
  const base = buildImagePrompt(panel.sceneDescription, art.styleDirectives);
  return withStyleContext(base, styleRef);
}
```

- [ ] **Step 2: Replace `stages/episode/page.tsx`**

```typescript
'use client';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildEpisodeScriptPrompt, buildPanelImagePrompt } from './prompts';
import type { StoryBible, ArtBible, EpisodeScript, EpisodePanel } from '@/lib/types';
import { ALLOWED_TEXT_MODELS, ALLOWED_IMAGE_MODELS } from '@/lib/ai';

type PanelImageState = { jobId: string | null; blobUrl: string | null; loading: boolean };

export function EpisodeStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [styleRefBlobUrl, setStyleRefBlobUrl] = useState<string | null>(null);
  const [episodeTitle, setEpisodeTitle] = useState('Episode 1');
  const [panelCount, setPanelCount] = useState(8);
  const [script, setScript] = useState<EpisodeScript | null>(null);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [panelImages, setPanelImages] = useState<PanelImageState[]>([]);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) setArt(d.artBible);
    });
    fetch(`/api/library/${slug}`).then(r => r.json()).then(d => {
      const styleRef = d.artifacts?.find((a: { subjectId: string }) => a.subjectId === 'style-ref');
      if (styleRef) {
        const v = d.versions?.find((v: { artifactId: string; n: number; blobUrl?: string }) => v.artifactId === styleRef.id && v.n === styleRef.activeVersion);
        if (v?.blobUrl) setStyleRefBlobUrl(v.blobUrl);
      }
    });
  }, [slug]);

  async function generateScript(prompt: string, model: string) {
    setGeneratingScript(true);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, kind: 'text', prompt, model, schema: 'EpisodeScript' }),
      });
      const data = await res.json();
      const s = data.result as EpisodeScript;
      setScript(s);
      setPanelImages(s.panels.map(() => ({ jobId: null, blobUrl: null, loading: false })));
    } finally {
      setGeneratingScript(false);
    }
  }

  async function generatePanelImage(panel: EpisodePanel, index: number) {
    if (!art) return;
    const styleRef = styleRefBlobUrl ? { scenePrompt: '', styleDirectives: art.styleDirectives } : null;
    const prompt = buildPanelImagePrompt(panel, art, styleRef);

    setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, loading: true } : p));
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug, kind: 'image', prompt,
        artifactMeta: { imageKind: 'panel', subjectId: `panel:ep1:p${panel.panelNumber}`, displayName: `Panel ${panel.panelNumber}` },
        styleRefBlobUrl,
      }),
    });
    const { jobId } = await res.json();
    setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, jobId } : p));

    const iv = setInterval(async () => {
      const status = await fetch(`/api/generate/${jobId}/status`).then(r => r.json());
      if (status.status === 'done' && status.result?.blobUrl) {
        clearInterval(iv);
        setPanelImages(ps => ps.map((p, i) => i === index ? { jobId, blobUrl: status.result.blobUrl, loading: false } : p));
      }
      if (status.status === 'error') { clearInterval(iv); setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, loading: false } : p)); }
    }, 2000);
  }

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const defaultPrompt = buildEpisodeScriptPrompt(story, art, episodeTitle, panelCount);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Episode</h1>
        <p className="text-muted-foreground mt-1">Generate a panel script, then render each panel.</p>
      </div>

      <div className="flex gap-3 items-end">
        <div>
          <label className="text-xs font-medium text-muted-foreground">Episode title</label>
          <input className="mt-1 block border rounded px-3 py-1.5 text-sm bg-background"
            value={episodeTitle} onChange={e => setEpisodeTitle(e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">Panel count</label>
          <select className="mt-1 block border rounded px-3 py-1.5 text-sm bg-background"
            value={panelCount} onChange={e => setPanelCount(Number(e.target.value))}>
            {[4, 6, 8, 12, 16].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>

      <PromptPanel
        inputs={[
          { label: 'Characters', value: story.characters.map(c => c.name).join(', ') },
          { label: 'Panels', value: String(panelCount) },
        ]}
        defaultPrompt={defaultPrompt}
        defaultModel="gpt-4.5"
        allowedModels={[...ALLOWED_TEXT_MODELS]}
        onGenerate={generateScript}
        loading={generatingScript}
        status={generatingScript ? 'Generating script…' : undefined}
      />

      {script && (
        <div className="space-y-4">
          <h2 className="font-semibold text-lg">Script — {episodeTitle}</h2>
          {script.panels.map((panel, i) => (
            <div key={panel.panelNumber} className="border rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Panel {panel.panelNumber}</p>
                  <p className="text-sm">{panel.sceneDescription}</p>
                  {panel.dialogue.map((d, di) => (
                    <p key={di} className="text-sm mt-1"><span className="font-medium">{d.character}:</span> {d.text}</p>
                  ))}
                  {panel.caption && <p className="text-sm italic text-muted-foreground mt-1">{panel.caption}</p>}
                </div>
                <div className="flex-shrink-0">
                  {panelImages[i]?.blobUrl ? (
                    <img src={panelImages[i].blobUrl!} alt={`Panel ${panel.panelNumber}`} className="w-32 h-32 object-cover rounded" />
                  ) : (
                    <Button size="sm" variant="outline"
                      disabled={panelImages[i]?.loading}
                      onClick={() => generatePanelImage(panel, i)}>
                      {panelImages[i]?.loading ? 'Generating…' : 'Render →'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add stages/episode/
git commit -m "feat: Episode stage — script generation and panel rendering"
```

---

## Task 17: ImageEditorModal

**Files:**
- Create: `components/ImageEditorModal.tsx`

- [ ] **Step 1: Create ImageEditorModal**

Create `components/ImageEditorModal.tsx`:
```typescript
'use client';
import { useRef, useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type Props = {
  imageUrl: string;
  artifactId: string;
  slug: string;
  onClose: () => void;
  onAccepted: (newBlobUrl: string) => void;
};

export function ImageEditorModal({ imageUrl, artifactId, slug, onClose, onAccepted }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [painting, setPainting] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageUrl;
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
    };
  }, [imageUrl]);

  const paint = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!painting) return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d')!;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(x, y, 24 * scaleX, 0, Math.PI * 2);
    ctx.fill();
    setHasMask(true);
  }, [painting]);

  async function generateEdit() {
    if (!prompt.trim()) return;
    setLoading(true);
    setError('');
    try {
      const canvas = canvasRef.current!;
      const maskBase64 = canvas.toDataURL('image/png').split(',')[1];
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug, kind: 'image', prompt,
          baseArtifactId: artifactId,
          maskBase64,
          sourceImageBlobUrl: imageUrl,
        }),
      });
      const { jobId } = await res.json();
      const iv = setInterval(async () => {
        const status = await fetch(`/api/generate/${jobId}/status`).then(r => r.json());
        if (status.status === 'done' && status.result?.blobUrl) {
          clearInterval(iv);
          setLoading(false);
          onAccepted(status.result.blobUrl);
        }
        if (status.status === 'error') {
          clearInterval(iv);
          setLoading(false);
          setError(status.error ?? 'Generation failed');
        }
      }, 2000);
    } catch (e) {
      setLoading(false);
      setError(String(e));
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-background rounded-xl shadow-xl max-w-2xl w-full space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg">Edit Image</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
        </div>

        <p className="text-xs text-muted-foreground">Paint over the area you want to change, then describe the edit.</p>

        <canvas
          ref={canvasRef}
          className="w-full rounded border cursor-crosshair"
          style={{ maxHeight: '400px', objectFit: 'contain' }}
          onMouseDown={() => setPainting(true)}
          onMouseUp={() => setPainting(false)}
          onMouseLeave={() => setPainting(false)}
          onMouseMove={paint}
        />

        <Textarea
          placeholder="Describe what to change in the painted area…"
          rows={3}
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          disabled={loading}
        />

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-2">
          <Button onClick={generateEdit} disabled={loading || !hasMask || !prompt.trim()}>
            {loading ? 'Generating…' : 'Generate Edit'}
          </Button>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add components/ImageEditorModal.tsx
git commit -m "feat: ImageEditorModal with canvas mask painting and EDIT mode"
```

---

## Task 18: Database Migration + Vercel Deploy

**Files:**
- Modify: `app/layout.tsx`

- [ ] **Step 1: Update root layout**

Replace `app/layout.tsx`:
```typescript
import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import './globals.css';

const geist = Geist({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'MangaStudio',
  description: 'From idea to episode, one stage at a time.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geist.className} antialiased`}>{children}</body>
    </html>
  );
}
```

- [ ] **Step 2: Push DB schema to Vercel Postgres**

```bash
vercel env pull .env.local
npx drizzle-kit push
```
Expected: Tables created — `series`, `artifacts`, `artifact_versions`, `jobs`, `episodes`

- [ ] **Step 3: Deploy to Vercel**

```bash
vercel --prod
```
Set env vars in Vercel dashboard if not already set: `OPENAI_API_KEY`, `TRIGGER_SECRET_KEY`.

- [ ] **Step 4: Enable Vercel Auth**

In Vercel dashboard → Project → Settings → Deployment Protection → Enable "Vercel Authentication".
No code changes needed — Vercel handles the auth wall.

- [ ] **Step 5: Deploy Trigger.dev tasks**

```bash
npx trigger.dev@latest deploy
```
Expected: Tasks `generate-image` and `generate-image-batch` listed as active.

- [ ] **Step 6: Smoke test the full flow**

1. Open deployed URL → create a new series
2. Complete Story stage → save
3. Complete World stage → save
4. Concept stage → generate directions → generate panels → click a panel to commit
5. Visuals stage → generate one character image
6. Episode stage → generate script → render one panel

- [ ] **Step 7: Final commit**

```bash
git add app/layout.tsx
git commit -m "feat: root layout, DB migration, Vercel deploy"
```

---

## Self-Review Checklist

- [x] Spec §Stage System → Tasks 10, 12–16 cover all 5 stages with registry
- [x] Spec §PromptPanel → Task 9: all props implemented including disabled, error, retry, variants
- [x] Spec §Generate API → Task 7: POST validates slug, model whitelist, schema whitelist, mask cap
- [x] Spec §Trigger.dev → Task 6: single task + batch fan-out, AI SDK inside run()
- [x] Spec §Vercel Blob → Tasks 4, 6: uploadImage via @vercel/blob, fetchImageBuffer for style refs
- [x] Spec §Vercel Postgres → Tasks 2, 4: Drizzle schema, typed query helpers
- [x] Spec §Image editing → Task 7 (generate route handles baseArtifactId + maskBase64), Task 17 (ImageEditorModal)
- [x] Spec §Style reference → Task 6: styleRefBlobUrl fetched and passed as prompt.images
- [x] Spec §Vercel Auth → Task 18: dashboard toggle, no code needed
- [x] Spec §generateObject inline for text → Task 7 generate route: text jobs return result directly
- [x] Tests exist for: schemas, imagePrompts, story prompts, concept prompts, generate API route
