'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

type Series = { slug: string; title: string; artStyle: string; createdAt: string };

const ART_STYLES = ['manga', 'manhwa', 'western-comic', 'webtoon', 'french-bd'] as const;

export default function HomePage() {
  const [series, setSeries] = useState<Series[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', artStyle: 'manga', genre: '' });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/projects').then(r => r.json()).then(d => setSeries(d.series ?? []));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: form.title, artStyle: form.artStyle, genre: form.genre.split(',').map(s => s.trim()).filter(Boolean) }),
    });
    const { slug } = await res.json();
    window.location.href = `/${slug}/story`;
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-16">
        <h1 className="text-4xl font-bold tracking-tight mb-2">MangaStudio</h1>
        <p className="text-muted-foreground mb-10">From idea to episode, one stage at a time.</p>

        {creating ? (
          <form onSubmit={handleCreate} className="space-y-4 max-w-md border rounded-lg p-6">
            <h2 className="font-semibold text-lg">New Series</h2>
            <div>
              <label className="text-sm font-medium">Title</label>
              <input
                required autoFocus
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Art Style</label>
              <select
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                value={form.artStyle}
                onChange={e => setForm(f => ({ ...f, artStyle: e.target.value }))}
              >
                {ART_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium">Genre tags (comma-separated)</label>
              <input
                className="mt-1 w-full border rounded px-3 py-2 text-sm bg-background"
                placeholder="action, fantasy, romance"
                value={form.genre}
                onChange={e => setForm(f => ({ ...f, genre: e.target.value }))}
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={loading}>{loading ? 'Creating…' : 'Create'}</Button>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <Button onClick={() => setCreating(true)}>+ New Series</Button>
        )}

        {series.length > 0 && (
          <div className="mt-12">
            <h2 className="text-sm font-medium text-muted-foreground mb-4">Your series</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {series.map(s => (
                <Link key={s.slug} href={`/${s.slug}/story`}
                  className="border rounded-lg p-4 hover:bg-accent transition-colors">
                  <p className="font-semibold">{s.title}</p>
                  <p className="text-xs text-muted-foreground mt-1">{s.artStyle}</p>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
