const key = (eventId: string) => `livepulse.token.${eventId}`;

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Anonymous participant identity: a random 256-bit token kept in this browser.
 * Only its SHA-256 hash is stored server-side, and the database enforces one
 * vote per participant per question.
 */
export function getParticipantToken(eventId: string): string {
  try {
    const existing = localStorage.getItem(key(eventId));
    if (existing && existing.length >= 32) return existing;
    const created = randomToken();
    localStorage.setItem(key(eventId), created);
    return created;
  } catch {
    // Storage blocked (private mode): fall back to a per-tab token.
    const w = window as unknown as Record<string, string>;
    w.__lp_token ??= randomToken();
    return w.__lp_token;
  }
}
