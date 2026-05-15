'use client';
import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildCharacterPrompt, buildLocationPrompt } from './prompts';
import type { StoryBible, ArtBible } from '@/lib/types';
import { ALLOWED_IMAGE_MODELS } from '@/lib/ai';
import { ChatContextProvider } from '@/contexts/ChatContext';
import { FloatingChat } from '@/components/FloatingChat';

type ArtifactRow = { id: string; subjectId: string; displayName: string; activeVersion: number };
type VersionRow = { artifactId: string; n: number; blobUrl?: string };
type SubjectState = { jobId: string | null; blobUrl: string | null; loading: boolean; error: string };
const emptyState = (): SubjectState => ({ jobId: null, blobUrl: null, loading: false, error: '' });

export function VisualsStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [styleRefBlobUrl, setStyleRefBlobUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<'characters' | 'locations'>('characters');
  const [charStates, setCharStates] = useState<SubjectState[]>([]);
  const [locStates, setLocStates] = useState<SubjectState[]>([]);
  const intervalsRef = useRef<ReturnType<typeof setInterval>[]>([]);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) {
        const ab = d.artBible as ArtBible;
        setArt(ab);
        setCharStates(ab.characters.map(() => emptyState()));
        setLocStates(ab.locations.map(() => emptyState()));
      }
    });
    fetch(`/api/library/${slug}`).then(r => r.json()).then(d => {
      const styleRef = (d.artifacts as ArtifactRow[])?.find(a => a.subjectId === 'style-ref');
      if (styleRef) {
        const v = (d.versions as VersionRow[])?.find(v => v.artifactId === styleRef.id && v.n === styleRef.activeVersion);
        if (v?.blobUrl) setStyleRefBlobUrl(v.blobUrl);
      }
    });
  }, [slug]);

  async function generate(kind: 'char' | 'location', index: number, prompt: string, model: string) {
    const setState = kind === 'char' ? setCharStates : setLocStates;
    setState(ss => ss.map((s, i) => i === index ? { ...s, loading: true, error: '' } : s));

    const subjectId = kind === 'char' ? `char:c${index}` : `loc:l${index}`;
    const displayName = kind === 'char' ? story!.characters[index].name : art!.locations[index].name;

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug, kind: 'image', prompt, model,
          artifactMeta: { imageKind: kind === 'char' ? 'char' : 'location', subjectId, displayName },
          styleRefBlobUrl,
        }),
      });
      const { jobId } = await res.json();
      setState(ss => ss.map((s, i) => i === index ? { ...s, jobId, loading: false } : s));

      const iv = setInterval(async () => {
        const data = await fetch(`/api/generate/${jobId}/status`).then(r => r.json());
        if (data.status === 'done' && data.result?.blobUrl) {
          clearInterval(iv);
          setState(ss => ss.map((s, i) => i === index ? { ...s, blobUrl: data.result.blobUrl } : s));
        }
        if (data.status === 'error') clearInterval(iv);
      }, 2000);
      intervalsRef.current.push(iv);
    } catch {
      setState(ss => ss.map((s, i) => i === index ? { ...s, loading: false, error: 'Generation failed' } : s));
    }
  }

  useEffect(() => () => { intervalsRef.current.forEach(clearInterval); }, []);

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const styleRefCtx = styleRefBlobUrl ? { scenePrompt: '', styleDirectives: art.styleDirectives } : null;

  return (
    <ChatContextProvider screenName="Visuals — Character & Location References" fields={[]} onFill={() => {}}>
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Visuals</h1>
        <p className="text-muted-foreground mt-1">Generate reference images for characters and locations.</p>
        {!styleRefBlobUrl && <p className="text-sm text-amber-600 mt-1">No style reference set — complete the Concept stage first for best results.</p>}
      </div>

      <div className="flex gap-2">
        {(['characters', 'locations'] as const).map(t => (
          <Button key={t} variant={tab === t ? 'default' : 'outline'} size="sm" onClick={() => setTab(t)}>
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>

      <div className="space-y-6">
        {tab === 'characters' && story.characters.map((char, i) => {
          const artChar = art.characters[i];
          if (!artChar) return null;
          const state = charStates[i] ?? emptyState();
          const prompt = buildCharacterPrompt(artChar, char, art, styleRefCtx);
          return (
            <div key={char.id} className="border rounded-lg p-4 space-y-3">
              <p className="font-semibold">{char.name} <span className="text-muted-foreground text-sm">({char.role})</span></p>
              {state.blobUrl && <img src={state.blobUrl} alt={char.name} className="w-40 h-40 object-cover rounded" />}
              <PromptPanel
                inputs={[{ label: 'Character', value: char.name }, { label: 'Style', value: art.styleDirectives[0] ?? 'none' }]}
                defaultPrompt={prompt}
                defaultModel="gpt-image-1"
                allowedModels={[...ALLOWED_IMAGE_MODELS]}
                onGenerate={(p, m) => generate('char', i, p, m)}
                loading={state.loading}
                error={state.error}
              />
            </div>
          );
        })}

        {tab === 'locations' && art.locations.map((loc, i) => {
          const state = locStates[i] ?? emptyState();
          const prompt = buildLocationPrompt(loc, art, styleRefCtx);
          return (
            <div key={loc.id} className="border rounded-lg p-4 space-y-3">
              <p className="font-semibold">{loc.name}</p>
              {state.blobUrl && <img src={state.blobUrl} alt={loc.name} className="w-full max-w-sm object-cover rounded" />}
              <PromptPanel
                inputs={[{ label: 'Location', value: loc.name }, { label: 'Mood', value: loc.mood }]}
                defaultPrompt={prompt}
                defaultModel="gpt-image-1"
                allowedModels={[...ALLOWED_IMAGE_MODELS]}
                onGenerate={(p, m) => generate('location', i, p, m)}
                loading={state.loading}
                error={state.error}
              />
            </div>
          );
        })}
      </div>
    </div>
    <FloatingChat />
    </ChatContextProvider>
  );
}
