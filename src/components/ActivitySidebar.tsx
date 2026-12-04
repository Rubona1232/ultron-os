'use client';

import React, { useMemo, useState } from 'react';
import { ActivityLog, ROOM_ID_TO_SLUG, RoomSlug } from '@/types/ultron';
import { Activity, Filter, RotateCcw } from 'lucide-react';

interface ActivitySidebarProps {
  logs: ActivityLog[];
  onSelectRoom: (slug: RoomSlug) => void;
  onResetDemo?: () => void;
  isDemoMode: boolean;
}

const FILTERS: { id: 'all' | RoomSlug; label: string; color: string }[] = [
  { id: 'all', label: 'ALL', color: 'text-[#00ff66]' },
  { id: 'baysight-b2b', label: 'B2B', color: 'text-[#00e5ff]' },
  { id: 'etsy-commerce', label: 'ETSY', color: 'text-[#00ff9d]' },
  { id: 'viral-clips', label: 'VIRAL', color: 'text-[#ffb000]' },
  { id: 'ultron-core', label: 'CORE', color: 'text-[#00ff66]' },
];

function formatLogTime(iso: string): string {
  if (typeof iso === 'string' && iso.length >= 19 && iso.includes('T')) {
    return iso.slice(11, 19);
  }
  return '00:00:00';
}

export default function ActivitySidebar({
  logs,
  onSelectRoom,
  onResetDemo,
  isDemoMode,
}: ActivitySidebarProps) {
  const [roomFilter, setRoomFilter] = useState<'all' | RoomSlug>('all');

  const filteredLogs = useMemo(() => {
    const seen = new Set<string>();
    const unique = logs.filter((entry) => {
      if (!entry?.id || seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
    if (roomFilter === 'all') return unique;
    return unique.filter((l) => {
      const slug = l.room_id ? ROOM_ID_TO_SLUG[l.room_id] : null;
      return slug === roomFilter;
    });
  }, [logs, roomFilter]);

  return (
    <aside className="w-72 xl:w-80 shrink-0 h-full bg-[#040804] border-r border-[#00ff66]/30 flex flex-col overflow-hidden z-20">
      {/* Sidebar Header */}
      <div className="px-3 py-2.5 border-b border-[#00ff66]/25 flex items-center justify-between bg-[#060e07]">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-[#00ff66] animate-pulse" />
          <span className="text-xs font-bold tracking-widest text-[#00ff66] glow-green">
            ACTIVITY TERMINAL
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isDemoMode && onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              title="Reset Demo Factory State"
              className="text-[9px] text-[#00ff66]/60 hover:text-[#00ff66] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              RESET
            </button>
          )}
          <span className="text-[10px] text-[#00ff66]/60 font-mono">
            [{filteredLogs.length}]
          </span>
        </div>
      </div>

      {/* Room Filter Bar */}
      <div className="px-2.5 py-1.5 border-b border-[#00ff66]/20 flex items-center gap-1 bg-[#050a05]">
        <Filter className="w-3 h-3 text-[#00ff66]/50 mr-0.5 shrink-0" />
        {FILTERS.map((f) => {
          const active = roomFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setRoomFilter(f.id)}
              className={`px-1.5 py-0.5 text-[9.5px] font-bold tracking-wider border transition cursor-pointer ${
                active
                  ? `border-[#00ff66] bg-[#00ff66]/15 ${f.color}`
                  : 'border-transparent text-[#d8ffd8]/55 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Scrolling Live Log Stream */}
      <div className="flex-1 overflow-y-auto ultron-scroll p-2.5 space-y-2 font-mono text-[11px]">
        {filteredLogs.map((entry) => {
          const roomSlug = entry.room_id
            ? ROOM_ID_TO_SLUG[entry.room_id]
            : undefined;
          const badgeColor =
            roomSlug === 'baysight-b2b'
              ? 'text-[#00e5ff]'
              : roomSlug === 'viral-clips'
                ? 'text-[#ffb000]'
                : roomSlug === 'etsy-commerce'
                  ? 'text-[#00ff9d]'
                  : 'text-[#00ff66]';

          const msgColor =
            entry.level === 'error'
              ? 'text-[#ff5577]'
              : entry.level === 'warn'
                ? 'text-[#ffb000]'
                : entry.level === 'success'
                  ? 'text-[#b8ffd4]'
                  : 'text-[#9be8b0]';

          return (
            <div
              key={entry.id}
              onClick={() => roomSlug && onSelectRoom(roomSlug)}
              className={`border-l-2 pl-2 py-0.5 transition ${
                roomSlug ? 'cursor-pointer hover:bg-[#00ff66]/5' : ''
              } ${
                entry.level === 'success'
                  ? 'border-[#00ff66]'
                  : entry.level === 'warn'
                    ? 'border-[#ffb000]'
                    : entry.level === 'error'
                      ? 'border-[#ff4466]'
                      : 'border-[#00e5ff]/55'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[9.5px]">
                <span className="text-[#00ff66]/45">
                  {formatLogTime(entry.created_at)}
                </span>
                <span className={`font-bold ${badgeColor}`}>
                  [{entry.agent_name}]
                </span>
              </div>
              <p className={`leading-snug mt-0.5 ${msgColor}`}>
                {entry.message}
              </p>
            </div>
          );
        })}
      </div>

      {/* Terminal Prompt Footer */}
      <div className="px-3 py-2 border-t border-[#00ff66]/20 bg-[#040905] text-[10px] text-[#00ff66]/75 flex items-center justify-between">
        <span>root@ultron-os:~# tail -f telemetry</span>
        <span className="inline-block w-2 h-3.5 bg-[#00ff66] animate-pulse" />
      </div>
    </aside>
  );
}
