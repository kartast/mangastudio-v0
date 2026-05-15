import { drizzle } from 'drizzle-orm/vercel-postgres';
import { sql } from '@vercel/postgres';
import { eq, and, inArray } from 'drizzle-orm';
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

export async function updateSeriesBibles(slug: string, updates: { storyBible?: unknown; artBible?: unknown }) {
  const fields: Partial<typeof schema.series.$inferInsert> = {};
  if (updates.storyBible !== undefined) fields.storyBible = updates.storyBible;
  if (updates.artBible !== undefined) fields.artBible = updates.artBible;
  if (Object.keys(fields).length === 0) return;
  await db.update(schema.series).set(fields).where(eq(schema.series.slug, slug));
}

// ── Artifacts ────────────────────────────────────────────────────────────────

export async function getLibrary(slug: string) {
  const arts = await db.select().from(schema.artifacts).where(eq(schema.artifacts.slug, slug));
  if (!arts.length) return { artifacts: [], versions: [] };
  const ids = arts.map(a => a.id);
  const versions = await db.select().from(schema.artifactVersions)
    .where(inArray(schema.artifactVersions.artifactId, ids));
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
