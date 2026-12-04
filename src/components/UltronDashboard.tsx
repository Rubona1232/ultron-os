'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityLog,
  Agent,
  B2BLead,
  DealType,
  PipelineItem,
  ROOM_IDS,
  Room,
  RoomSlug,
  SystemTelemetry,
  ViralProductionStage,
} from '@/types/ultron';
import { createInitialAgents, createInitialRooms } from '@/lib/demo-seed';
import { type MerchArtSettings } from '@/lib/etsy-art';
import { formatErrorMessage } from '@/lib/errors';
import { VIRAL_BAY_PAUSED, VIRAL_HOLD_LOG } from '@/lib/flags';
import {
  buildCustomScoredClip,
  isUuid,
  itemWithDraft,
  mergeViralPatch,
  readViral,
  ViralDraft,
  ViralGenerateRequest,
  ViralItemPatch,
} from '@/lib/viral';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import TopHudBar from '@/components/TopHudBar';
import ActivitySidebar from '@/components/ActivitySidebar';
import SpaceDungeonCanvas from '@/components/SpaceDungeonCanvas';
import BaySightTerminal from '@/components/terminals/BaySightTerminal';
import UltronCoreTerminal from '@/components/terminals/UltronCoreTerminal';
import EtsyTerminal from '@/components/terminals/EtsyTerminal';
import ViralClipTerminal from '@/components/terminals/ViralClipTerminal';

const DEMO_STORAGE_KEY = 'ultron_os_demo_state_v2';
let lastB2bDripAt = 0;

function describeFailure(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) {
    return formatErrorMessage(error.message, 'ULTRON-OS');
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    return formatErrorMessage(error.message, 'ULTRON-OS');
  }
  return formatErrorMessage(fallback, 'ULTRON-OS');
}

function visibleAgents(incoming?: Agent[]): Agent[] {
  const source = incoming && incoming.length > 0 ? incoming : createInitialAgents();
  if (!VIRAL_BAY_PAUSED) return source;
  return source.map((agent) =>
    agent.room_id === ROOM_IDS['viral-clips']
      ? { ...agent, state: 'idle', current_task: 'ON HOLD — paused indefinitely' }
      : agent
  );
}

function visibleRooms(incoming?: Room[]): Room[] {
  const source = incoming && incoming.length > 0 ? incoming : createInitialRooms();
  if (!VIRAL_BAY_PAUSED) return source;
  return source.map((room) =>
    room.slug === 'viral-clips' ? { ...room, status: 'paused' } : room
  );
}

function cleanLog(entry: ActivityLog): ActivityLog {
  return { ...entry, message: formatErrorMessage(entry.message || '', entry.agent_name || 'activity log') };
}

function dedupeActivityLogs(entries: ActivityLog[]): ActivityLog[] {
  const seen = new Set<string>();
  const unique: ActivityLog[] = [];
  for (const entry of entries) {
    if (!entry?.id || seen.has(entry.id)) continue;
    seen.add(entry.id);
    unique.push(cleanLog(entry));
  }
  return unique;
}

function mergeB2BLeads(incoming: B2BLead[], existing: B2BLead[]): B2BLead[] {
  const seen = new Set<string>();
  const merged: B2BLead[] = [];
  for (const lead of [...incoming, ...existing]) {
    if (!lead?.id || seen.has(lead.id)) continue;
    seen.add(lead.id);
    merged.push(lead);
  }
  return merged;
}

type ViralApiBody = {
  ok?: boolean;
  error?: string;
  warning?: string;
  item?: PipelineItem;
  items?: PipelineItem[];
  alt_hooks?: string[];
  logs?: ActivityLog[];
};

async function readApiBody(res: Response): Promise<ViralApiBody | null> {
  return (await res.json().catch(() => null)) as ViralApiBody | null;
}

function liveFaultLog(message: string): ActivityLog {
  return {
    id: `live-fault-${crypto.randomUUID()}`,
    room_id: null,
    agent_name: 'ULTRON-PRIME',
    level: 'error',
    message,
    created_at: new Date().toISOString(),
  };
}

export default function UltronDashboard() {
  const [modeFlags, setModeFlags] = useState<{
    mode: 'DEMO' | 'LIVE';
    hasSupabase: boolean;
    hasOpenAI: boolean;
    hasResend: boolean;
    hasPrintify: boolean;
  }>({
    mode: 'DEMO',
    hasSupabase: false,
    hasOpenAI: false,
    hasResend: false,
    hasPrintify: false,
  });

  const [rooms, setRooms] = useState<Room[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [b2bLeads, setB2bLeads] = useState<B2BLead[]>([]);
  const [pipelineItems, setPipelineItems] = useState<PipelineItem[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const pipelineItemsRef = useRef<PipelineItem[]>([]);
  pipelineItemsRef.current = pipelineItems;

  const [selectedRoom, setSelectedRoom] = useState<RoomSlug | null>(null);
  const [autoPilot, setAutoPilot] = useState<boolean>(false);
  const [isCycling, setIsCycling] = useState<boolean>(false);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [b2bAutoSend, setB2bAutoSend] = useState(true);
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [demoReady, setDemoReady] = useState<boolean>(false);
  const etsyPauseAnnouncedRef = useRef(false);

  const appendLogs = useCallback((incoming: ActivityLog | ActivityLog[]) => {
    const arr = Array.isArray(incoming) ? incoming : [incoming];
    if (arr.length === 0) return;
    setLogs((prev) =>
      dedupeActivityLogs([...arr.slice().reverse(), ...prev]).slice(0, 120)
    );
  }, []);

  // 1. Detect Mode (DEMO vs LIVE). Live data comes only from the service-role snapshot.
  useEffect(() => {
    let cancelled = false;
    let refreshTimer: number | undefined;
    let removeChannel: (() => void) | undefined;

    const showLiveFault = (message: string) => {
      appendLogs(liveFaultLog(formatErrorMessage(message, 'Supabase')));
      setAgents((prev) => (prev.length > 0 ? visibleAgents(prev) : visibleAgents()));
      setRooms((prev) => (prev.length > 0 ? visibleRooms(prev) : visibleRooms()));
    };

    const applyLiveSnapshot = async () => {
      try {
        const res = await fetch('/api/system/snapshot', { cache: 'no-store' });
        const raw = await res.text();
        type SnapshotBody = {
          ok?: boolean;
          error?: string;
          rooms?: Room[];
          agents?: Agent[];
          b2bLeads?: B2BLead[];
          pipelineItems?: PipelineItem[];
          logs?: ActivityLog[];
        };
        let body: SnapshotBody | null = null;
        try {
          body = raw ? (JSON.parse(raw) as SnapshotBody) : null;
        } catch {
          body = null;
        }
        if (cancelled) return false;
        if (!res.ok || !body?.ok) {
          const message = body?.error || raw || `Supabase snapshot failed (${res.status} ${res.statusText}).`;
          showLiveFault(formatErrorMessage(message, 'Supabase'));
          return false;
        }
        setRooms(visibleRooms(body.rooms));
        setAgents(visibleAgents(body.agents));
        setB2bLeads(Array.isArray(body.b2bLeads) ? body.b2bLeads : []);
        setPipelineItems(
          Array.isArray(body.pipelineItems) ? body.pipelineItems : []
        );
        setLogs(
          dedupeActivityLogs(Array.isArray(body.logs) ? body.logs : [])
        );
        return true;
      } catch (error) {
        if (!cancelled) {
          showLiveFault(describeFailure(error, 'Supabase snapshot request failed.'));
        }
        return false;
      }
    };

    const boot = async () => {
      let statusJson: {
        mode?: 'DEMO' | 'LIVE';
        hasSupabase?: boolean;
        hasOpenAI?: boolean;
        hasResend?: boolean;
        hasPrintify?: boolean;
      };
      try {
        const res = await fetch('/api/system/status', { cache: 'no-store' });
        const rawStatus = await res.text();
        try {
          statusJson = rawStatus ? JSON.parse(rawStatus) : {};
        } catch {
          throw new Error(rawStatus || `System status failed (${res.status} ${res.statusText}).`);
        }
        if (!res.ok) {
          throw new Error(
            statusJson && typeof statusJson === 'object' && 'error' in statusJson
              ? String((statusJson as { error?: string }).error)
              : rawStatus || `System status failed (${res.status} ${res.statusText}).`
          );
        }
      } catch (error) {
        if (!cancelled) {
          showLiveFault(describeFailure(error, 'Could not read ULTRON-OS system mode.'));
          setHydrated(true);
        }
        return;
      }

      if (cancelled) return;
      const live = statusJson.mode === 'LIVE';
      setModeFlags({
        mode: live ? 'LIVE' : 'DEMO',
        hasSupabase: Boolean(statusJson.hasSupabase),
        hasOpenAI: Boolean(statusJson.hasOpenAI),
        hasResend: Boolean(statusJson.hasResend),
        hasPrintify: Boolean(statusJson.hasPrintify),
      });

      if (live) {
        const loaded = await applyLiveSnapshot();
        if (cancelled) return;
        if (loaded) {
          const supabase = getBrowserSupabase();
          if (supabase) {
            const scheduleRefresh = () => {
              window.clearTimeout(refreshTimer);
              refreshTimer = window.setTimeout(() => {
                void applyLiveSnapshot();
              }, 300);
            };
            const channel = supabase
              .channel('ultron-os-realtime')
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'rooms' },
                scheduleRefresh
              )
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'agents' },
                scheduleRefresh
              )
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'b2b_leads' },
                scheduleRefresh
              )
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'pipeline_items' },
                scheduleRefresh
              )
              .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'activity_logs' },
                scheduleRefresh
              )
              .subscribe();
            removeChannel = () => {
              supabase.removeChannel(channel);
            };
          }
        }
        if (!cancelled) setHydrated(true);
        return;
      }

      const demo = await import('@/lib/demo-seed');
      if (cancelled) return;
      let restored = false;
      try {
        const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as {
            rooms?: Room[];
            agents?: Agent[];
            b2bLeads?: B2BLead[];
            pipelineItems?: PipelineItem[];
            logs?: ActivityLog[];
          };
          if (Array.isArray(saved.rooms)) setRooms(saved.rooms);
          if (Array.isArray(saved.agents)) setAgents(saved.agents);
          if (Array.isArray(saved.b2bLeads)) setB2bLeads(saved.b2bLeads);
          if (Array.isArray(saved.pipelineItems)) {
            setPipelineItems(saved.pipelineItems);
          }
          if (Array.isArray(saved.logs)) setLogs(dedupeActivityLogs(saved.logs));
          restored =
            Array.isArray(saved.rooms) ||
            Array.isArray(saved.agents) ||
            Array.isArray(saved.b2bLeads) ||
            Array.isArray(saved.pipelineItems) ||
            Array.isArray(saved.logs);
        }
      } catch {
        restored = false;
      }
      if (!restored) {
        setRooms(demo.createInitialRooms());
        setAgents(demo.createInitialAgents());
        setB2bLeads(demo.createInitialB2BLeads());
        setPipelineItems(demo.createInitialPipelineItems());
        setLogs(dedupeActivityLogs(demo.createInitialLogs()));
      }
      if (!cancelled) {
        setDemoReady(true);
        setHydrated(true);
      }
    };

    boot();
    return () => {
      cancelled = true;
      window.clearTimeout(refreshTimer);
      if (removeChannel) removeChannel();
    };
  }, [appendLogs]);

  // Announce a persisted Etsy pause once. Strict Mode replays this effect;
  // the ref stops a second pause-* row from being appended on load.
  useEffect(() => {
    if (etsyPauseAnnouncedRef.current || !hydrated) return;
    const etsy = rooms.find((room) => room.slug === 'etsy-commerce');
    if (!etsy) return;
    etsyPauseAnnouncedRef.current = true;
    if (etsy.status !== 'paused') return;
    // One-shot terminal row. The ref blocks the Strict Mode replay of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    appendLogs({
      id: `pause-${crypto.randomUUID()}`,
      room_id: etsy.id,
      agent_name: 'ULTRON-PRIME',
      level: 'warn',
      message: `${etsy.name} workflow status set to [PAUSED].`,
      created_at: new Date().toISOString(),
    });
  }, [hydrated, rooms, appendLogs]);

  // Persist Demo state to localStorage
  useEffect(() => {
    if (!hydrated || !demoReady || modeFlags.mode !== 'DEMO') return;
    try {
      window.localStorage.setItem(
        DEMO_STORAGE_KEY,
        JSON.stringify({
          rooms,
          agents,
          b2bLeads,
          pipelineItems,
          logs: logs.slice(0, 60),
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [hydrated, demoReady, modeFlags.mode, rooms, agents, b2bLeads, pipelineItems, logs]);

  // Keyboard ESC closes active terminal overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRoom(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Ambient live terminal & agent simulation stream in Demo Mode
  useEffect(() => {
    if (modeFlags.mode !== 'DEMO') return;

    const ambientMessages: {
      roomId: string;
      agent: string;
      msg: string;
    }[] = [
      {
        roomId: ROOM_IDS['baysight-b2b'],
        agent: 'LEAD-SCOUT',
        msg: 'Indexed 12 multi-bay SKU warehouses running manual spreadsheet inventory.',
      },
      {
        roomId: ROOM_IDS['baysight-b2b'],
        agent: 'PITCH-BOT',
        msg: 'Calibrated 5-minute BaySight 3D walkthrough hook for Operations Directors.',
      },
      {
        roomId: ROOM_IDS['etsy-commerce'],
        agent: 'TREND-RADAR',
        msg: 'Sunday & Stem demand holding on dog-mom tees, iced coffee glasses, and cozy-night candles.',
      },
      {
        roomId: ROOM_IDS['viral-clips'],
        agent: 'HOOK-MINER',
        msg: 'Analyzed #WarehouseTok retention curve -> 3.4s visual rack reveal optimal.',
      },
      {
        roomId: ROOM_IDS['ultron-core'],
        agent: 'ULTRON-PRIME',
        msg: 'Rebalanced compute threads: 65% BaySight B2B / 20% Etsy POD / 15% Viral.',
      },
    ];

    const interval = setInterval(() => {
      const pick =
        ambientMessages[Math.floor(Math.random() * ambientMessages.length)];
      appendLogs({
        id: `amb-${crypto.randomUUID()}`,
        room_id: pick.roomId,
        agent_name: pick.agent,
        level: 'info',
        message: pick.msg,
        created_at: new Date().toISOString(),
      });

      setAgents((prev) =>
        prev.map((a) => {
          if (a.name !== pick.agent) return a;
          const nextState =
            a.state === 'idle'
              ? 'working'
              : a.state === 'working'
                ? 'working'
                : a.state;
          return {
            ...a,
            state: nextState,
            current_task: pick.msg.slice(0, 62),
          };
        })
      );
    }, 9500);

    return () => clearInterval(interval);
  }, [modeFlags.mode, appendLogs]);

  // Dispatch Ultron Cycle handler
  const handleDispatchCycle = useCallback(async () => {
    if (isCycling) return;
    setIsCycling(true);
    try {
      const res = await fetch('/api/ultron/cycle', { method: 'POST' });
      const data = await res.json();
      if (data.ok && Array.isArray(data.logs) && modeFlags.mode === 'DEMO') {
        appendLogs(data.logs);
      }
      if (data.directive) {
        setAgents((prev) =>
          prev.map((a) =>
            a.name === data.directive.agentName
              ? { ...a, state: 'working', current_task: data.directive.task }
              : a
          )
        );
      }
    } finally {
      setIsCycling(false);
    }
  }, [isCycling, modeFlags.mode, appendLogs]);

  useEffect(() => {
    if (!hydrated || modeFlags.mode !== 'LIVE' || !b2bAutoSend) return;
    let stopped = false;
    const tick = async () => {
      const now = Date.now();
      if (now - lastB2bDripAt < 55_000) return;
      lastB2bDripAt = now;
      try {
        const res = await fetch('/api/cron/b2b-drip', {
          method: 'POST',
          headers: { 'x-ultron-operator': '1' },
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          sent?: number;
          skipped?: string;
          message?: string;
          error?: string;
          email?: string;
          company?: string;
        } | null;
        if (stopped || !data || data.skipped === 'queue_empty') return;
        const message =
          data.message ||
          data.error ||
          (data.sent
            ? `[B2B-DRIP] Sent 1 email to ${data.email} (${data.company})`
            : data.skipped
              ? `[B2B-DRIP] ${data.skipped}`
              : '');
        if (!message) return;
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: data.sent ? 'success' : 'warn',
          message,
          created_at: new Date().toISOString(),
        });
      } catch (error) {
        if (stopped) return;
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'error',
          message: describeFailure(error, 'BaySight drip send failed.'),
          created_at: new Date().toISOString(),
        });
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 60_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [hydrated, modeFlags.mode, b2bAutoSend, appendLogs]);

  // Auto-Pilot autonomous cycle loop
  useEffect(() => {
    if (!autoPilot) return;
    const timer = setInterval(() => {
      handleDispatchCycle();
    }, 7000);
    return () => clearInterval(timer);
  }, [autoPilot, handleDispatchCycle]);

  // Live Computed Revenue & Telemetry
  const telemetry: SystemTelemetry = useMemo(() => {
    const approved = b2bLeads.filter((l) => l.status === 'approved' || l.status === 'sent');
    const mrr = approved
      .filter((l) => l.stage === 'Closed Won: Monthly')
      .reduce((sum, l) => sum + Number(l.deal_value || 0), 0);

    const oneTimeRevenue = approved
      .filter((l) => l.stage === 'Closed Won: One-Time')
      .reduce((sum, l) => sum + Number(l.deal_value || 0), 0);

    const etsyRev =
      rooms.find((r) => r.slug === 'etsy-commerce')?.total_revenue || 0;
    const viralRev =
      rooms.find((r) => r.slug === 'viral-clips')?.total_revenue || 0;
    const ecommerceRevenue = Number(etsyRev) + Number(viralRev);

    return {
      mode: modeFlags.mode,
      mrr,
      oneTimeRevenue,
      ecommerceRevenue,
      totalRevenue: mrr + oneTimeRevenue + ecommerceRevenue,
      hasSupabase: modeFlags.hasSupabase,
      hasOpenAI: modeFlags.hasOpenAI,
      hasResend: modeFlags.hasResend,
      hasPrintify: modeFlags.hasPrintify,
    };
  }, [b2bLeads, rooms, modeFlags]);

  // Keep BaySight room revenue synchronized with closed won deals
  const computedRooms = useMemo(() => {
    const baysightClosed = telemetry.mrr + telemetry.oneTimeRevenue;
    return rooms.map((r) =>
      r.slug === 'baysight-b2b'
        ? { ...r, total_revenue: baysightClosed }
        : r
    );
  }, [rooms, telemetry.mrr, telemetry.oneTimeRevenue]);

  const pendingCounts: Record<RoomSlug, number> = useMemo(() => {
    const b2bCount = b2bLeads.filter(
      (l) => l.status === 'needs_approval'
    ).length;
    const etsyCount = pipelineItems.filter(
      (i) =>
        i.room_id === ROOM_IDS['etsy-commerce'] && i.status === 'needs_approval'
    ).length;
    const viralCount = pipelineItems.filter(
      (i) =>
        i.room_id === ROOM_IDS['viral-clips'] && i.status === 'needs_approval'
    ).length;
    return {
      'ultron-core': 0,
      'baysight-b2b': b2bCount,
      'etsy-commerce': etsyCount,
      'viral-clips': viralCount,
    };
  }, [b2bLeads, pipelineItems]);

  const activeAgentsCount = useMemo(
    () => agents.filter((a) => a.state !== 'idle').length,
    [agents]
  );

  // --- BAYSIGHT B2B HANDLERS ---
  const handleGenerateB2BBatch = async (
    targetIndustry: string,
    location: string,
    batchSize = 5,
    verifiedOnly = true,
    autoSend = true
  ) => {
    setAgents((prev) =>
      prev.map((a) =>
        a.name === 'LEAD-SCOUT'
          ? {
              ...a,
              state: 'working',
              current_task: `Scouting ${targetIndustry} in ${location}`,
            }
          : a
      )
    );

    const fail = (message: string): never => {
      appendLogs({
        id: `b2b-err-${crypto.randomUUID()}`,
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'LEAD-SCOUT',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      setAgents((prev) =>
        prev.map((a) =>
          a.name === 'LEAD-SCOUT'
            ? { ...a, state: 'error', current_task: message.slice(0, 72) }
            : a
        )
      );
      throw new Error(message);
    };

    let res: Response;
    try {
      res = await fetch('/api/agents/b2b-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetIndustry, location, batchSize, verifiedOnly, autoSend }),
      });
    } catch (error) {
      throw fail(describeFailure(error, 'Scout & Draft request failed.'));
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      warning?: string;
      leads?: B2BLead[];
      logs?: ActivityLog[];
    } | null;

    if (!res.ok || !data?.ok) {
      throw fail(
        data?.error ||
          `Scout & Draft failed (${res.status} ${res.statusText}).`
      );
    }

    const inserted = Array.isArray(data.leads) ? data.leads : [];
    if (inserted.length === 0) {
      throw fail('Scout & Draft returned no leads.');
    }

    setB2bLeads((prev) => mergeB2BLeads(inserted, prev));
    if (Array.isArray(data.logs)) appendLogs(data.logs);

    if (modeFlags.mode === 'LIVE') {
      let snapRes: Response;
      try {
        snapRes = await fetch('/api/agents/b2b-leads', { cache: 'no-store' });
      } catch (error) {
        throw fail(describeFailure(error, 'b2b_leads refresh failed.'));
      }
      const snap = (await snapRes.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        leads?: B2BLead[];
      } | null;
      if (!snapRes.ok || !snap?.ok || !Array.isArray(snap.leads)) {
        throw fail(
          snap?.error ||
            `b2b_leads refresh failed (${snapRes.status} ${snapRes.statusText}).`
        );
      }
      setB2bLeads(mergeB2BLeads(inserted, snap.leads));
    }

    setAgents((prev) =>
      prev.map((a) =>
        a.name === 'PITCH-BOT'
          ? {
              ...a,
              state: 'awaiting_approval',
              current_task: `${inserted.length} new BaySight 3D demo pitches ready`,
            }
          : a.name === 'LEAD-SCOUT'
            ? {
                ...a,
                state: 'idle',
                current_task: `Completed recon on ${targetIndustry}`,
              }
            : a
      )
    );
    if (data.warning) {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'LEAD-SCOUT',
        level: 'error',
        message: data.warning,
        created_at: new Date().toISOString(),
      });
      throw new Error(data.warning);
    }
  };

  const handleApproveAndSendB2B = async (
    lead: B2BLead,
    edits?: {
      emailSubject: string;
      emailBody: string;
      dealType: DealType;
      dealValue: number;
      contactEmail: string;
    }
  ) => {
    const finalSubject = edits?.emailSubject ?? lead.email_subject;
    const finalBody = edits?.emailBody ?? lead.email_body;
    const finalEmail = edits?.contactEmail ?? lead.contact_email;
    const finalDealType = edits?.dealType ?? lead.deal_type;
    const finalDealValue = edits?.dealValue ?? lead.deal_value;

    let res: Response;
    try {
      res = await fetch('/api/agents/b2b-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: lead.id,
          emailSubject: finalSubject,
          emailBody: finalBody,
          contactEmail: finalEmail,
          companyName: lead.company_name,
          isVerifiedContact: lead.is_verified_contact === true,
        }),
      });
    } catch (error) {
      const message = describeFailure(error, 'BaySight send failed.');
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'DISPATCH-01',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      throw new Error(message);
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      log?: ActivityLog;
    } | null;

    if (!res.ok || !data?.ok) {
      const message =
        data?.error ||
        data?.log?.message ||
        `BaySight send failed (${res.status} ${res.statusText}).`;
      if (data?.log) appendLogs(data.log);
      else {
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['baysight-b2b'],
          agent_name: 'DISPATCH-01',
          level: 'error',
          message,
          created_at: new Date().toISOString(),
        });
      }
      throw new Error(message);
    }

    if (data.ok) {
      setB2bLeads((prev) =>
        prev.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                email_subject: finalSubject,
                email_body: finalBody,
                contact_email: finalEmail,
                deal_type: finalDealType,
                deal_value: finalDealValue,
                status: 'sent',
                stage: 'Contacted',
                sent_at: new Date().toISOString(),
              }
            : item
        )
      );

      setAgents((prev) =>
        prev.map((a) =>
          a.name === 'DISPATCH-01'
            ? {
                ...a,
                state: 'working',
                current_task: `Sent BaySight demo email -> ${lead.company_name}`,
              }
            : a
        )
      );

      if (data.log) appendLogs(data.log);
    }
  };

  const handleDraftRealLeads = async (
    leads: {
      companyName: string;
      contactName: string;
      email: string;
      notes: string;
    }[]
  ) => {
    const fail = (message: string): never => {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'PITCH-BOT',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      throw new Error(message);
    };

    let res: Response;
    try {
      res = await fetch('/api/agents/b2b-pitch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leads }),
      });
    } catch (error) {
      throw fail(describeFailure(error, 'Real-lead pitch request failed.'));
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      leads?: B2BLead[];
      logs?: ActivityLog[];
    } | null;
    if (!res.ok || !data?.ok) {
      throw fail(data?.error || `Real-lead pitch failed (${res.status} ${res.statusText}).`);
    }
    const inserted = Array.isArray(data.leads) ? data.leads : [];
    if (inserted.length === 0) throw fail('The pitch route returned no leads.');
    setB2bLeads((prev) => mergeB2BLeads(inserted, prev));
    if (Array.isArray(data.logs)) appendLogs(data.logs);
    setAgents((prev) =>
      prev.map((agent) =>
        agent.name === 'PITCH-BOT'
          ? {
              ...agent,
              state: 'awaiting_approval',
              current_task: `${inserted.length} verified BaySight pitches awaiting sign-off`,
            }
          : agent
      )
    );
  };

  const handleUpdateLead = async (
    leadId: string,
    patch: Partial<B2BLead>,
    logMsg?: string
  ) => {
    setB2bLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, ...patch } : l))
    );

    if (logMsg && modeFlags.mode === 'DEMO') {
      appendLogs({
        id: `crm-${crypto.randomUUID()}`,
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'DISPATCH-01',
        level: patch.stage?.startsWith('Closed Won') ? 'success' : 'info',
        message: logMsg,
        created_at: new Date().toISOString(),
      });
    }

    try {
      const res = await fetch('/api/agents/b2b-stage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId,
          stage: patch.stage,
          status: patch.status,
          emailSubject: patch.email_subject,
          emailBody: patch.email_body,
          contactEmail: patch.contact_email,
          dealType: patch.deal_type,
          dealValue: patch.deal_value,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        lead?: B2BLead;
      } | null;
      if (res.ok && data?.ok && data.lead?.id) {
        const saved = data.lead;
        setB2bLeads((prev) =>
          prev.map((l) => (l.id === saved.id ? { ...l, ...saved } : l))
        );
      }
    } catch {
      // Optimistic in-place edit stays if the request fails.
    }
  };

  const handleRejectLead = async (leadId: string) => {
    const target = b2bLeads.find((l) => l.id === leadId);
    await handleUpdateLead(
      leadId,
      { status: 'rejected' },
      `Rejected outreach draft for ${target?.company_name || 'lead'}.`
    );
  };

  // --- ETSY COMMERCE HANDLERS ---
  const handleGenerateEtsyBatch = async (
    request: MerchArtSettings & {
      niche: string;
      productType: string;
      drop?: boolean;
    }
  ) => {
    const fail = (message: string): never => {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'DESIGN-FORGE',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      throw new Error(message);
    };

    let res: Response;
    try {
      res = await fetch('/api/agents/etsy-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
    } catch (error) {
      throw fail(describeFailure(error, 'Sunday & Stem generation failed.'));
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      warning?: string;
      persisted?: boolean;
      items?: PipelineItem[];
      logs?: ActivityLog[];
    } | null;
    if (!res.ok || !data?.ok) {
      throw fail(data?.error || `Sunday & Stem generation failed (${res.status}).`);
    }
    if (Array.isArray(data.items)) {
      setPipelineItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const fresh = data.items!.filter((item) => item?.id && !seen.has(item.id));
        return [...fresh, ...prev];
      });
    }
    if (Array.isArray(data.logs)) appendLogs(data.logs);
    if (data.warning) {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'DESIGN-FORGE',
        level: 'error',
        message: data.warning,
        created_at: new Date().toISOString(),
      });
      throw new Error(data.warning);
    }
  };

  const handlePublishPrintify = async (item: PipelineItem) => {
    let res: Response;
    try {
      res = await fetch('/api/agents/printify-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          title: item.title,
          price: item.metadata?.price,
          blueprint: item.metadata?.blueprint,
          productId: item.metadata?.productId,
          maxCostCeiling: item.metadata?.maxCostCeiling,
          estimatedCost: item.metadata?.estimatedCost,
        }),
      });
    } catch (error) {
      const message = describeFailure(error, 'Printify push failed.');
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'PRINT-SYNC',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      throw new Error(message);
    }

    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      warning?: string;
      externalId?: string;
      shopId?: string;
      shopTitle?: string;
      printifyUrl?: string;
      log?: ActivityLog;
    } | null;
    const realDraft =
      typeof data?.externalId === 'string' &&
      data.externalId.trim() &&
      !data.externalId.startsWith('ptfy_');
    const liveSuccess = modeFlags.mode === 'LIVE' ? Boolean(data?.ok && realDraft) : Boolean(data?.ok);

    if (!res.ok || !data?.ok || (modeFlags.mode === 'LIVE' && !liveSuccess)) {
      const message =
        data?.error ||
        data?.log?.message ||
        `Printify push failed (${res.status} ${res.statusText}).`;
      if (data?.log) {
        appendLogs(data.log);
      } else {
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['etsy-commerce'],
          agent_name: 'PRINT-SYNC',
          level: 'error',
          message,
          created_at: new Date().toISOString(),
        });
      }
      throw new Error(message);
    }

    setPipelineItems((prev) =>
      prev.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              status: 'published',
              external_id: data.externalId || entry.external_id,
              metadata: {
                ...entry.metadata,
                printify_shop_id: data.shopId || entry.metadata?.printify_shop_id,
                printify_shop_title: data.shopTitle || entry.metadata?.printify_shop_title,
                printify_product_url:
                  data.printifyUrl || entry.metadata?.printify_product_url,
              },
            }
          : entry
      )
    );
    if (data.log) appendLogs(data.log);
    const projectedRevLift = Math.round((item.metadata?.margin || 16) * 4);
    setRooms((prev) =>
      prev.map((room) =>
        room.slug === 'etsy-commerce'
          ? { ...room, total_revenue: Number(room.total_revenue) + projectedRevLift }
          : room
      )
    );
    if (data.warning) {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'PRINT-SYNC',
        level: 'error',
        message: data.warning,
        created_at: new Date().toISOString(),
      });
      throw new Error(data.warning);
    }
  };

  const handleRegenerateEtsyImage = async (
    item: PipelineItem,
    request: MerchArtSettings & { reusePrompt?: boolean }
  ) => {
    const fail = (message: string): never => {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['etsy-commerce'],
        agent_name: 'DESIGN-FORGE',
        level: 'error',
        message,
        created_at: new Date().toISOString(),
      });
      throw new Error(message);
    };

    let res: Response;
    try {
      res = await fetch('/api/agents/etsy-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: item.id,
          item: { ...item, image_url: '' },
          ...request,
        }),
      });
    } catch (error) {
      throw fail(describeFailure(error, 'Image regeneration failed.'));
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      item?: PipelineItem;
      logs?: ActivityLog[];
    } | null;
    if (!res.ok || !data?.ok || !data.item) {
      throw fail(data?.error || `Image regeneration failed (${res.status}).`);
    }
    const saved = data.item;
    setPipelineItems((prev) =>
      prev.map((entry) =>
        entry.id === item.id
          ? {
              ...entry,
              image_url: saved.image_url,
              metadata: { ...entry.metadata, ...saved.metadata },
              title: entry.title,
              description: entry.description,
              seo_tags: entry.seo_tags,
            }
          : entry
      )
    );
    if (Array.isArray(data.logs)) appendLogs(data.logs);
  };

  const handleRunDailyDrop = async () => {
    const res = await fetch('/api/agents/etsy-daily-drop', { method: 'POST' });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      logs?: ActivityLog[];
    } | null;
    if (Array.isArray(data?.logs)) {
      appendLogs(
        data.logs.map((entry) => ({
          ...entry,
          room_id: entry.room_id || ROOM_IDS['etsy-commerce'],
          agent_name: entry.agent_name || 'PRINT-SYNC',
          created_at: entry.created_at || new Date().toISOString(),
        }))
      );
    }
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || `Daily 5-pack failed (${res.status}).`);
    }
  };

  const handleRunAutopilot = async () => {
    if (autopilotRunning) return;
    setAutopilotRunning(true);
    try {
      const res = await fetch('/api/agents/run-autopilot', {
        method: 'POST',
        headers: { 'x-ultron-operator': '1' },
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        b2b?: { ok?: boolean; error?: string; sent?: number; queued?: number; leads?: number };
        etsy?: { ok?: boolean; error?: string; logs?: ActivityLog[]; winner?: string; concept?: { concept_title?: string } };
        viral?: { message?: string };
      } | null;
      const etsyLogs = data?.etsy && 'logs' in data.etsy && Array.isArray(data.etsy.logs) ? data.etsy.logs : [];
      if (etsyLogs.length > 0) {
        appendLogs(
          etsyLogs.map((entry) => ({
            ...entry,
            room_id: entry.room_id || ROOM_IDS['etsy-commerce'],
            agent_name: entry.agent_name || 'PRINT-SYNC',
            created_at: entry.created_at || new Date().toISOString(),
          }))
        );
      }
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['baysight-b2b'],
        agent_name: 'DISPATCH-01',
        level: data?.b2b?.ok ? 'success' : 'warn',
        message: data?.b2b?.ok
          ? `[B2B-AUTO] Scout saved ${data.b2b.leads ?? 0} leads and queued ${data.b2b.queued ?? data.b2b.sent ?? 0} for drip send.`
          : data?.b2b?.error || 'BaySight autopilot did not complete.',
        created_at: new Date().toISOString(),
      });
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['ultron-core'],
        agent_name: 'ULTRON-PRIME',
        level: 'system',
        message: data?.viral?.message || VIRAL_HOLD_LOG,
        created_at: new Date().toISOString(),
      });
      if (!res.ok && data?.error) {
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['ultron-core'],
          agent_name: 'ULTRON-PRIME',
          level: 'error',
          message: data.error,
          created_at: new Date().toISOString(),
        });
      }
    } finally {
      setAutopilotRunning(false);
    }
  };

  // --- VIRAL CLIP FACTORY HANDLERS ---
  const reportViralError = (message: string): never => {
    appendLogs({
      id: crypto.randomUUID(),
      room_id: ROOM_IDS['viral-clips'],
      agent_name: 'CLIP-CUTTER',
      level: 'error',
      message,
      created_at: new Date().toISOString(),
    });
    throw new Error(message);
  };

  const persistViralItem = async (
    itemId: string,
    patch: ViralItemPatch,
    demoLog?: string
  ) => {
    const previous = pipelineItemsRef.current;
    const current = previous.find((item) => item.id === itemId);
    if (!current) {
      throw reportViralError('That video is no longer in the bay.');
    }
    const optimistic = mergeViralPatch(current, patch);
    setPipelineItems(
      previous.map((item) => (item.id === itemId ? optimistic : item))
    );

    if (modeFlags.mode !== 'LIVE' || !isUuid(itemId)) {
      if (demoLog) {
        appendLogs({
          id: crypto.randomUUID(),
          room_id: ROOM_IDS['viral-clips'],
          agent_name: 'CLIP-CUTTER',
          level: 'info',
          message: demoLog,
          created_at: new Date().toISOString(),
        });
      }
      return;
    }

    let res: Response;
    try {
      res = await fetch('/api/agents/viral-items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId, ...patch }),
      });
    } catch (error) {
      setPipelineItems(previous);
      throw reportViralError(describeFailure(error, 'Viral clip save failed.'));
    }

    const data = await readApiBody(res);
    if (!res.ok || !data?.ok) {
      setPipelineItems(previous);
      throw reportViralError(
        data?.error ||
          `Viral clip save failed (${res.status} ${res.statusText}).`
      );
    }
    if (data?.item?.id) {
      const saved = data.item;
      setPipelineItems((prev) =>
        prev.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))
      );
    }
    if (Array.isArray(data?.logs)) appendLogs(data.logs);
    if (data?.warning) throw reportViralError(data.warning);
  };

  const handleGenerateViralBatch = async (request: ViralGenerateRequest) => {
    if (VIRAL_BAY_PAUSED) {
      throw reportViralError(VIRAL_HOLD_LOG);
    }
    let res: Response;
    try {
      res = await fetch('/api/agents/viral-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
    } catch (error) {
      throw reportViralError(describeFailure(error, 'Viral generation failed.'));
    }

    const data = await readApiBody(res);
    if (!res.ok || !data?.ok) {
      throw reportViralError(
        data?.error ||
          `Viral generation failed (${res.status} ${res.statusText}).`
      );
    }
    const created = Array.isArray(data?.items) ? data.items : [];
    if (created.length === 0) {
      throw reportViralError('Viral generation returned no videos.');
    }
    setPipelineItems((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      const fresh = created.filter((item) => item?.id && !seen.has(item.id));
      return [...fresh, ...prev];
    });
    if (Array.isArray(data?.logs)) appendLogs(data.logs);
    if (data?.warning) throw reportViralError(data.warning);
  };

  const handleApproveViralClip = async (clip: PipelineItem) => {
    await persistViralItem(
      clip.id,
      {
        status: 'published',
        metadata: { ...clip.metadata, production_stage: 'Queued' },
      },
      `Approved "${clip.title}" into the production queue.`
    );
    setRooms((prev) =>
      prev.map((room) =>
        room.slug === 'viral-clips'
          ? { ...room, total_revenue: Number(room.total_revenue) + 95 }
          : room
      )
    );
  };

  const handleSaveViralClip = async (clip: PipelineItem, draft: ViralDraft) => {
    const next = itemWithDraft(clip, draft);
    await persistViralItem(
      clip.id,
      {
        niche: next.niche,
        title: next.title,
        description: next.description,
        seo_tags: next.seo_tags,
        metadata: next.metadata,
      },
      `Saved edits on "${next.title}" in place.`
    );
  };

  const handleMoreViralHooks = async (clip: PipelineItem, draft?: ViralDraft) => {
    const view = draft ? readViral(itemWithDraft(clip, draft)) : readViral(clip);
    let res: Response;
    try {
      res = await fetch('/api/agents/viral-hooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId: clip.id,
          topic: view.topic,
          title: view.title,
          hook: view.hook,
          script: view.script,
          hookStyle: view.hook_style,
          preset: view.preset,
        }),
      });
    } catch (error) {
      throw reportViralError(describeFailure(error, 'Could not generate more hooks.'));
    }

    const data = await readApiBody(res);
    if (!res.ok || !data?.ok || !Array.isArray(data.alt_hooks)) {
      throw reportViralError(
        data?.error ||
          `Could not generate more hooks (${res.status} ${res.statusText}).`
      );
    }
    const altHooks = data?.alt_hooks ?? [];
    const next: PipelineItem = data?.item?.id
      ? {
          ...clip,
          ...data.item,
          metadata: {
            ...clip.metadata,
            ...data.item.metadata,
            alt_hooks: altHooks,
          },
        }
      : {
          ...clip,
          metadata: { ...clip.metadata, alt_hooks: altHooks },
        };
    setPipelineItems((prev) =>
      prev.map((item) => (item.id === clip.id ? next : item))
    );
    if (Array.isArray(data?.logs)) appendLogs(data.logs);
    if (data?.warning) throw reportViralError(data.warning);
    return next;
  };

  const handleSetViralStage = async (
    clip: PipelineItem,
    stage: ViralProductionStage
  ) => {
    await persistViralItem(
      clip.id,
      { metadata: { ...clip.metadata, production_stage: stage } },
      `Moved "${clip.title}" to ${stage}.`
    );
  };

  const handleSendViralBack = async (clip: PipelineItem) => {
    await persistViralItem(
      clip.id,
      {
        status: 'needs_approval',
        metadata: { ...clip.metadata, production_stage: null },
      },
      `Sent "${clip.title}" back to drafts.`
    );
  };

  const handleDeleteViralClip = async (clip: PipelineItem) => {
    const previous = pipelineItemsRef.current;
    setPipelineItems(previous.filter((item) => item.id !== clip.id));
    if (modeFlags.mode !== 'LIVE' || !isUuid(clip.id)) {
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['viral-clips'],
        agent_name: 'CLIP-CUTTER',
        level: 'warn',
        message: `Deleted "${clip.title}" from the viral queue.`,
        created_at: new Date().toISOString(),
      });
      return;
    }

    let res: Response;
    try {
      res = await fetch('/api/agents/viral-items', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: clip.id }),
      });
    } catch (error) {
      setPipelineItems(previous);
      throw reportViralError(describeFailure(error, 'Could not delete that video.'));
    }
    const data = await readApiBody(res);
    if (!res.ok || !data?.ok) {
      setPipelineItems(previous);
      throw reportViralError(
        data?.error ||
          `Could not delete that video (${res.status} ${res.statusText}).`
      );
    }
    if (Array.isArray(data?.logs)) appendLogs(data.logs);
    if (data?.warning) throw reportViralError(data.warning);
  };

  const handleAddCustomScoredClip = async (hookHeadline: string, score: number) => {
    const draftItem = buildCustomScoredClip(hookHeadline, score);
    if (modeFlags.mode !== 'LIVE') {
      setPipelineItems((prev) => [draftItem, ...prev]);
      appendLogs({
        id: crypto.randomUUID(),
        room_id: ROOM_IDS['viral-clips'],
        agent_name: 'HOOK-MINER',
        level: 'success',
        message: `Promoted custom hook [${score}/100] into the viral draft queue.`,
        created_at: new Date().toISOString(),
      });
      return;
    }

    let res: Response;
    try {
      res = await fetch('/api/agents/viral-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftItem),
      });
    } catch (error) {
      throw reportViralError(describeFailure(error, 'Could not save the custom hook.'));
    }
    const data = await readApiBody(res);
    if (!res.ok || !data?.ok || !data.item) {
      throw reportViralError(
        data?.error ||
          `Could not save the custom hook (${res.status} ${res.statusText}).`
      );
    }
    const saved = data?.item;
    if (saved) {
      setPipelineItems((prev) => {
        if (prev.some((item) => item.id === saved.id)) return prev;
        return [saved, ...prev];
      });
    }
    if (Array.isArray(data?.logs)) appendLogs(data.logs);
    if (data?.warning) throw reportViralError(data.warning);
  };

  const handleRejectViralClip = async (itemId: string) => {
    const current = pipelineItemsRef.current.find((item) => item.id === itemId);
    await persistViralItem(
      itemId,
      { status: 'rejected' },
      `Rejected "${current?.title || 'viral draft'}".`
    );
  };

  const handleRejectPipelineItem = (itemId: string) => {
    setPipelineItems((prev) =>
      prev.map((p) => (p.id === itemId ? { ...p, status: 'rejected' } : p))
    );
  };

  const handleToggleRoomPause = (roomId: string) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) return;
    const nextStatus = room.status === 'paused' ? 'online' : 'paused';
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, status: nextStatus } : r))
    );
    appendLogs({
      id: `pause-${crypto.randomUUID()}`,
      room_id: room.id,
      agent_name: 'ULTRON-PRIME',
      level: nextStatus === 'paused' ? 'warn' : 'system',
      message: `${room.name} workflow status set to [${nextStatus.toUpperCase()}].`,
      created_at: new Date().toISOString(),
    });
  };

  const handleResetDemo = () => {
    if (modeFlags.mode !== 'DEMO') return;
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
    void import('@/lib/demo-seed').then((demo) => {
      setRooms(demo.createInitialRooms());
      setAgents(demo.createInitialAgents());
      setB2bLeads(demo.createInitialB2BLeads());
      setPipelineItems(demo.createInitialPipelineItems());
      setLogs(dedupeActivityLogs(demo.createInitialLogs()));
    });
  };

  const etsyItems = useMemo(
    () =>
      pipelineItems.filter((i) => i.room_id === ROOM_IDS['etsy-commerce']),
    [pipelineItems]
  );

  const viralItems = useMemo(
    () => pipelineItems.filter((i) => i.room_id === ROOM_IDS['viral-clips']),
    [pipelineItems]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden flex flex-col bg-[#050a05] text-[#d8ffd8]">
      {/* 1. Top Telemetry HUD Bar */}
      <TopHudBar
        telemetry={telemetry}
        activeAgentsCount={activeAgentsCount}
        totalAgentsCount={agents.length}
        selectedRoom={selectedRoom}
        pendingCounts={pendingCounts}
        autoPilot={autoPilot}
        isCycling={isCycling}
        onSelectRoom={setSelectedRoom}
        onDispatchCycle={handleDispatchCycle}
        onToggleAutoPilot={() => setAutoPilot((prev) => !prev)}
        onRunAutopilot={() => {
          void handleRunAutopilot();
        }}
        autopilotRunning={autopilotRunning}
      />

      {/* Main Command Center Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* 2. Left Activity Terminal Sidebar */}
        <ActivitySidebar
          logs={logs}
          onSelectRoom={(slug) => setSelectedRoom(slug)}
          onResetDemo={handleResetDemo}
          isDemoMode={telemetry.mode === 'DEMO'}
        />

        {/* 3. Center Interactive Space Dungeon Viewport + 4. Full-Overlay Room Terminals */}
        <main className="flex-1 relative min-w-0 h-full overflow-hidden">
          <SpaceDungeonCanvas
            rooms={computedRooms}
            agents={agents}
            pendingCounts={pendingCounts}
            onSelectRoom={(slug) => setSelectedRoom(slug)}
          />

          {selectedRoom === 'baysight-b2b' && (
            <BaySightTerminal
              leads={b2bLeads}
              onClose={() => setSelectedRoom(null)}
              onGenerateBatch={handleGenerateB2BBatch}
              autoSend={b2bAutoSend}
              onAutoSendChange={setB2bAutoSend}
              onDraftRealLeads={handleDraftRealLeads}
              onApproveAndSend={handleApproveAndSendB2B}
              onUpdateLead={handleUpdateLead}
              onRejectLead={handleRejectLead}
            />
          )}

          {selectedRoom === 'ultron-core' && (
            <UltronCoreTerminal
              rooms={computedRooms}
              agents={agents}
              telemetry={telemetry}
              isCycling={isCycling}
              onClose={() => setSelectedRoom(null)}
              onSelectRoom={(slug) => setSelectedRoom(slug)}
              onToggleRoomPause={handleToggleRoomPause}
              onDispatchCycle={handleDispatchCycle}
            />
          )}

          {selectedRoom === 'etsy-commerce' && (
            <EtsyTerminal
              items={etsyItems}
              roomRevenue={
                Number(
                  computedRooms.find((r) => r.slug === 'etsy-commerce')
                    ?.total_revenue
                ) || 0
              }
              onClose={() => setSelectedRoom(null)}
              onGenerateBatch={handleGenerateEtsyBatch}
              onRunDailyDrop={handleRunDailyDrop}
              onPublishItem={handlePublishPrintify}
              onRegenerateImage={handleRegenerateEtsyImage}
              onRejectItem={handleRejectPipelineItem}
            />
          )}

          {selectedRoom === 'viral-clips' && (
            <ViralClipTerminal
              items={viralItems}
              roomRevenue={
                Number(
                  computedRooms.find((r) => r.slug === 'viral-clips')
                    ?.total_revenue
                ) || 0
              }
              onClose={() => setSelectedRoom(null)}
              onGenerateBatch={handleGenerateViralBatch}
              onApproveClip={handleApproveViralClip}
              onSaveClip={handleSaveViralClip}
              onMoreHooks={handleMoreViralHooks}
              onSetStage={handleSetViralStage}
              onSendBack={handleSendViralBack}
              onDeleteClip={handleDeleteViralClip}
              onRejectClip={handleRejectViralClip}
              onAddCustomScoredClip={handleAddCustomScoredClip}
            />
          )}
        </main>
      </div>

      {/* Global CRT Scanline & Phosphor Overlay */}
      <div className="crt-scanlines pointer-events-none fixed inset-0 z-50" />
    </div>
  );
}
