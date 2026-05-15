import { z } from 'zod';

const CharacterSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(['protagonist', 'antagonist', 'supporting']),
  personalitySummary: z.string(),
  relationships: z.array(z.string()),
});

const WorldRuleSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });
const FactionSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });

export const StoryBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(CharacterSchema),
  worldRules: z.array(WorldRuleSchema),
  factions: z.array(FactionSchema),
  seasonArc: z.string(),
});

const ArtCharacterSchema = z.object({
  id: z.string(),
  physicalDescription: z.string(),
  costume: z.string(),
  distinguishingFeatures: z.string(),
});

const ArtLocationSchema = z.object({ id: z.string(), name: z.string(), description: z.string(), mood: z.string() });
const ArtPropSchema = z.object({ id: z.string(), name: z.string(), description: z.string() });

export const ArtBibleSchema = z.object({
  schemaVersion: z.literal(1),
  characters: z.array(ArtCharacterSchema),
  locations: z.array(ArtLocationSchema),
  props: z.array(ArtPropSchema),
  styleDirectives: z.array(z.string()),
});

const DirectionOptionSchema = z.object({
  id: z.string(),
  title: z.string(),
  tagline: z.string(),
  scenePrompt: z.string(),
});

export const DirectionOptionsSchema = z.object({
  directions: z.array(DirectionOptionSchema).length(3),
});

export const EpisodeScriptSchema = z.object({
  panels: z.array(z.object({
    panelNumber: z.number(),
    sceneDescription: z.string(),
    dialogue: z.array(z.object({ character: z.string(), text: z.string() })),
    caption: z.string().optional(),
    characterIds: z.array(z.string()),
    locationId: z.string().optional(),
  })),
});

export const SCHEMA_REGISTRY = {
  DirectionOptions: DirectionOptionsSchema,
  StoryBible: StoryBibleSchema,
  ArtBible: ArtBibleSchema,
  EpisodeScript: EpisodeScriptSchema,
} as const;

export type SchemaKey = keyof typeof SCHEMA_REGISTRY;
