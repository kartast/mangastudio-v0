'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildDirectionsPrompt, buildConceptPanelPrompt } from './prompts';
import type { StoryBible, ArtBible, DirectionOption } from '@/lib/types';
import { ALLOWED_TEXT_MODELS } from '@/lib/ai';
import { ChatContextProvider } from '@/contexts/ChatContext';
import { FloatingChat } from '@/components/FloatingChat';

type PanelState = { jobId: string; artifactId?: string; blobUrl?: string; status: string };

export function ConceptStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [directions, setDirections] = useState<DirectionOption[] | null>(null);
  const [panels, setPanels] = useState<Record<string, PanelState>>({});
  const [generatingDirections, setGeneratingDirections] = useState(false);
  const [directionsError, setDirectionsError] = useState('');
  const [committed, setCommitted] = useState(false);
  const intervalsRef = useRef<ReturnType<typeof setInterval>[]>([]);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) setArt(d.artBible);
    });
  }, [slug]);

  const generateDirections = useCallback(async (prompt: string, model: string) => {
    setGeneratingDirections(true);
    setDirectionsError('');
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, kind: 'text', prompt, model, schema: 'DirectionOptions' }),
      });
      const data = await res.json();
      setDirections(data.result?.directions ?? []);
    } catch {
      setDirectionsError('Failed to generate directions. Try again.');
    } finally {
      setGeneratingDirections(false);
    }
  }, [slug]);

  const generatePanels = useCallback(async () => {
    if (!directions) return;
    const jobs: Array<{ key: string; prompt: string }> = [];
    directions.forEach((dir, di) => {
      [0, 1, 2].forEach(pi => {
        jobs.push({ key: `${di}-${pi}`, prompt: buildConceptPanelPrompt(dir, pi) });
      });
    });

    const jobMap: Record<string, PanelState> = {};
    await Promise.all(jobs.map(async ({ key, prompt }) => {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug, kind: 'image', prompt,
          artifactMeta: { imageKind: 'misc', subjectId: `concept-${key}`, displayName: `Concept ${key}` },
        }),
      });
      const data = await res.json();
      jobMap[key] = { jobId: data.jobId, artifactId: data.artifactId, status: 'queued' };
    }));
    setPanels(jobMap);
    pollPanels(jobMap);
  }, [slug, directions]);

  function pollPanels(initial: Record<string, PanelState>) {
    const current = { ...initial };
    const interval = setInterval(async () => {
      let allDone = true;
      await Promise.all(Object.entries(current).map(async ([key, p]) => {
        if (p.blobUrl) return;
        const res = await fetch(`/api/generate/${p.jobId}/status`);
        const data = await res.json();
        current[key] = { ...p, status: data.status, blobUrl: data.result?.blobUrl };
        if (data.status !== 'done' && data.status !== 'error') allDone = false;
      }));
      setPanels({ ...current });
      if (allDone) clearInterval(interval);
    }, 2000);
    intervalsRef.current.push(interval);
  }

  useEffect(() => () => { intervalsRef.current.forEach(clearInterval); }, []);

  async function commitPanel(artifactId: string) {
    await fetch(`/api/concept/${slug}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artifactId }),
    });
    setCommitted(true);
  }

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const defaultPrompt = buildDirectionsPrompt(story, art);

  return (
    <ChatContextProvider screenName="Concept — Visual Direction" fields={[]} onFill={() => {}}>
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Concept</h1>
        <p className="text-muted-foreground mt-1">Generate visual directions, then pick a style reference panel.</p>
      </div>

      {committed && (
        <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-sm text-green-800">
          Style reference locked. Proceed to <a href={`/${slug}/visuals`} className="underline font-medium">Visuals →</a>
        </div>
      )}

      <PromptPanel
        inputs={[
          { label: 'Characters', value: story.characters.map(c => c.name).join(', ') || 'none' },
          { label: 'Style directives', value: art.styleDirectives.join(', ') || 'none' },
        ]}
        defaultPrompt={defaultPrompt}
        defaultModel="gpt-4.5"
        allowedModels={[...ALLOWED_TEXT_MODELS]}
        onGenerate={(p, m) => generateDirections(p, m)}
        loading={generatingDirections}
        error={directionsError}
      />

      {directions && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {directions.map(dir => (
              <div key={dir.id} className="border rounded-lg p-4 space-y-2">
                <p className="font-semibold">{dir.title}</p>
                <p className="text-sm text-muted-foreground">{dir.tagline}</p>
              </div>
            ))}
          </div>

          <Button onClick={generatePanels} disabled={Object.keys(panels).length > 0}>
            Generate 9 panels
          </Button>

          {Object.keys(panels).length > 0 && directions.map((dir, di) => (
            <div key={dir.id} className="space-y-2">
              <p className="font-medium text-sm">{dir.title}</p>
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2].map(pi => {
                  const p = panels[`${di}-${pi}`];
                  return (
                    <div key={pi} className="aspect-square border rounded bg-muted relative overflow-hidden">
                      {p?.blobUrl ? (
                        <img src={p.blobUrl} alt="" className="w-full h-full object-cover cursor-pointer hover:opacity-90"
                          onClick={() => p.blobUrl && p.artifactId && commitPanel(p.artifactId)} />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="text-xs text-muted-foreground">{p?.status ?? 'queued'}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
    <FloatingChat />
    </ChatContextProvider>
  );
}
