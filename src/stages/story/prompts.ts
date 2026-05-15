import type { StoryBible } from '@/lib/types';

type StoryFormData = Omit<StoryBible, 'schemaVersion'>;

export function buildStoryBibleFromForm(data: StoryFormData): StoryBible {
  return { schemaVersion: 1, ...data };
}
