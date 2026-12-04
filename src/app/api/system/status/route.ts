import { NextRequest, NextResponse } from 'next/server';
import {
  hasOpenAIEnv,
  hasPrintifyEnv,
  hasResendEnv,
  hasSupabaseEnv,
  isServerLiveMode,
} from '@/lib/supabase';

export async function GET(req: NextRequest) {
  void req.headers.get('user-agent');
  return NextResponse.json({
    mode: isServerLiveMode() ? 'LIVE' : 'DEMO',
    hasSupabase: hasSupabaseEnv(),
    hasOpenAI: hasOpenAIEnv(),
    hasResend: hasResendEnv(),
    hasPrintify: hasPrintifyEnv(),
  });
}
