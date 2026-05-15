import { streamText, convertToModelMessages, stepCountIs } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';

export async function POST(req: Request) {
  const body = await req.json() as {
    messages: Parameters<typeof convertToModelMessages>[0];
    context?: { screenName?: string; fields?: Array<{ name: string; label: string; value: string }> };
  };

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const screenName = body.context?.screenName ?? 'this form';
  const fields = body.context?.fields ?? [];

  const fieldList = fields.length
    ? fields
        .map(f => `  • ${f.name} (${f.label}): ${f.value ? `"${f.value}"` : '(empty)'}`)
        .join('\n')
    : '  (no writable fields on this screen — use me to brainstorm ideas)';

  const system = `You are a creative AI assistant helping a manga creator build their project. \
You are currently on the "${screenName}" screen.

Writable fields on this screen:
${fieldList}

Help the user brainstorm ideas and fill in their forms. \
When you decide to fill a field, call the fillField tool with the exact field name and your suggested content. \
You may fill multiple fields in one response. \
After filling, briefly explain what you wrote and why.`;

  const modelMessages = await convertToModelMessages(body.messages);

  const result = streamText({
    model: openai('gpt-4o-mini'),
    system,
    messages: modelMessages,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tools: {
      fillField: {
        description: 'Write content directly into a form field on the current screen.',
        parameters: z.object({
          field: z.string().describe('Exact field name from the list above'),
          value: z.string().describe('Content to write into the field'),
        }),
        execute: async ({ field, value }: { field: string; value: string }) => ({ field, value }),
      },
    } as any, // eslint-disable-line @typescript-eslint/no-explicit-any
    stopWhen: stepCountIs(10),
  });

  return result.toUIMessageStreamResponse();
}
