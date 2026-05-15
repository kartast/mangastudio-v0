'use client';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { PromptPanel } from '@/components/PromptPanel';
import { buildEpisodeScriptPrompt, buildPanelImagePrompt } from './prompts';
import type { StoryBible, ArtBible, EpisodeScript, EpisodePanel } from '@/lib/types';
import { ALLOWED_TEXT_MODELS, ALLOWED_IMAGE_MODELS } from '@/lib/ai';
import { ChatContextProvider } from '@/contexts/ChatContext';
import { FloatingChat } from '@/components/FloatingChat';

type PanelImageState = { jobId: string | null; blobUrl: string | null; loading: boolean };

export function EpisodeStage({ slug }: { slug: string }) {
  const [story, setStory] = useState<StoryBible | null>(null);
  const [art, setArt] = useState<ArtBible | null>(null);
  const [styleRefBlobUrl, setStyleRefBlobUrl] = useState<string | null>(null);
  const [episodeTitle, setEpisodeTitle] = useState('Episode 1');
  const [panelCount, setPanelCount] = useState(8);
  const [script, setScript] = useState<EpisodeScript | null>(null);
  const [generatingScript, setGeneratingScript] = useState(false);
  const [scriptError, setScriptError] = useState('');
  const [panelImages, setPanelImages] = useState<PanelImageState[]>([]);
  const intervalsRef = useRef<ReturnType<typeof setInterval>[]>([]);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(d => {
      if (d.storyBible) setStory(d.storyBible);
      if (d.artBible) setArt(d.artBible);
    });
    fetch(`/api/library/${slug}`).then(r => r.json()).then(d => {
      const styleRef = d.artifacts?.find((a: { subjectId: string }) => a.subjectId === 'style-ref');
      if (styleRef) {
        const v = d.versions?.find((v: { artifactId: string; n: number; blobUrl?: string }) => v.artifactId === styleRef.id && v.n === styleRef.activeVersion);
        if (v?.blobUrl) setStyleRefBlobUrl(v.blobUrl);
      }
    });
  }, [slug]);

  const chatFields = useMemo(() => {
    if (!script) return [
      { name: 'episodeTitle', label: 'Episode Title', value: episodeTitle },
    ];
    return [
      { name: 'episodeTitle', label: 'Episode Title', value: episodeTitle },
      ...script.panels.flatMap((p, i) => [
        { name: `panels.${i}.sceneDescription`, label: `Panel ${p.panelNumber} Scene`, value: p.sceneDescription },
        { name: `panels.${i}.caption`, label: `Panel ${p.panelNumber} Caption`, value: p.caption ?? '' },
      ]),
    ];
  }, [script, episodeTitle]);

  const handleFill = useCallback((field: string, value: string) => {
    if (field === 'episodeTitle') { setEpisodeTitle(value); return; }
    const pm = field.match(/^panels\.(\d+)\.(\w+)$/);
    if (pm && script) {
      const [, i, k] = pm;
      setScript(s => s ? { ...s, panels: s.panels.map((p, j) => j === +i ? { ...p, [k]: value } : p) } : s);
    }
  }, [script]);

  async function generateScript(prompt: string, model: string) {
    setGeneratingScript(true);
    setScriptError('');
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, kind: 'text', prompt, model, schema: 'EpisodeScript' }),
      });
      const data = await res.json();
      const s = data.result as EpisodeScript;
      setScript(s);
      setPanelImages(s.panels.map(() => ({ jobId: null, blobUrl: null, loading: false })));
    } catch {
      setScriptError('Failed to generate script. Try again.');
    } finally {
      setGeneratingScript(false);
    }
  }

  async function generatePanelImage(panel: EpisodePanel, index: number) {
    if (!art) return;
    const styleRef = styleRefBlobUrl ? { scenePrompt: '', styleDirectives: art.styleDirectives } : null;
    const prompt = buildPanelImagePrompt(panel, art, styleRef);

    setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, loading: true } : p));
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug, kind: 'image', prompt,
        artifactMeta: { imageKind: 'panel', subjectId: `panel:ep1:p${panel.panelNumber}`, displayName: `Panel ${panel.panelNumber}` },
        styleRefBlobUrl,
      }),
    });
    const { jobId } = await res.json();
    setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, jobId } : p));

    const iv = setInterval(async () => {
      const status = await fetch(`/api/generate/${jobId}/status`).then(r => r.json());
      if (status.status === 'done' && status.result?.blobUrl) {
        clearInterval(iv);
        setPanelImages(ps => ps.map((p, i) => i === index ? { jobId, blobUrl: status.result.blobUrl, loading: false } : p));
      }
      if (status.status === 'error') {
        clearInterval(iv);
        setPanelImages(ps => ps.map((p, i) => i === index ? { ...p, loading: false } : p));
      }
    }, 2000);
    intervalsRef.current.push(iv);
  }

  useEffect(() => () => { intervalsRef.current.forEach(clearInterval); }, []);

  if (!story || !art) return <p className="text-muted-foreground">Complete Story and World stages first.</p>;

  const defaultPrompt = buildEpisodeScriptPrompt(story, art, episodeTitle, panelCount);

  return (
    <ChatContextProvider screenName="Episode Script" fields={chatFields} onFill={handleFill}>
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Episode</h1>
        <p className="text-muted-foreground mt-1">Generate a panel script, then render each panel.</p>
      </div>

      <div className="flex gap-3 items-end">
        <div>
          <label className="text-xs font-medium text-muted-foreground">Episode title</label>
          <input className="mt-1 block border rounded px-3 py-1.5 text-sm bg-background"
            value={episodeTitle} onChange={e => setEpisodeTitle(e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">Panel count</label>
          <select className="mt-1 block border rounded px-3 py-1.5 text-sm bg-background"
            value={panelCount} onChange={e => setPanelCount(Number(e.target.value))}>
            {[4, 6, 8, 12, 16].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>

      <PromptPanel
        inputs={[
          { label: 'Characters', value: story.characters.map(c => c.name).join(', ') },
          { label: 'Panels', value: String(panelCount) },
        ]}
        defaultPrompt={defaultPrompt}
        defaultModel="gpt-4.5"
        allowedModels={[...ALLOWED_TEXT_MODELS]}
        onGenerate={(p, m) => generateScript(p, m)}
        loading={generatingScript}
        status={generatingScript ? 'Generating script…' : undefined}
        error={scriptError}
      />

      {script && (
        <div className="space-y-4">
          <h2 className="font-semibold text-lg">Script — {episodeTitle}</h2>
          {script.panels.map((panel, i) => (
            <div key={panel.panelNumber} className="border rounded-lg p-4 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Panel {panel.panelNumber}</p>
                  <p className="text-sm">{panel.sceneDescription}</p>
                  {panel.dialogue.map((d, di) => (
                    <p key={di} className="text-sm mt-1"><span className="font-medium">{d.character}:</span> {d.text}</p>
                  ))}
                  {panel.caption && <p className="text-sm italic text-muted-foreground mt-1">{panel.caption}</p>}
                </div>
                <div className="flex-shrink-0">
                  {panelImages[i]?.blobUrl ? (
                    <img src={panelImages[i].blobUrl!} alt={`Panel ${panel.panelNumber}`} className="w-32 h-32 object-cover rounded" />
                  ) : (
                    <Button size="sm" variant="outline"
                      disabled={panelImages[i]?.loading}
                      onClick={() => generatePanelImage(panel, i)}>
                      {panelImages[i]?.loading ? 'Generating…' : 'Render →'}
                    </Button>
                  )}
                </div>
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
