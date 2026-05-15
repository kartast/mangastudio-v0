type StyleRefContext = {
  scenePrompt: string;
  styleDirectives: string[];
} | null;

export function withStyleContext(basePrompt: string, styleRef: StyleRefContext): string {
  if (!styleRef) return basePrompt;
  const directives = styleRef.styleDirectives.length
    ? ` ${styleRef.styleDirectives.join('. ')}.`
    : '';
  return `Style reference: ${styleRef.scenePrompt}.${directives}\n\n${basePrompt}`;
}

export function buildImagePrompt(userPrompt: string, styleDirectives: string[]): string {
  const suffix = styleDirectives.length
    ? `\n\nStyle constraints: ${styleDirectives.join('; ')}.\nNo text, no watermark, no logos, no signatures.`
    : '\n\nNo text, no watermark, no logos, no signatures.';
  return `${userPrompt}${suffix}`;
}
