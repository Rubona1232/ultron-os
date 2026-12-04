import { NextRequest } from 'next/server';
import { VIRAL_HOLD_LOG } from '@/lib/flags';
import { runEtsyDailyDrop, type EtsyDailyDropResult } from '@/lib/etsy-autopilot';

export interface DailyAutopilotSummary {
  ok: boolean;
  b2b: { ok: boolean; error?: string; sent?: number; queued?: number; leads?: number };
  etsy: EtsyDailyDropResult | { ok: false; error: string; drafts: [] };
  viral: { skipped: true; message: string };
}

async function runBaySightScout(): Promise<DailyAutopilotSummary['b2b']> {
  const { POST } = await import('@/app/api/agents/b2b-generate/route');
  const response = await POST(
    new NextRequest('https://ultron.local/api/agents/b2b-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        autoSend: true,
        verifiedOnly: true,
        batchSize: 5,
        targetIndustry: '3PL warehouses, cosmetics & candle manufacturers, e-commerce fulfillment',
        location: 'Southern California, Valencia, Los Angeles',
      }),
    })
  );
  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    sent?: { length?: number } | unknown[];
    queued?: { length?: number } | unknown[];
    leads?: unknown[];
  } | null;
  return {
    ok: Boolean(payload?.ok),
    error: payload?.ok ? undefined : payload?.error || `BaySight scout returned HTTP ${response.status}.`,
    sent: Array.isArray(payload?.sent) ? payload.sent.length : 0,
    queued: Array.isArray(payload?.queued) ? payload.queued.length : 0,
    leads: Array.isArray(payload?.leads) ? payload.leads.length : 0,
  };
}

export async function runDailyAutopilot(): Promise<DailyAutopilotSummary> {
  let b2b: DailyAutopilotSummary['b2b'] = { ok: false, error: 'BaySight scout did not run.' };
  try {
    b2b = await runBaySightScout();
  } catch (error) {
    b2b = { ok: false, error: error instanceof Error ? error.message : 'BaySight autopilot failed.' };
  }

  let etsy: DailyAutopilotSummary['etsy'];
  try {
    etsy = await runEtsyDailyDrop();
  } catch (error) {
    etsy = {
      ok: false,
      error: error instanceof Error ? error.message : 'Sunday & Stem autopilot failed.',
      drafts: [],
    };
  }

  console.log(VIRAL_HOLD_LOG);

  return {
    ok: b2b.ok || Boolean('ok' in etsy && etsy.ok),
    b2b,
    etsy,
    viral: { skipped: true, message: VIRAL_HOLD_LOG },
  };
}

export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get('authorization') === `Bearer ${secret}`;
}
