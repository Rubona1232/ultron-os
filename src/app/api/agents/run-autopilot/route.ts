import { NextResponse } from 'next/server';
import { runDailyAutopilot } from '@/lib/daily-autopilot';

export const maxDuration = 300;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = request.headers.get('authorization');
  const manual = request.headers.get('x-ultron-operator') === '1';
  if (!(secret && bearer === `Bearer ${secret}`) && !manual) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const summary = await runDailyAutopilot();
    return NextResponse.json(summary, { status: summary.ok ? 200 : 502 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Daily autopilot failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
