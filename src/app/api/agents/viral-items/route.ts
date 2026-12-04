import { connection, NextRequest, NextResponse } from 'next/server';
import { SupabaseClient } from '@supabase/supabase-js';
import { getAdminSupabase, isServerLiveMode } from '@/lib/supabase';
import {
  PipelineItemMetadata,
  PipelineItemStatus,
  ROOM_IDS,
} from '@/types/ultron';
import { isUuid, toViralInsertRow } from '@/lib/viral';

const VIRAL_ROOM = ROOM_IDS['viral-clips'];
const STATUSES: PipelineItemStatus[] = ['needs_approval', 'published', 'rejected'];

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

function adminOrError() {
  if (!isServerLiveMode()) {
    return { demo: true as const, supabase: null, error: null };
  }
  const supabase = getAdminSupabase();
  if (!supabase) {
    return {
      demo: false as const,
      supabase: null,
      error: NextResponse.json(
        {
          ok: false,
          error:
            'Supabase admin client is unavailable. Set SUPABASE_SERVICE_ROLE_KEY so viral queue updates are not blocked by RLS.',
        },
        { status: 500 }
      ),
    };
  }
  return { demo: false as const, supabase, error: null };
}

function asMeta(value: unknown): PipelineItemMetadata {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as PipelineItemMetadata) };
  }
  return {};
}

async function writePipelineRow(
  supabase: SupabaseClient,
  id: string,
  updates: Record<string, unknown>
) {
  let payload: Record<string, unknown> = { ...updates };
  let lastMessage = 'Failed to update viral clip';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { data, error } = await supabase
      .from('pipeline_items')
      .update(payload)
      .eq('id', id)
      .eq('room_id', VIRAL_ROOM)
      .select('*')
      .single();
    if (!error) return data;
    lastMessage = error.message || lastMessage;
    const missing = /column "([^"]+)"/i.exec(lastMessage)?.[1];
    if (!missing || !(missing in payload) || missing === 'metadata') break;
    const dropped = payload[missing];
    const next = { ...payload };
    delete next[missing];
    next.metadata = { ...asMeta(next.metadata), [missing]: dropped };
    payload = next;
  }
  throw new Error(lastMessage);
}

async function insertLog(
  supabase: SupabaseClient,
  message: string,
  level: 'info' | 'success' | 'warn' | 'error' = 'info'
) {
  const row = {
    id: crypto.randomUUID(),
    room_id: VIRAL_ROOM,
    agent_name: 'CLIP-CUTTER',
    level,
    message,
  };
  const { data, error } = await supabase.from('activity_logs').insert(row).select();
  if (error) {
    return {
      logs: [] as unknown[],
      warning: `Supabase activity log failed: ${error.message}`,
    };
  }
  return { logs: data ?? [], warning: undefined };
}

export async function GET() {
  try {
    await connection();
    const admin = adminOrError();
    if (admin.error) return admin.error;
    if (admin.demo || !admin.supabase) {
      return NextResponse.json({ mode: 'DEMO', ok: true, items: [] });
    }

    const { data, error } = await admin.supabase
      .from('pipeline_items')
      .select('*')
      .eq('room_id', VIRAL_ROOM)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });

    if (error) throw error;
    return NextResponse.json({ mode: 'LIVE', ok: true, items: data ?? [] });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to load viral clips') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = adminOrError();
    if (admin.error) return admin.error;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ ok: false, error: 'Missing a video title.' }, { status: 400 });
    }

    const status = STATUSES.includes(body.status as PipelineItemStatus)
      ? (body.status as PipelineItemStatus)
      : 'needs_approval';
    const seoTags = Array.isArray(body.seo_tags)
      ? body.seo_tags.filter((tag): tag is string => typeof tag === 'string')
      : [];
    const createdAt = new Date().toISOString();
    const row = toViralInsertRow(
      {
        id: typeof body.id === 'string' ? body.id : crypto.randomUUID(),
        room_id: VIRAL_ROOM,
        niche: typeof body.niche === 'string' && body.niche.trim() ? body.niche.trim() : title,
        title,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description
            : title,
        seo_tags: seoTags,
        image_url: typeof body.image_url === 'string' ? body.image_url : '',
        external_id: null,
        status,
        metadata: asMeta(body.metadata),
        created_at: createdAt,
      },
      createdAt
    );

    if (admin.demo || !admin.supabase) {
      return NextResponse.json({
        mode: 'DEMO',
        ok: true,
        item: { ...row, metadata: row.metadata },
        logs: [
          {
            id: crypto.randomUUID(),
            room_id: VIRAL_ROOM,
            agent_name: 'HOOK-MINER',
            level: 'success',
            message: `Promoted a custom hook into the viral draft queue.`,
            created_at: createdAt,
          },
        ],
      });
    }

    const { data, error } = await admin.supabase
      .from('pipeline_items')
      .insert(row)
      .select('*')
      .single();
    if (error) throw error;

    const logged = await insertLog(
      admin.supabase,
      `Promoted "${title.slice(0, 80)}" into the viral draft queue.`,
      'success'
    );
    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      item: data,
      logs: logged.logs,
      warning: logged.warning,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to save viral clip') },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = adminOrError();
    if (admin.error) return admin.error;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    if (!itemId) {
      return NextResponse.json({ ok: false, error: 'Missing itemId.' }, { status: 400 });
    }
    if (body.status !== undefined && !STATUSES.includes(body.status as PipelineItemStatus)) {
      return NextResponse.json(
        { ok: false, error: 'Unknown viral clip status.' },
        { status: 400 }
      );
    }

    if (admin.demo || !admin.supabase) {
      return NextResponse.json({ mode: 'DEMO', ok: true, itemId });
    }
    if (!isUuid(itemId)) {
      return NextResponse.json(
        { ok: false, error: 'That clip is local-only and has no Supabase id.' },
        { status: 400 }
      );
    }

    const { data: existing, error: readError } = await admin.supabase
      .from('pipeline_items')
      .select('*')
      .eq('id', itemId)
      .eq('room_id', VIRAL_ROOM)
      .maybeSingle();
    if (readError) throw readError;
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: 'Viral clip was not found.' },
        { status: 404 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.niche === 'string') updates.niche = body.niche;
    if (typeof body.title === 'string' && body.title.trim()) updates.title = body.title.trim();
    if (typeof body.description === 'string') updates.description = body.description;
    if (typeof body.image_url === 'string') updates.image_url = body.image_url;
    if (typeof body.status === 'string') updates.status = body.status;
    if (Array.isArray(body.seo_tags)) {
      updates.seo_tags = body.seo_tags.filter((tag): tag is string => typeof tag === 'string');
    }
    if (body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)) {
      updates.metadata = { ...asMeta(existing.metadata), ...asMeta(body.metadata) };
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { ok: false, error: 'No viral clip fields to save.' },
        { status: 400 }
      );
    }

    const updated = await writePipelineRow(admin.supabase, itemId, updates);
    const title =
      typeof updated.title === 'string' && updated.title
        ? updated.title
        : existing.title;
    const stage =
      updated.metadata &&
      typeof updated.metadata === 'object' &&
      'production_stage' in updated.metadata
        ? String(updated.metadata.production_stage ?? 'draft')
        : '';
    const action =
      body.status === 'needs_approval'
        ? `Sent "${title}" back to drafts.`
        : body.status === 'published'
          ? `Approved "${title}" into the production queue.`
          : body.status === 'rejected'
            ? `Rejected "${title}".`
            : stage && body.metadata && typeof body.metadata === 'object' && 'production_stage' in body.metadata && Object.keys(updates).length === 1
              ? `Moved "${title}" to ${stage}.`
              : `Saved edits on "${title}" in place.`;
    const logged = await insertLog(
      admin.supabase,
      action,
      body.status === 'rejected' ? 'warn' : 'success'
    );
    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      item: updated,
      logs: logged.logs,
      warning: logged.warning,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to update viral clip') },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = adminOrError();
    if (admin.error) return admin.error;
    const url = new URL(req.url);
    const body = (await req.json().catch(() => ({}))) as { itemId?: string; id?: string };
    const itemId = (body.itemId || body.id || url.searchParams.get('itemId') || url.searchParams.get('id') || '').trim();
    if (!itemId) {
      return NextResponse.json({ ok: false, error: 'Missing itemId.' }, { status: 400 });
    }
    if (admin.demo || !admin.supabase) {
      return NextResponse.json({ mode: 'DEMO', ok: true, itemId });
    }
    if (!isUuid(itemId)) {
      return NextResponse.json(
        { ok: false, error: 'That clip is local-only and has no Supabase id.' },
        { status: 400 }
      );
    }

    const { data: removed, error } = await admin.supabase
      .from('pipeline_items')
      .delete()
      .eq('id', itemId)
      .eq('room_id', VIRAL_ROOM)
      .select('id, title')
      .maybeSingle();
    if (error) throw error;
    if (!removed) {
      return NextResponse.json(
        { ok: false, error: 'Viral clip was not found.' },
        { status: 404 }
      );
    }

    const logged = await insertLog(
      admin.supabase,
      `Deleted "${removed.title || 'video'}" from the viral queue.`,
      'warn'
    );
    return NextResponse.json({
      mode: 'LIVE',
      ok: true,
      itemId,
      logs: logged.logs,
      warning: logged.warning,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: errorMessage(error, 'Failed to delete viral clip') },
      { status: 500 }
    );
  }
}
