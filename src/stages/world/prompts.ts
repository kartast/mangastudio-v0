import type { ArtBible } from '@/lib/types';

type ArtFormData = Omit<ArtBible, 'schemaVersion'>;

export function buildArtBibleFromForm(data: ArtFormData): ArtBible {
  return { schemaVersion: 1, ...data };
}
