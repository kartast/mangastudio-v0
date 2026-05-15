'use client';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';

type Input = { label: string; value: string };

type Props = {
  inputs: Input[];
  defaultPrompt: string;
  defaultModel: string;
  allowedModels: string[];
  variants?: number;
  onGenerate: (prompt: string, model: string, variants: number) => void;
  onReset?: () => void;
  loading: boolean;
  status?: string;
  error?: string;
  disabled?: { reason: string };
};

export function PromptPanel({
  inputs, defaultPrompt, defaultModel, allowedModels,
  variants: defaultVariants = 1, onGenerate, onReset,
  loading, status, error, disabled,
}: Props) {
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [model, setModel] = useState(defaultModel);
  const [variants, setVariants] = useState(defaultVariants);
  const isDirty = prompt !== defaultPrompt;

  useEffect(() => { setPrompt(defaultPrompt); }, [defaultPrompt]);

  return (
    <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
      {inputs.length > 0 && (
        <div className="p-4 border-b">
          <p className="text-xs font-medium text-muted-foreground mb-2">Inputs</p>
          <div className="flex flex-wrap gap-1">
            {inputs.map((inp) => (
              <Badge key={inp.label} variant="secondary">
                {inp.label}: {inp.value}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-muted-foreground">Prompt</label>
          {isDirty && (
            <button
              onClick={() => { setPrompt(defaultPrompt); onReset?.(); }}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              Reset
            </button>
          )}
        </div>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={6}
          disabled={loading}
          className="font-mono text-sm resize-none"
        />

        <div className="flex items-center gap-2">
          <Select value={model} onValueChange={(v) => v && setModel(v)} disabled={loading}>
            <SelectTrigger className="w-40 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allowedModels.map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {defaultVariants > 1 && (
            <Select value={String(variants)} onValueChange={(v) => v && setVariants(Number(v))} disabled={loading}>
              <SelectTrigger className="w-28 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4].map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} variant{n > 1 ? 's' : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            onClick={() => onGenerate(prompt, model, variants)}
            disabled={loading || !!disabled || !prompt.trim()}
            title={disabled?.reason}
            className="ml-auto"
          >
            {loading ? 'Generating…' : 'Generate →'}
          </Button>
        </div>

        {status && <p className="text-xs text-muted-foreground">{status}</p>}
        {error && (
          <div className="rounded bg-destructive/10 border border-destructive/20 p-2">
            <p className="text-xs text-destructive">{error}</p>
            <button onClick={() => onGenerate(prompt, model, variants)} className="text-xs underline mt-1">
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
