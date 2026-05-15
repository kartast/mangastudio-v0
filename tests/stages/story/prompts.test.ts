import { describe, it, expect } from 'vitest';
import { buildStoryBibleFromForm } from '@/stages/story/prompts';

describe('buildStoryBibleFromForm', () => {
  it('constructs story bible from form data', () => {
    const result = buildStoryBibleFromForm({
      characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }],
      worldRules: [],
      factions: [],
      seasonArc: 'The journey begins.',
    });
    expect(result.schemaVersion).toBe(1);
    expect(result.characters[0].name).toBe('Kai');
  });
});
