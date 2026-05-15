'use client';
export function EpisodeStage({ slug }: { slug: string }) {
  return <div className="p-8"><h1 className="text-2xl font-bold">Episode — {slug}</h1><p className="text-muted-foreground mt-2">Coming soon.</p></div>;
}
