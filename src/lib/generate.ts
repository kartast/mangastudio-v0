import { generateObject } from 'ai';
import { textModel, ALLOWED_TEXT_MODELS } from './ai';
import { SCHEMA_REGISTRY, type SchemaKey } from './schemas';
import { createOpenAI } from '@ai-sdk/openai';

export async function runGenerateObject(schemaKey: SchemaKey, prompt: string, model?: string) {
  const resolvedModel = (ALLOWED_TEXT_MODELS as readonly string[]).includes(model ?? '')
    ? model!
    : 'gpt-4.5';

  const schema = SCHEMA_REGISTRY[schemaKey];

  let activeModel = textModel;
  if (resolvedModel !== 'gpt-4.5') {
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
    activeModel = openai(resolvedModel);
  }

  const { object } = await generateObject({
    model: activeModel,
    schema,
    prompt,
  });
  return object;
}
