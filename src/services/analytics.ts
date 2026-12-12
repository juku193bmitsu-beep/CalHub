const STORAGE_KEY_ANON_ID = 'calhub_anon_id_v1';
const STORAGE_KEY_UTM = 'calhub_utm_params_v1';

export interface UtmParams {
  utmSource?: string;
  utmCampaign?: string;
  ref?: string;
}

export function getAnonId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY_ANON_ID);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `anon_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_KEY_ANON_ID, created);
    return created;
  } catch {
    return 'anon_ephemeral';
  }
}

export function captureUtmParams(): UtmParams {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const utmSource = params.get('utm_source') || undefined;
      const utmCampaign = params.get('utm_campaign') || undefined;
      const ref = params.get('ref') || undefined;
      if (utmSource || utmCampaign || ref) {
        const stored: UtmParams = { utmSource, utmCampaign, ref };
        localStorage.setItem(STORAGE_KEY_UTM, JSON.stringify(stored));
        return stored;
      }
    }
    const raw = localStorage.getItem(STORAGE_KEY_UTM);
    if (raw) return JSON.parse(raw) as UtmParams;
  } catch {
    // ignore
  }
  return {};
}

export function trackMetric(
  eventName: string,
  spaceId?: string,
  meta?: Record<string, unknown>
): void {
  try {
    const utm = captureUtmParams();
    const payload = {
      eventName,
      anonId: getAnonId(),
      spaceId,
      utmSource: utm.utmSource,
      utmCampaign: utm.utmCampaign,
      ref: utm.ref,
      meta,
    };
    fetch('/api/metrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Analytics must never interrupt user flow
    });
  } catch {
    // ignore
  }
}
