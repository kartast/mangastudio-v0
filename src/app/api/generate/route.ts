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

  const { slug, kind, prompt, schema, model, artifactMeta, styleRefBlobUrl, baseArtifactId, variants, maskBase64 } =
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
    styleRefBlobUrl: typeof styleRefBlobUrl === 'string' ? styleRefBlobUrl : undefined,
  });

  return NextResponse.json({ jobId, artifactId });
}
