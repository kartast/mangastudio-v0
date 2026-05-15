import { task, batch } from '@trigger.dev/sdk';
import { generateImageTask } from './generate-image';
import type { GenerateImagePayload } from '@/lib/types';

export const generateImageBatchTask = task({
  id: 'generate-image-batch',
  run: async (payload: { items: GenerateImagePayload[] }) => {
    const results = await batch.triggerByTaskAndWait(
      payload.items.map(item => ({ task: generateImageTask, payload: item })),
    );
    return results;
  },
});
