import { task } from '@trigger.dev/sdk';
import { generateImage } from 'ai';
import { openai } from '@ai-sdk/openai';
import { uploadImage, fetchImageBuffer } from '@/lib/blob';
import { addArtifactVersion, updateJobStatus } from '@/lib/db';
import type { GenerateImagePayload } from '@/lib/types';

export const generateImageTask = task({
  id: 'generate-image',
  run: async (payload: GenerateImagePayload) => {
    await updateJobStatus(payload.jobId, 'running');

    try {
      let promptInput:
        | string
        | { text: string; images: Buffer[]; mask?: Buffer };

      if (payload.sourceImageBlobUrl) {
        const sourceBuffer = await fetchImageBuffer(payload.sourceImageBlobUrl);
        const mask = payload.maskBlobUrl
          ? await fetchImageBuffer(payload.maskBlobUrl)
          : undefined;
        promptInput = {
          text: payload.prompt,
          images: [sourceBuffer],
          ...(mask ? { mask } : {}),
        };
      } else if (payload.styleRefBlobUrl) {
        const styleBuffer = await fetchImageBuffer(payload.styleRefBlobUrl);
        promptInput = { text: payload.prompt, images: [styleBuffer] };
      } else {
        promptInput = payload.prompt;
      }

      const { images, providerMetadata } = await generateImage({
        model: openai.image('gpt-image-1'),
        prompt: promptInput,
        size: (payload.size as `${number}x${number}`) ?? '1024x1024',
        providerOptions: { openai: { quality: payload.quality ?? 'medium' } },
      });

      const blobUrl = await uploadImage(
        `artifacts/${payload.artifactId}/v${payload.versionN}.png`,
        images[0].uint8Array,
      );

      await addArtifactVersion({ ...payload, blobUrl, providerMetadata });
      await updateJobStatus(payload.jobId, 'done', {
        blobUrl,
        versionN: payload.versionN,
        artifactId: payload.artifactId,
      });

      return { blobUrl };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await updateJobStatus(payload.jobId, 'error', undefined, message);
      throw err;
    }
  },
});
