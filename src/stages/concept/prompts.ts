import type { StoryBible, ArtBible } from '@/lib/types';

export function buildDirectionsPrompt(story: StoryBible, art: ArtBible): string {
  const chars = story.characters.map(c => `- ${c.name} (${c.role}): ${c.personalitySummary}`).join('\n');
  const directives = art.styleDirectives.length ? `Style directives: ${art.styleDirectives.join(', ')}.` : '';
  return `You are a manga art director. Generate exactly 3 distinct visual directions for a manga series.

Series info:
${chars}
Season arc: ${story.seasonArc}
${directives}

Return a JSON object with a "directions" array of exactly 3 items, each with:
- id (kebab-case slug)
- title (2-4 words, evocative)
- tagline (one sentence describing the visual atmosphere)
- scenePrompt (a detailed single-panel image generation prompt that establishes this direction's look)

Make the 3 directions genuinely distinct — different lighting, palette, linework, and atmosphere.`;
}

export function buildRegenDirectionPrompt(currentDirection: { title: string; tagline: string; scenePrompt: string }, feedback: string): string {
  return `Revise this manga visual direction based on the feedback.

Current direction:
Title: ${currentDirection.title}
Tagline: ${currentDirection.tagline}
Scene prompt: ${currentDirection.scenePrompt}

Feedback: ${feedback}

Return a JSON object with a single direction: { id, title, tagline, scenePrompt }.`;
}

export function buildConceptPanelPrompt(direction: { title: string; scenePrompt: string }, panelIndex: number): string {
  const diversityHints = [
    'wide establishing shot, full environment visible',
    'medium shot, character interaction focus',
    'close-up, emotional intensity or texture detail',
  ];
  return `${direction.scenePrompt}\n\nComposition: ${diversityHints[panelIndex % 3]}.\nNo text, no watermark, no logos.`;
}
