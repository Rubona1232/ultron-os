const MAX_ERROR_LENGTH = 220;

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function statusFrom(raw: string, fallback = '521'): string {
  const match = raw.match(/\b(52[0-6]|500|502|503|504)\b/);
  return match?.[1] || fallback;
}

/** One-line error text safe to store in activity_logs and show in the terminal. */
export function formatErrorMessage(raw: string, serviceName?: string): string {
  const text = collapse(raw || '');
  const looksHtml = /<!doctype|<html|cloudflare/i.test(text);
  let summary = text;
  if (looksHtml) {
    const status = statusFrom(text);
    summary = `[${status}] Upstream server unreachable (${serviceName || 'unknown service'})`;
  }
  if (!summary) summary = `Upstream request failed (${serviceName || 'unknown service'})`;
  if (summary.length > MAX_ERROR_LENGTH) {
    summary = `${summary.slice(0, MAX_ERROR_LENGTH - 1)}…`;
  }
  return summary;
}

/** Server log for a failed upstream response. Returns the sanitized message. */
export function logUpstreamFailure(
  serviceName: string,
  status: number,
  host: string,
  body: string
): string {
  const clean = formatErrorMessage(body || `HTTP ${status}`, serviceName);
  console.error(`[upstream] ${serviceName} ${host} HTTP ${status}: ${clean}`);
  return clean;
}
