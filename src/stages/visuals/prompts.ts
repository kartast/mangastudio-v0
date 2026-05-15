import type { ArtBible, StoryBible } from '@/lib/types';
import { buildImagePrompt, withStyleContext } from '@/lib/imagePrompts';

type StyleRef = { scenePrompt: string; styleDirectives: string[] } | null;

export function buildCharacterPrompt(
  char: ArtBible['characters'][0],
  storyChar: StoryBible['characters'][0],
  art: ArtBible,
  styleRef: StyleRef,
): string {
  const base = buildImagePrompt(
    `Character portrait of ${storyChar.name} (${storyChar.role}). ${char.physicalDescription}. Costume: ${char.costume}. ${char.distinguishingFeatures}.`,
    art.styleDirectives,
  );
  return withStyleContext(base, styleRef);
}

export function buildLocationPrompt(
  loc: ArtBible['locations'][0],
  art: ArtBible,
  styleRef: StyleRef,
): string {
  const base = buildImagePrompt(
    `Environment concept art: ${loc.name}. ${loc.description}. Mood: ${loc.mood}.`,
    art.styleDirectives,
  );
  return withStyleContext(base, styleRef);
}
