import { pgTable, text, integer, boolean, jsonb, timestamp, unique } from 'drizzle-orm/pg-core';

export const series = pgTable('series', {
  slug: text('slug').primaryKey(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  genre: text('genre').array().notNull().default([]),
  artStyle: text('art_style').notNull(),
  logline: text('logline').notNull().default(''),
  storyBible: jsonb('story_bible'),
  artBible: jsonb('art_bible'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const artifacts = pgTable('artifacts', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().references(() => series.slug),
  kind: text('kind').notNull(),
  imageKind: text('image_kind'),
  subjectId: text('subject_id'),
  displayName: text('display_name').notNull(),
  activeVersion: integer('active_version').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const artifactVersions = pgTable('artifact_versions', {
  id: text('id').primaryKey(),
  artifactId: text('artifact_id').notNull().references(() => artifacts.id),
  n: integer('n').notNull(),
  blobUrl: text('blob_url'),
  content: jsonb('content'),
  prompt: text('prompt'),
  composedPrompt: text('composed_prompt'),
  model: text('model'),
  size: text('size'),
  quality: text('quality'),
  providerMetadata: jsonb('provider_metadata'),
  isCandidate: boolean('is_candidate').default(false),
  parentVersion: integer('parent_version'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [unique().on(t.artifactId, t.n)]);

export const jobs = pgTable('jobs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().references(() => series.slug),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('queued'),
  prompt: text('prompt').notNull(),
  model: text('model').notNull(),
  artifactId: text('artifact_id').notNull().references(() => artifacts.id),
  result: jsonb('result'),
  error: text('error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const episodes = pgTable('episodes', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().references(() => series.slug),
  title: text('title').notNull(),
  script: jsonb('script'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
