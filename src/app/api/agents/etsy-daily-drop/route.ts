import { NextResponse } from 'next/server';
import { runEtsyDailyDrop } from '@/lib/etsy-autopilot';
import { getOpenAIApiKey } from '@/lib/openai';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { ROOM_IDS } from '@/types/ultron';

export const maxDuration = 300;

export async function POST() {
  if (!isServerLiveMode() || !getOpenAIApiKey()) {
    return NextResponse.json(
      { ok: false, error: 'Sunday & Stem daily drop runs in LIVE mode. Add OpenAI and Supabase keys first.' },
      { status: 400 }
    );
  }
  try {
    const result = await runEtsyDailyDrop();
    const supabase = getAdminSupabase();
    if (supabase && result.logs.length === 0 && result.error) {
      await supabase.from('activity_logs').insert({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'PRINT-SYNC',
        level: 'error',
        message: result.error,
      });
    }
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sunday & Stem daily drop failed';
    return NextResponse.json({ ok: false, error: message, drafts: [] }, { status: 500 });
  }
}
