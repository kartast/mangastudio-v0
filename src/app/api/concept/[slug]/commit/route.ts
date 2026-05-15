import { NextResponse } from 'next/server';
import { setStyleRef } from '@/lib/db';

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { artifactId } = await req.json() as { artifactId: string };
  if (!artifactId) return NextResponse.json({ error: 'Missing artifactId' }, { status: 400 });
  await setStyleRef(slug, artifactId);
  return NextResponse.json({ ok: true });
}
