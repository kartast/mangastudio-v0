import type { ComponentType } from 'react';
import { StoryStage } from './story/page';
import { WorldStage } from './world/page';
import { ConceptStage } from './concept/page';
import { VisualsStage } from './visuals/page';
import { EpisodeStage } from './episode/page';

export type StageConfig = {
  id: string;
  title: string;
  description: string;
  component: ComponentType<{ slug: string }>;
};

export const STAGES: StageConfig[] = [
  { id: 'story',   title: 'Story',   description: 'Define narrative foundation', component: StoryStage },
  { id: 'world',   title: 'World',   description: 'Define visual vocabulary',    component: WorldStage },
  { id: 'concept', title: 'Concept', description: 'Choose visual direction',      component: ConceptStage },
  { id: 'visuals', title: 'Visuals', description: 'Generate character & location refs', component: VisualsStage },
  { id: 'episode', title: 'Episode', description: 'Script and generate panels',   component: EpisodeStage },
];
