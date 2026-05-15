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
