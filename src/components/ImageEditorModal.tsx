'use client';
import { useRef, useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type Props = {
  imageUrl: string;
  artifactId: string;
  slug: string;
  onClose: () => void;
  onAccepted: (newBlobUrl: string) => void;
};

export function ImageEditorModal({ imageUrl, artifactId, slug, onClose, onAccepted }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [painting, setPainting] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageUrl;
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
    };
  }, [imageUrl]);

  const paint = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!painting) return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    const ctx = canvas.getContext('2d')!;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.beginPath();
    ctx.arc(x, y, 24 * scaleX, 0, Math.PI * 2);
    ctx.fill();
    setHasMask(true);
  }, [painting]);

  async function generateEdit() {
    if (!prompt.trim()) return;
    setLoading(true);
    setError('');
    try {
      const canvas = canvasRef.current!;
      const maskBase64 = canvas.toDataURL('image/png').split(',')[1];
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug, kind: 'image', prompt,
          baseArtifactId: artifactId,
          maskBase64,
          sourceImageBlobUrl: imageUrl,
          artifactMeta: { displayName: 'Edit', imageKind: 'misc' },
        }),
      });
      const { jobId } = await res.json();
      const iv = setInterval(async () => {
        const status = await fetch(`/api/generate/${jobId}/status`).then(r => r.json());
        if (status.status === 'done' && status.result?.blobUrl) {
          clearInterval(iv);
          setLoading(false);
          onAccepted(status.result.blobUrl);
        }
        if (status.status === 'error') {
          clearInterval(iv);
          setLoading(false);
          setError(status.error ?? 'Generation failed');
        }
      }, 2000);
    } catch (e) {
      setLoading(false);
      setError(String(e));
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-background rounded-xl shadow-xl max-w-2xl w-full space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg">Edit Image</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">✕</button>
        </div>

        <p className="text-xs text-muted-foreground">Paint over the area you want to change, then describe the edit.</p>

        <canvas
          ref={canvasRef}
          className="w-full rounded border cursor-crosshair"
          style={{ maxHeight: '400px', objectFit: 'contain' }}
          onMouseDown={() => setPainting(true)}
          onMouseUp={() => setPainting(false)}
          onMouseLeave={() => setPainting(false)}
          onMouseMove={paint}
        />

        <Textarea
          placeholder="Describe what to change in the painted area…"
          rows={3}
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          disabled={loading}
        />

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex gap-2">
          <Button onClick={generateEdit} disabled={loading || !hasMask || !prompt.trim()}>
            {loading ? 'Generating…' : 'Generate Edit'}
          </Button>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}
