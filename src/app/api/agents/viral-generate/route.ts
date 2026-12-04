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
  buildDemoViralBatch,
  buildGenerateSystemPrompt,
  buildGenerateUserPrompt,
  clipsFromModelPayload,
  materializeViralClip,
  parseGenerateRequest,
  parseModelJson,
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

export async function POST(req: NextRequest) {
  if (VIRAL_BAY_PAUSED) {
    return NextResponse.json({ ok: false, error: VIRAL_HOLD_LOG }, { status: 423 });
  }
  try {
    logOpenAIKeySource();
    const request = parseGenerateRequest(await req.json().catch(() => ({})));
    if (!request.topic.trim()) {
      return NextResponse.json(
        { ok: false, error: 'Add a video idea or topic before generating.' },
        { status: 400 }
      );
    }

    if (!isServerLiveMode()) {
      const items = buildDemoViralBatch(request);
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        items,
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: ROOM_IDS['viral-clips'],
            agent_name: 'HOOK-MINER',
            level: 'success',
            message: `Scored ${items.length} ${request.targetLength} hooks for "${request.topic}" [${request.hookStyle}].`,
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
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so viral clips are not blocked by RLS.',
        },
        { status: 500 }
      );
    }

    const openai = getOpenAIClient();
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      response_format: { type: 'json_object' },
      temperature: 0.8,
      messages: [
        { role: 'system', content: buildGenerateSystemPrompt() },
        { role: 'user', content: buildGenerateUserPrompt(request) },
      ],
    });

    const parsed = parseModelJson<unknown>(
      completion.choices[0]?.message?.content || '{"clips":[]}'
    );
    const clips = clipsFromModelPayload(parsed);
    if (clips.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'The model returned no video cards.' },
        { status: 502 }
      );
    }

    const stamp = Date.now();
    const items = clips.slice(0, 2).map((clip, index, list) =>
      materializeViralClip(
        clip,
        request,
        index,
        crypto.randomUUID(),
        new Date(stamp + (list.length - index) * 10).toISOString()
      )
    );

    const rows = items.map((item) => ({
      id: item.id,
      room_id: item.room_id,
      niche: item.niche,
      title: item.title,
      description: item.description,
      seo_tags: item.seo_tags,
      image_url: item.image_url,
      external_id: null,
      status: item.status,
      metadata: item.metadata ?? {},
      created_at: item.created_at,
    }));

    const { data: saved, error } = await supabase
      .from('pipeline_items')
      .insert(rows)
      .select();

    if (error) throw error;

    const savedItems = saved?.length ? saved : items;
    const logId = crypto.randomUUID();
    const logMessage = `Queued ${savedItems.length} video packages for "${request.topic}" (${request.hookStyle}, ${request.targetLength}).`;
    const { data: logs, error: logError } = await supabase
      .from('activity_logs')
      .insert({
        id: logId,
        room_id: ROOM_IDS['viral-clips'],
        agent_name: 'CLIP-CUTTER',
        level: 'success',
        message: logMessage,
      })
      .select();

    const warning = logError
      ? `Videos saved, but the activity log failed: ${logError.message}`
      : undefined;

    const { error: agentError } = await supabase
      .from('agents')
      .update({
        state: 'awaiting_approval',
        current_task: `${savedItems.length} videos ready for "${request.topic}"`,
      })
      .eq('name', 'CLIP-CUTTER');
    if (agentError && !warning) {
      console.error('[viral-generate] agent status update failed:', agentError.message);
    }

    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      items: savedItems,
      logs: logs || [],
      warning,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to generate viral clips') },
      { status: 500 }
    );
  }
}
