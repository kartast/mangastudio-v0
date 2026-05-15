import { describe, it, expect } from 'vitest';
import { StoryBibleSchema, ArtBibleSchema, DirectionOptionsSchema, EpisodeScriptSchema, SCHEMA_REGISTRY } from '@/lib/schemas';

describe('StoryBibleSchema', () => {
  it('accepts valid story bible', () => {
    const result = StoryBibleSchema.safeParse({
      schemaVersion: 1,
      characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }],
      worldRules: [{ id: 'w1', name: 'No magic', description: 'magic is forbidden' }],
      factions: [],
      seasonArc: 'Kai discovers the truth.',
    });
    expect(result.success).toBe(true);
  });

  it('rejects wrong schemaVersion', () => {
    const result = StoryBibleSchema.safeParse({ schemaVersion: 2, characters: [], worldRules: [], factions: [], seasonArc: '' });
    expect(result.success).toBe(false);
  });
});

describe('DirectionOptionsSchema', () => {
  it('rejects fewer than 3 directions', () => {
    const result = DirectionOptionsSchema.safeParse({ directions: [{ id: 'd1', title: 'A', tagline: 'B', scenePrompt: 'C' }] });
    expect(result.success).toBe(false);
  });
});

describe('SCHEMA_REGISTRY', () => {
  it('has all required keys', () => {
    expect(SCHEMA_REGISTRY).toHaveProperty('DirectionOptions');
    expect(SCHEMA_REGISTRY).toHaveProperty('StoryBible');
    expect(SCHEMA_REGISTRY).toHaveProperty('ArtBible');
    expect(SCHEMA_REGISTRY).toHaveProperty('EpisodeScript');
  });
});
