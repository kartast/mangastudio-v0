'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { buildArtBibleFromForm } from './prompts';
import type { ArtBible, StoryBible } from '@/lib/types';
import { ChatContextProvider } from '@/contexts/ChatContext';
import { FloatingChat } from '@/components/FloatingChat';

const emptyArtChar = (id: string) => ({ id, physicalDescription: '', costume: '', distinguishingFeatures: '' });
const emptyLocation = () => ({ id: crypto.randomUUID(), name: '', description: '', mood: '' });

export function WorldStage({ slug }: { slug: string }) {
  const [storyBible, setStoryBible] = useState<StoryBible | null>(null);
  const [artChars, setArtChars] = useState<ArtBible['characters']>([]);
  const [locations, setLocations] = useState<ArtBible['locations']>([emptyLocation()]);
  const [props, setProps] = useState<ArtBible['props']>([]);
  const [styleDirectives, setStyleDirectives] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(data => {
      if (data.storyBible) {
        const story = data.storyBible as StoryBible;
        setStoryBible(story);
        if (data.artBible) {
          const art = data.artBible as ArtBible;
          setArtChars(art.characters);
          setLocations(art.locations.length ? art.locations : [emptyLocation()]);
          setProps(art.props);
          setStyleDirectives(art.styleDirectives.join('\n'));
        } else {
          setArtChars(story.characters.map(c => emptyArtChar(c.id)));
        }
      }
    });
  }, [slug]);

  const chatFields = useMemo(() => [
    { name: 'styleDirectives', label: 'Style Directives', value: styleDirectives },
    ...artChars.flatMap((c, i) => [
      { name: `characters.${i}.physicalDescription`, label: `Character ${i + 1} Physical Description`, value: c.physicalDescription },
      { name: `characters.${i}.costume`, label: `Character ${i + 1} Costume`, value: c.costume },
      { name: `characters.${i}.distinguishingFeatures`, label: `Character ${i + 1} Distinguishing Features`, value: c.distinguishingFeatures },
    ]),
    ...locations.flatMap((l, i) => [
      { name: `locations.${i}.name`, label: `Location ${i + 1} Name`, value: l.name },
      { name: `locations.${i}.description`, label: `Location ${i + 1} Description`, value: l.description },
      { name: `locations.${i}.mood`, label: `Location ${i + 1} Mood`, value: l.mood },
    ]),
  ], [artChars, locations, styleDirectives]);

  const handleFill = useCallback((field: string, value: string) => {
    if (field === 'styleDirectives') { setStyleDirectives(value); return; }
    const cm = field.match(/^characters\.(\d+)\.(\w+)$/);
    if (cm) { const [, i, k] = cm; setArtChars(cs => cs.map((c, j) => j === +i ? { ...c, [k]: value } : c)); return; }
    const lm = field.match(/^locations\.(\d+)\.(\w+)$/);
    if (lm) { const [, i, k] = lm; setLocations(ls => ls.map((l, j) => j === +i ? { ...l, [k]: value } : l)); }
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    const artBible = buildArtBibleFromForm({
      characters: artChars,
      locations,
      props,
      styleDirectives: styleDirectives.split('\n').map(s => s.trim()).filter(Boolean),
    });
    await fetch(`/api/projects/${slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artBible }),
    });
    setSaving(false); setSaved(true); setTimeout(() => setSaved(false), 2000);
  }, [slug, artChars, locations, props, styleDirectives]);

  if (!storyBible) return <p className="text-muted-foreground">Save the Story stage first.</p>;

  return (
    <ChatContextProvider screenName="World / Art Bible" fields={chatFields} onFill={handleFill}>
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">World</h1>
        <p className="text-muted-foreground mt-1">Define the visual vocabulary of your series.</p>
      </div>

      <section className="space-y-4">
        <h2 className="font-semibold">Character Appearances</h2>
        {storyBible.characters.map((char, i) => {
          const artChar = artChars[i] ?? emptyArtChar(char.id);
          const update = (field: keyof typeof artChar, val: string) =>
            setArtChars(cs => { const copy = [...cs]; copy[i] = { ...artChar, [field]: val }; return copy; });
          return (
            <div key={char.id} className="border rounded-lg p-4 space-y-2">
              <p className="font-medium text-sm">{char.name} <span className="text-muted-foreground">({char.role})</span></p>
              <Textarea placeholder="Physical description" rows={2} value={artChar.physicalDescription} onChange={e => update('physicalDescription', e.target.value)} />
              <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Costume" value={artChar.costume} onChange={e => update('costume', e.target.value)} />
              <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Distinguishing features" value={artChar.distinguishingFeatures} onChange={e => update('distinguishingFeatures', e.target.value)} />
            </div>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Locations</h2>
        {locations.map((loc, i) => (
          <div key={loc.id} className="border rounded-lg p-3 space-y-2">
            <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Location name"
              value={loc.name} onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, name: e.target.value } : l))} />
            <Textarea placeholder="Description" rows={2} value={loc.description}
              onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, description: e.target.value } : l))} />
            <input className="w-full border rounded px-2 py-1 text-sm bg-background" placeholder="Mood (e.g. tense, peaceful)"
              value={loc.mood} onChange={e => setLocations(ls => ls.map((l, j) => j === i ? { ...l, mood: e.target.value } : l))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setLocations(ls => [...ls, emptyLocation()])}>+ Add location</Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Style Directives</h2>
        <p className="text-xs text-muted-foreground">One per line. e.g. &quot;heavy ink outlines&quot;, &quot;limited palette&quot;</p>
        <Textarea placeholder="heavy ink outlines&#10;limited palette" rows={4}
          value={styleDirectives} onChange={e => setStyleDirectives(e.target.value)} />
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Art Bible'}</Button>
        {saved && <span className="text-sm text-green-600">Saved ✓</span>}
      </div>
    </div>
    <FloatingChat />
    </ChatContextProvider>
  );
}
