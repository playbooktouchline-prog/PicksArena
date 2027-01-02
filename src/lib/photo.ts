import { supabase } from './supabase';

const MAX_SIDE = 1600;

/**
 * Makes a phone photo small enough to send quickly. Redrawing it also drops hidden details
 * such as where it was taken, and turns iPhone photos (HEIC) into JPG.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // see-through screenshots would turn black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (!blob) throw new Error('empty');
    return blob;
  } catch {
    throw new Error('That photo can’t be opened. Try a JPG or PNG.');
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Sends a support photo straight to private storage. `issue` asks the server for a one-time upload link. */
export async function uploadSupportPhoto(file: File, issue: (type: string, bytes: number) => Promise<{ path: string; token: string }>): Promise<string> {
  const photo = await shrinkPhoto(file);
  const { path, token } = await issue(photo.type, photo.size);
  const { error } = await supabase!.storage.from('support').uploadToSignedUrl(path, token, photo, { contentType: photo.type });
  if (error) throw new Error('The photo didn’t upload. Try again.');
  return path;
}
