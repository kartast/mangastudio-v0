import type { StoryBible, ArtBible, EpisodePanel } from '@/lib/types';
import { buildImagePrompt, withStyleContext } from '@/lib/imagePrompts';

type StyleRef = { scenePrompt: string; styleDirectives: string[] } | null;

export function buildEpisodeScriptPrompt(story: StoryBible, art: ArtBible, episodeTitle: string, panelCount: number): string {
  const chars = story.characters.map(c => `- ${c.name} (${c.role}): ${c.personalitySummary}`).join('\n');
  const locs = art.locations.map(l => `- ${l.name}: ${l.description}`).join('\n');
  return `You are a manga story artist. Write a ${panelCount}-panel episode script for "${episodeTitle}".

Characters:
${chars}

Locations:
${locs}

Season arc: ${story.seasonArc}

Return a JSON object with a "panels" array of exactly ${panelCount} items. Each panel has:
- panelNumber (1-${panelCount})
- sceneDescription (vivid image generation prompt describing the panel)
- dialogue (array of { character, text })
- caption (optional narration text)
- characterIds (array of character ids present)
- locationId (optional location id)`;
}

export function buildPanelImagePrompt(panel: EpisodePanel, art: ArtBible, styleRef: StyleRef): string {
  const base = buildImagePrompt(panel.sceneDescription, art.styleDirectives);
  return withStyleContext(base, styleRef);
}
