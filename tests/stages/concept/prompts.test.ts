import { describe, it, expect } from 'vitest';
import { buildDirectionsPrompt } from '@/stages/concept/prompts';

describe('buildDirectionsPrompt', () => {
  it('includes character names', () => {
    const result = buildDirectionsPrompt(
      { schemaVersion: 1, characters: [{ id: 'c1', name: 'Kai', role: 'protagonist', personalitySummary: 'bold', relationships: [] }], worldRules: [], factions: [], seasonArc: 'A journey.' },
      { schemaVersion: 1, characters: [], locations: [], props: [], styleDirectives: ['heavy ink'] },
    );
    expect(result).toContain('Kai');
    expect(result).toContain('heavy ink');
    expect(result).toContain('3 distinct visual directions');
  });
});
