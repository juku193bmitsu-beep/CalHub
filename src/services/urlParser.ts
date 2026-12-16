/**
 * Parses raw text or HTML-formatted descriptions into structured segments (plain text or safe links)
 */
export interface TextSegment {
  type: 'text' | 'link';
  content: string;
  url?: string;
}

/**
 * Validates that a URL uses only http: or https: without control characters.
 * Returns the normalized safe URL or null if unsafe/invalid.
 */
export function sanitizeSafeUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  if (/[\u0000-\u001F\u007F]/.test(rawUrl)) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseLinksInText(text: string): TextSegment[] {
  if (!text) return [];

  // Match standard HTML <a href="...">label</a> or raw http(s) URLs
  const urlRegex = /(<a\s+(?:[^>]*?\s+)?href=["']([^"']*)["'][^>]*>(.*?)<\/a>)|(\bhttps?:\/\/[^\s<>"']+)/gi;

  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlRegex.exec(text)) !== null) {
    // Plain text before match
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: text.slice(lastIndex, match.index),
      });
    }

    if (match[1]) {
      // HTML <a href="...">...</a>
      const href = match[2];
      const label = match[3] || href;
      const safeUrl = sanitizeSafeUrl(href);
      if (safeUrl) {
        segments.push({
          type: 'link',
          content: label,
          url: safeUrl,
        });
      } else {
        segments.push({
          type: 'text',
          content: label,
        });
      }
    } else if (match[4]) {
      // Raw URL
      const rawUrl = match[4];
      const safeUrl = sanitizeSafeUrl(rawUrl);
      if (safeUrl) {
        segments.push({
          type: 'link',
          content: rawUrl,
          url: safeUrl,
        });
      } else {
        segments.push({
          type: 'text',
          content: rawUrl,
        });
      }
    }

    lastIndex = urlRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      type: 'text',
      content: text.slice(lastIndex),
    });
  }

  return segments;
}
