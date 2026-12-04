import { NextRequest, NextResponse } from 'next/server';
import {
  getOpenAIApiKey,
  getOpenAIClient,
  logOpenAIKeySource,
} from '@/lib/openai';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import { VIRAL_BAY_PAUSED, VIRAL_HOLD_LOG } from '@/lib/flags';
import { ROOM_IDS } from '@/types/ultron';
import {
  buildHooksSystemPrompt,
  buildHooksUserPrompt,
  freshAltHooks,
  isUuid,
  parseModelJson,
  takeAltHooks,
} from '@/lib/viral';

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    return error.message;
  }
  return fallback;
}

function asMeta(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>) };
  }
  return {};
}

export async function POST(req: NextRequest) {
  if (VIRAL_BAY_PAUSED) {
    return NextResponse.json({ ok: false, error: VIRAL_HOLD_LOG }, { status: 423 });
  }
  try {
    logOpenAIKeySource();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const hook = typeof body.hook === 'string' ? body.hook.trim() : '';
    const script = typeof body.script === 'string' ? body.script.trim() : '';
    const hookStyle = typeof body.hookStyle === 'string' ? body.hookStyle.trim() : 'Mix All';
    const preset = typeof body.preset === 'string' ? body.preset.trim() : 'custom';

    if (!itemId) {
      return NextResponse.json({ ok: false, error: 'Missing itemId.' }, { status: 400 });
    }
    if (!hook && !topic && !title) {
      return NextResponse.json(
        { ok: false, error: 'Missing the hook to vary.' },
        { status: 400 }
      );
    }

    const fallbackHooks = freshAltHooks(hook || title || topic, topic || title, hookStyle);

    if (!isServerLiveMode()) {
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        persisted: false,
        itemId,
        alt_hooks: fallbackHooks,
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: ROOM_IDS['viral-clips'],
            agent_name: 'HOOK-MINER',
            level: 'info',
            message: `Cut 3 alternate hooks for "${title || topic || 'video'}" without rewriting the script.`,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }

    if (!getOpenAIApiKey()) {
      return NextResponse.json(
        { ok: false, error: 'Missing OPENAI_API_KEY.' },
        { status: 500 }
      );
    }

    const supabase = getAdminSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so hook rewrites are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    const openai = getOpenAIClient();
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.9,
      messages: [
        { role: 'system', content: buildHooksSystemPrompt() },
        {
          role: 'user',
          content: buildHooksUserPrompt({
            topic: topic || title,
            title: title || topic,
            hook: hook || title,
            script,
            hookStyle,
            preset,
          }),
        },
      ],
    });

    const parsed = parseModelJson<{ alt_hooks?: unknown }>(
      completion.choices[0]?.message?.content || '{"alt_hooks":[]}'
    );
    const altHooks = takeAltHooks(parsed.alt_hooks, hook || title, topic || title);

    let item = null;
    let persisted = false;
    if (isUuid(itemId)) {
      const { data: existing, error: readError } = await supabase
        .from('pipeline_items')
        .select('*')
        .eq('id', itemId)
        .eq('room_id', ROOM_IDS['viral-clips'])
        .maybeSingle();
      if (readError) throw readError;
      if (existing) {
        const metadata = { ...asMeta(existing.metadata), alt_hooks: altHooks };
        const { data: updated, error: updateError } = await supabase
          .from('pipeline_items')
          .update({ metadata })
          .eq('id', itemId)
          .eq('room_id', ROOM_IDS['viral-clips'])
          .select('*')
          .single();
        if (updateError) throw updateError;
        item = updated;
        persisted = true;
      }
    }

    const logId = crypto.randomUUID();
    const logRow = {
      id: logId,
      room_id: ROOM_IDS['viral-clips'],
      agent_name: 'HOOK-MINER',
      level: 'info' as const,
      message: `Cut 3 alternate hooks for "${title || topic || 'video'}" without rewriting the script.`,
    };
    const { data: logs, error: logError } = await supabase
      .from('activity_logs')
      .insert(logRow)
      .select();
    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      persisted,
      itemId,
      item,
      alt_hooks: altHooks,
      logs: logs || [],
      warning: logError
        ? `Hooks were generated, but the activity log failed: ${logError.message}`
        : undefined,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to generate alternate hooks') },
      { status: 500 }
    );
  }
}
