import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next/server', () => ({
  NextResponse: {
    json: (data: unknown, init?: { status?: number }) => new Response(JSON.stringify(data), {
      status: init?.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  },
}));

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
