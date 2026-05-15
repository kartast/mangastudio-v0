import { createOpenAI } from '@ai-sdk/openai';

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const textModel = openai('gpt-4.5');
export const imageModel = openai.image('gpt-image-1');

export const ALLOWED_TEXT_MODELS = ['gpt-4.5', 'gpt-4o', 'gpt-4o-mini'] as const;
export const ALLOWED_IMAGE_MODELS = ['gpt-image-1'] as const;
