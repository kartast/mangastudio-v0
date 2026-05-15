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
