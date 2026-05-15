'use client';
import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { buildStoryBibleFromForm } from './prompts';
import type { StoryBible } from '@/lib/types';

const emptyCharacter = () => ({ id: crypto.randomUUID(), name: '', role: 'supporting' as const, personalitySummary: '', relationships: [] });
const emptyRule = () => ({ id: crypto.randomUUID(), name: '', description: '' });
const emptyFaction = () => ({ id: crypto.randomUUID(), name: '', description: '' });

export function StoryStage({ slug }: { slug: string }) {
  const [characters, setCharacters] = useState<StoryBible['characters']>([emptyCharacter()]);
  const [worldRules, setWorldRules] = useState([emptyRule()]);
  const [factions, setFactions] = useState<ReturnType<typeof emptyFaction>[]>([]);
  const [seasonArc, setSeasonArc] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch(`/api/projects/${slug}`).then(r => r.json()).then(data => {
      if (data.storyBible) {
        const bible = data.storyBible as StoryBible;
        setCharacters(bible.characters.length ? bible.characters : [emptyCharacter()]);
        setWorldRules(bible.worldRules.length ? bible.worldRules : [emptyRule()]);
        setFactions(bible.factions);
        setSeasonArc(bible.seasonArc);
      }
    });
  }, [slug]);

  const save = useCallback(async () => {
    setSaving(true);
    const storyBible = buildStoryBibleFromForm({ characters, worldRules, factions, seasonArc });
    await fetch(`/api/projects/${slug}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyBible }),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }, [slug, characters, worldRules, factions, seasonArc]);

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Story</h1>
        <p className="text-muted-foreground mt-1">Define the narrative foundation of your series.</p>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Characters</h2>
        {characters.map((char, i) => (
          <div key={char.id} className="border rounded-lg p-4 space-y-2">
            <div className="flex gap-2">
              <input className="flex-1 border rounded px-2 py-1 text-sm bg-background" placeholder="Name"
                value={char.name} onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, name: e.target.value } : c))} />
              <select className="border rounded px-2 py-1 text-sm bg-background"
                value={char.role} onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, role: e.target.value as typeof char.role } : c))}>
                <option value="protagonist">Protagonist</option>
                <option value="antagonist">Antagonist</option>
                <option value="supporting">Supporting</option>
              </select>
            </div>
            <Textarea placeholder="Personality summary" rows={2} value={char.personalitySummary}
              onChange={e => setCharacters(cs => cs.map((c, j) => j === i ? { ...c, personalitySummary: e.target.value } : c))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setCharacters(cs => [...cs, emptyCharacter()])}>+ Add character</Button>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">World Rules</h2>
        {worldRules.map((rule, i) => (
          <div key={rule.id} className="flex gap-2">
            <input className="w-40 border rounded px-2 py-1 text-sm bg-background" placeholder="Rule name"
              value={rule.name} onChange={e => setWorldRules(rs => rs.map((r, j) => j === i ? { ...r, name: e.target.value } : r))} />
            <input className="flex-1 border rounded px-2 py-1 text-sm bg-background" placeholder="Description"
              value={rule.description} onChange={e => setWorldRules(rs => rs.map((r, j) => j === i ? { ...r, description: e.target.value } : r))} />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setWorldRules(rs => [...rs, emptyRule()])}>+ Add rule</Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Season Arc</h2>
        <Textarea placeholder="Describe the overarching narrative of the first season…" rows={4}
          value={seasonArc} onChange={e => setSeasonArc(e.target.value)} />
      </section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Story Bible'}</Button>
        {saved && <span className="text-sm text-green-600">Saved ✓</span>}
      </div>
    </div>
  );
}
