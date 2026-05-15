import type { z } from 'zod';
import type { StoryBibleSchema, ArtBibleSchema, DirectionOptionsSchema, EpisodeScriptSchema } from './schemas';

export type StoryBible = z.infer<typeof StoryBibleSchema>;
export type ArtBible = z.infer<typeof ArtBibleSchema>;
export type DirectionOptions = z.infer<typeof DirectionOptionsSchema>;
export type DirectionOption = DirectionOptions['directions'][number];
export type EpisodeScript = z.infer<typeof EpisodeScriptSchema>;
export type EpisodePanel = EpisodeScript['panels'][number];

export type ImageKind = 'char' | 'location' | 'panel' | 'misc';
export type JobStatus = 'queued' | 'running' | 'done' | 'error';

export type ArtifactMeta = {
  imageKind?: ImageKind;
  subjectId?: string;
  displayName: string;
  episodeId?: string;
};

export type GenerateImagePayload = {
  jobId: string;
  slug: string;
  artifactId: string;
  versionN: number;
  prompt: string;
  model: string;
  size: string;
  quality: string;
  styleRefBlobUrl?: string;
  sourceImageBlobUrl?: string;
  maskBlobUrl?: string;
};

export type JobResult = {
  blobUrl: string;
  versionN: number;
  artifactId: string;
};
