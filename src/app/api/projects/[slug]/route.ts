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
