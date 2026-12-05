'use client';

export interface SharePayload {
  title: string;
  text: string;
  url?: string;
}

export type ShareOutcome = 'native' | 'copied' | 'cancelled' | 'failed';

export function buildWhatsAppShareUrl(text: string, url?: string): string {
  const full = url ? `${text}\n\n${url}` : text;
  return `https://wa.me/?text=${encodeURIComponent(full)}`;
}

export async function shareInstitutionalItem({
  title,
  text,
  url,
}: SharePayload): Promise<ShareOutcome> {
  const shareUrl =
    url ?? (typeof window !== 'undefined' ? window.location.href : undefined);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        text,
        url: shareUrl,
      });
      return 'native';
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard fallback when desktop browser rejects navigator.share
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      const composed = [title, text, shareUrl].filter(Boolean).join('\n');
      await navigator.clipboard.writeText(composed);
      return 'copied';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}
