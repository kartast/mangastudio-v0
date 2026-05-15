import { put, del } from '@vercel/blob';

export async function uploadImage(path: string, data: Uint8Array): Promise<string> {
  const { url } = await put(path, Buffer.from(data), { access: 'public', contentType: 'image/png' });
  return url;
}

export async function deleteBlob(url: string): Promise<void> {
  await del(url);
}

export async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
