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
