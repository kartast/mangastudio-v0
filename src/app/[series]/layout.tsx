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
