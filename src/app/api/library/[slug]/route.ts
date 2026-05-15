import { NextResponse } from 'next/server';
import { getLibrary } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const library = await getLibrary(slug);
  return NextResponse.json(library);
}
