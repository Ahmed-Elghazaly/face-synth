/** File names for recordings: facetone-talk-box-2026-12-20-0345.webm */

export function recordingFilename(patchName: string, mimeType: string, date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  const slug =
    patchName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'take';
  return `facetone-${slug}-${stamp}.${extensionFor(mimeType)}`;
}

export function extensionFor(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'video/mp4') return 'mp4';
  if (base === 'audio/mp4') return 'm4a';
  if (base === 'audio/ogg') return 'ogg';
  if (base.startsWith('audio/')) return 'weba';
  return 'webm';
}

/** The first MIME type the browser can record, from best to most compatible. */
export function pickMimeType(isSupported: (type: string) => boolean, video: boolean): string | null {
  const candidates = video
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'];
  return candidates.find((type) => isSupported(type)) ?? null;
}
