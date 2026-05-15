import { describe, it, expect } from 'vitest';
import { withStyleContext, buildImagePrompt } from '@/lib/imagePrompts';

describe('withStyleContext', () => {
  it('prepends style context to prompt', () => {
    const result = withStyleContext('A hero stands tall', {
      scenePrompt: 'Noir cityscape at night',
      styleDirectives: ['heavy ink lines', 'limited palette'],
    });
    expect(result).toContain('Noir cityscape at night');
    expect(result).toContain('heavy ink lines');
    expect(result).toContain('A hero stands tall');
  });

  it('returns prompt unchanged when no style context', () => {
    const result = withStyleContext('A hero stands tall', null);
    expect(result).toBe('A hero stands tall');
  });
});

describe('buildImagePrompt', () => {
  it('appends no-watermark suffix', () => {
    const result = buildImagePrompt('A dragon', []);
    expect(result).toContain('No text, no watermark');
  });

  it('appends style directives when provided', () => {
    const result = buildImagePrompt('A dragon', ['bold lines', 'flat colors']);
    expect(result).toContain('bold lines');
    expect(result).toContain('flat colors');
  });
});
