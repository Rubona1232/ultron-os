'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { VIRAL_BAY_PAUSED } from '@/lib/flags';
import { Agent, Room, RoomSlug } from '@/types/ultron';
import { LocateFixed, Minus, Plus } from 'lucide-react';

export interface DungeonRoomGeometry {
  slug: RoomSlug;
  label: string;
  subLabel: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  fillTint: string;
  workstations: {
    id: string;
    label: string;
    x: number;
    y: number;
  }[];
  serverNode: { x: number; y: number };
}

export const WORLD_WIDTH = 1220;
export const WORLD_HEIGHT = 790;

export const DUNGEON_ROOMS: DungeonRoomGeometry[] = [
  {
    slug: 'ultron-core',
    label: 'ULTRON CORE',
    subLabel: 'MASTER ORCHESTRATOR NEXUS',
    x: 415,
    y: 34,
    w: 390,
    h: 186,
    color: '#00ff66',
    fillTint: 'rgba(0, 255, 102, 0.055)',
    workstations: [
      { id: 'ws-core-1', label: 'DIRECTIVE BUS', x: 490, y: 128 },
      { id: 'ws-core-2', label: 'NEURAL CORE', x: 610, y: 120 },
      { id: 'ws-core-3', label: 'TELEMETRY LINK', x: 730, y: 128 },
    ],
    serverNode: { x: 610, y: 172 },
  },
  {
    slug: 'baysight-b2b',
    label: 'BAYSIGHT B2B BAY',
    subLabel: 'PRIMARY REVENUE // 3D WAREHOUSE SAAS',
    x: 48,
    y: 252,
    w: 484,
    h: 238,
    color: '#00e5ff',
    fillTint: 'rgba(0, 229, 255, 0.06)',
    workstations: [
      { id: 'ws-b2b-1', label: '01 LEAD SCOUT', x: 138, y: 346 },
      { id: 'ws-b2b-2', label: '02 PITCH WRITER', x: 290, y: 346 },
      { id: 'ws-b2b-3', label: '03 OUTREACH RELAY', x: 442, y: 346 },
    ],
    serverNode: { x: 290, y: 444 },
  },
  {
    slug: 'etsy-commerce',
    label: 'ETSY COMMERCE BAY',
    subLabel: 'SUNDAY & STEM PRODUCTION ENGINE',
    x: 48,
    y: 524,
    w: 484,
    h: 232,
    color: '#00ff9d',
    fillTint: 'rgba(0, 255, 157, 0.055)',
    workstations: [
      { id: 'ws-etsy-1', label: '01 TREND SCAN', x: 138, y: 616 },
      { id: 'ws-etsy-2', label: '02 DESIGN FORGE', x: 290, y: 616 },
      { id: 'ws-etsy-3', label: '03 PRINTIFY PUB', x: 442, y: 616 },
    ],
    serverNode: { x: 290, y: 712 },
  },
  {
    slug: 'viral-clips',
    label: 'VIRAL CLIP FACTORY',
    subLabel: 'SHORT-FORM HOOKS & AFFILIATE FUNNELS',
    x: 688,
    y: 268,
    w: 484,
    h: 468,
    color: '#ffb000',
    fillTint: 'rgba(255, 176, 0, 0.055)',
    workstations: [
      { id: 'ws-viral-1', label: '01 HOOK SCORER', x: 785, y: 390 },
      { id: 'ws-viral-2', label: '02 CLIP SYNTH', x: 930, y: 390 },
      { id: 'ws-viral-3', label: '03 CTA ROUTER', x: 1075, y: 390 },
    ],
    serverNode: { x: 930, y: 618 },
  },
];

interface ConduitPath {
  fromRoom: RoomSlug;
  toRoom: RoomSlug;
  color: string;
  points: { x: number; y: number }[];
}

const CONDUITS: ConduitPath[] = [
  {
    fromRoom: 'ultron-core',
    toRoom: 'baysight-b2b',
    color: '#00e5ff',
    points: [
      { x: 480, y: 220 },
      { x: 480, y: 238 },
      { x: 290, y: 238 },
      { x: 290, y: 252 },
    ],
  },
  {
    fromRoom: 'baysight-b2b',
    toRoom: 'etsy-commerce',
    color: '#00ff9d',
    points: [
      { x: 290, y: 490 },
      { x: 290, y: 524 },
    ],
  },
  {
    fromRoom: 'ultron-core',
    toRoom: 'etsy-commerce',
    color: '#00ff66',
    points: [
      { x: 610, y: 220 },
      { x: 610, y: 640 },
      { x: 532, y: 640 },
    ],
  },
  {
    fromRoom: 'ultron-core',
    toRoom: 'viral-clips',
    color: '#ffb000',
    points: [
      { x: 740, y: 220 },
      { x: 740, y: 244 },
      { x: 930, y: 244 },
      { x: 930, y: 268 },
    ],
  },
];

interface SpriteSim {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  dwellTimer: number;
  facing: number;
  stepPhase: number;
  stationIdx: number;
}

interface SpaceDungeonCanvasProps {
  rooms: Room[];
  agents: Agent[];
  pendingCounts: Record<RoomSlug, number>;
  onSelectRoom: (slug: RoomSlug) => void;
}

export default function SpaceDungeonCanvas({
  rooms,
  agents,
  pendingCounts,
  onSelectRoom,
}: SpaceDungeonCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const [hoveredRoom, setHoveredRoom] = useState<RoomSlug | null>(null);
  const [zoomDisplay, setZoomDisplay] = useState(100);

  const cameraRef = useRef({ x: 0, y: 0, scale: 1, initialized: false });
  const dragRef = useRef({
    isDown: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    moved: false,
  });

  const spritesRef = useRef<Record<string, SpriteSim>>({});
  const starsRef = useRef<{ x: number; y: number; size: number; phase: number }[]>(
    []
  );

  // Latest props in refs for 60fps requestAnimationFrame loop
  const roomsRef = useRef(rooms);
  const agentsRef = useRef(agents);
  const pendingRef = useRef(pendingCounts);
  const hoveredRef = useRef<RoomSlug | null>(null);

  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  useEffect(() => {
    agentsRef.current = agents;
  }, [agents]);

  useEffect(() => {
    pendingRef.current = pendingCounts;
  }, [pendingCounts]);

  useEffect(() => {
    hoveredRef.current = hoveredRoom;
  }, [hoveredRoom]);

  // Fit camera neatly inside viewport
  const fitCamera = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const pad = 28;
    const scaleX = (rect.width - pad * 2) / WORLD_WIDTH;
    const scaleY = (rect.height - pad * 2) / WORLD_HEIGHT;
    const scale = Math.max(0.55, Math.min(1.25, Math.min(scaleX, scaleY)));

    cameraRef.current = {
      scale,
      x: (rect.width - WORLD_WIDTH * scale) / 2,
      y: (rect.height - WORLD_HEIGHT * scale) / 2,
      initialized: true,
    };
    setZoomDisplay(Math.round(scale * 100));
  }, []);

  useEffect(() => {
    // Generate deterministic sci-fi void dust/stars
    const generatedStars: { x: number; y: number; size: number; phase: number }[] =
      [];
    for (let i = 0; i < 110; i++) {
      generatedStars.push({
        x: ((i * 173) % (WORLD_WIDTH + 300)) - 150,
        y: ((i * 293) % (WORLD_HEIGHT + 300)) - 150,
        size: i % 4 === 0 ? 2 : 1,
        phase: (i * 0.7) % (Math.PI * 2),
      });
    }
    starsRef.current = generatedStars;
    fitCamera();

    const handleResize = () => fitCamera();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fitCamera]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      wx: (sx - cam.x) / cam.scale,
      wy: (sy - cam.y) / cam.scale,
    };
  };

  const findRoomAt = (wx: number, wy: number): DungeonRoomGeometry | null => {
    for (const r of DUNGEON_ROOMS) {
      if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) {
        return r;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      isDown: true,
      startX: e.clientX,
      startY: e.clientY,
      camStartX: cameraRef.current.x,
      camStartY: cameraRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.isDown) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragRef.current.moved = true;
      }
      cameraRef.current.x = dragRef.current.camStartX + dx;
      cameraRef.current.y = dragRef.current.camStartY + dy;
      return;
    }

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hit = findRoomAt(wx, wy);
    const nextSlug = hit ? hit.slug : null;
    if (nextSlug !== hoveredRef.current) {
      setHoveredRoom(nextSlug);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.isDown = false;
    if (!wasMoved) {
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = findRoomAt(wx, wy);
      if (hit) {
        onSelectRoom(hit.slug);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const cam = cameraRef.current;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextScale = Math.max(0.5, Math.min(2.1, cam.scale * factor));

    const wx = (mouseX - cam.x) / cam.scale;
    const wy = (mouseY - cam.y) / cam.scale;

    cam.scale = nextScale;
    cam.x = mouseX - wx * nextScale;
    cam.y = mouseY - wy * nextScale;
    setZoomDisplay(Math.round(nextScale * 100));
  };

  const adjustZoom = (delta: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const cam = cameraRef.current;
    const nextScale = Math.max(0.5, Math.min(2.1, cam.scale + delta));
    const wx = (cx - cam.x) / cam.scale;
    const wy = (cy - cam.y) / cam.scale;
    cam.scale = nextScale;
    cam.x = cx - wx * nextScale;
    cam.y = cy - wy * nextScale;
    setZoomDisplay(Math.round(nextScale * 100));
  };

  const handleMinimapClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const mini = minimapRef.current;
    const container = containerRef.current;
    if (!mini || !container) return;

    const rect = mini.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH;
    const my = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;

    const hitRoom = findRoomAt(mx, my);
    const cRect = container.getBoundingClientRect();
    const cam = cameraRef.current;
    cam.x = cRect.width / 2 - mx * cam.scale;
    cam.y = cRect.height / 2 - my * cam.scale;

    if (hitRoom && e.detail >= 2) {
      onSelectRoom(hitRoom.slug);
    } else if (hitRoom) {
      setHoveredRoom(hitRoom.slug);
    }
  };

  // Main 60fps Procedural Pixel-Art Dungeon Render Loop
  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();

    const drawPixelWorkstation = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      color: string,
      label: string,
      time: number,
      isActive: boolean
    ) => {
      // Desk shadow
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x - 42, y - 16, 84, 38);

      // Metallic pixel desk console
      ctx.fillStyle = '#0c1612';
      ctx.fillRect(x - 40, y - 18, 80, 34);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 40, y - 18, 80, 34);

      // Dual CRT Monitors on desk
      ctx.fillStyle = '#040806';
      ctx.fillRect(x - 32, y - 14, 28, 16);
      ctx.fillRect(x + 4, y - 14, 28, 16);

      // Animated code bars on monitor
      const pulse = 0.55 + 0.45 * Math.sin(time * 0.005 + x);
      ctx.fillStyle = color;
      ctx.globalAlpha = isActive ? pulse : 0.25;
      ctx.fillRect(x - 29, y - 11, 18, 3);
      ctx.fillRect(x - 29, y - 6, 12, 3);
      ctx.fillRect(x + 7, y - 11, 20, 3);
      ctx.fillRect(x + 7, y - 6, 15, 3);
      ctx.globalAlpha = 1;

      // Keyboard LED strip
      ctx.fillStyle = isActive ? color : '#1f3328';
      ctx.fillRect(x - 20, y + 6, 40, 4);

      // Label below desk
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(216, 255, 216, 0.8)';
      ctx.fillText(label, x, y + 28);
    };

    const drawServerRackRow = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      color: string,
      time: number
    ) => {
      for (let i = -2; i <= 2; i++) {
        const rx = cx + i * 30 - 11;
        const ry = cy - 14;
        ctx.fillStyle = '#09110d';
        ctx.fillRect(rx, ry, 22, 28);
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx, ry, 22, 28);

        // Blinking server blades
        for (let row = 0; row < 4; row++) {
          const on = Math.sin(time * 0.008 + i * 1.9 + row * 2.3) > -0.2;
          ctx.fillStyle = on ? color : '#142219';
          ctx.fillRect(rx + 3, ry + 4 + row * 6, 10, 3);
          ctx.fillStyle = on ? '#ffffff' : '#1b2b20';
          ctx.fillRect(rx + 16, ry + 4 + row * 6, 3, 3);
        }
      }
    };

    const drawRobotSprite = (
      ctx: CanvasRenderingContext2D,
      agent: Agent,
      sim: SpriteSim,
      roomColor: string,
      isBoss: boolean,
      time: number
    ) => {
      const x = Math.round(sim.x);
      const y = Math.round(sim.y);
      const scale = isBoss ? 1.45 : 1.05;
      const bob =
        agent.state === 'working'
          ? Math.round(Math.sin(time * 0.012 + sim.stepPhase) * 2)
          : Math.round(Math.sin(time * 0.004 + sim.stepPhase) * 1);

      ctx.save();
      ctx.translate(x, y);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(-11 * scale, 11 * scale, 22 * scale, 5 * scale);

      // Aura ring when awaiting_approval or boss
      if (agent.state === 'awaiting_approval' || isBoss) {
        ctx.strokeStyle =
          agent.state === 'awaiting_approval' ? '#ffb000' : roomColor;
        ctx.globalAlpha = 0.4 + 0.3 * Math.sin(time * 0.007);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-14 * scale, -18 * scale + bob, 28 * scale, 32 * scale);
        ctx.globalAlpha = 1;
      }

      // Pixel Antenna
      ctx.fillStyle = '#6f8f7a';
      ctx.fillRect(-1.5 * scale, -21 * scale + bob, 3 * scale, 6 * scale);
      const beaconColor =
        agent.state === 'error'
          ? '#ff3355'
          : agent.state === 'awaiting_approval'
            ? '#ffb000'
            : agent.state === 'working'
              ? roomColor
              : '#557766';
      ctx.fillStyle = beaconColor;
      ctx.fillRect(-3 * scale, -24 * scale + bob, 6 * scale, 4 * scale);

      // Robot Head
      ctx.fillStyle = isBoss ? '#13281c' : '#111d21';
      ctx.fillRect(-9 * scale, -15 * scale + bob, 18 * scale, 11 * scale);
      ctx.strokeStyle = roomColor;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-9 * scale, -15 * scale + bob, 18 * scale, 11 * scale);

      // Glowing Pixel Visor Eyes
      ctx.fillStyle = beaconColor;
      ctx.fillRect(-6 * scale, -11 * scale + bob, 4 * scale, 3 * scale);
      ctx.fillRect(2 * scale, -11 * scale + bob, 4 * scale, 3 * scale);

      // Armored Torso
      ctx.fillStyle = '#0c1614';
      ctx.fillRect(-10 * scale, -3 * scale + bob, 20 * scale, 11 * scale);
      ctx.strokeStyle = roomColor;
      ctx.strokeRect(-10 * scale, -3 * scale + bob, 20 * scale, 11 * scale);

      // Chest Reactor Core
      ctx.fillStyle = beaconColor;
      ctx.fillRect(-3 * scale, 0 * scale + bob, 6 * scale, 5 * scale);

      // Pixel Arms
      ctx.fillStyle = '#1b2e28';
      ctx.fillRect(-13 * scale, -2 * scale + bob, 3 * scale, 8 * scale);
      ctx.fillRect(10 * scale, -2 * scale + bob, 3 * scale, 8 * scale);

      // Animated Walking Legs
      const legSwing = Math.sin(sim.stepPhase * 0.35) * 3 * scale;
      ctx.fillStyle = roomColor;
      ctx.fillRect(-7 * scale, 8 * scale + legSwing * 0.4, 4 * scale, 5 * scale);
      ctx.fillRect(3 * scale, 8 * scale - legSwing * 0.4, 4 * scale, 5 * scale);

      // Floating Nameplate & Status Indicator
      const statusTag =
        agent.state === 'awaiting_approval'
          ? '! APPROVAL'
          : agent.state === 'working'
            ? 'WORKING'
            : agent.state === 'error'
              ? 'ERR'
              : 'IDLE';

      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      const pillW = Math.max(58, agent.name.length * 5.6 + 10);
      ctx.fillStyle = 'rgba(5, 10, 5, 0.88)';
      ctx.fillRect(-pillW / 2, -39 * scale + bob, pillW, 13);
      ctx.strokeStyle = beaconColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(-pillW / 2, -39 * scale + bob, pillW, 13);

      ctx.fillStyle = beaconColor;
      ctx.fillText(statusTag, 0, -30 * scale + bob);

      ctx.fillStyle = '#e4ffe8';
      ctx.font = 'bold 8.5px monospace';
      ctx.fillText(agent.name, 0, 23 * scale);

      ctx.restore();
    };

    const render = (now: number) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const rect = container.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        if (
          canvas.width !== Math.floor(rect.width * dpr) ||
          canvas.height !== Math.floor(rect.height * dpr)
        ) {
          canvas.width = Math.floor(rect.width * dpr);
          canvas.height = Math.floor(rect.height * dpr);
          if (!cameraRef.current.initialized) {
            fitCamera();
          }
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.imageSmoothingEnabled = false;

          // 1. Pitch Black Space Void Background
          ctx.fillStyle = '#050a05';
          ctx.fillRect(0, 0, rect.width, rect.height);

          const cam = cameraRef.current;
          ctx.translate(cam.x, cam.y);
          ctx.scale(cam.scale, cam.scale);

          // 2. Subtle Twinkling Deep-Space Stars
          for (const s of starsRef.current) {
            const alpha = 0.15 + 0.25 * Math.sin(now * 0.002 + s.phase);
            ctx.fillStyle = `rgba(0, 255, 102, ${alpha.toFixed(2)})`;
            ctx.fillRect(s.x, s.y, s.size, s.size);
          }

          // 3. Space Station Hull Floor Grid
          ctx.strokeStyle = 'rgba(0, 255, 102, 0.045)';
          ctx.lineWidth = 1;
          const tile = 32;
          for (let gx = 0; gx <= WORLD_WIDTH; gx += tile) {
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, WORLD_HEIGHT);
            ctx.stroke();
          }
          for (let gy = 0; gy <= WORLD_HEIGHT; gy += tile) {
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(WORLD_WIDTH, gy);
            ctx.stroke();
          }

          // 4. Animated Power/Data Conduits connecting Ultron Core & Bays
          for (const conduit of CONDUITS) {
            // Outer pipe casing
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
            ctx.lineWidth = 9;
            ctx.lineCap = 'square';
            ctx.beginPath();
            conduit.points.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            });
            ctx.stroke();

            // Inner glowing core trace
            ctx.strokeStyle = conduit.color;
            ctx.globalAlpha = 0.35;
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.globalAlpha = 1;

            // Animated data packets streaming along conduit segments
            for (let sIdx = 0; sIdx < conduit.points.length - 1; sIdx++) {
              const p1 = conduit.points[sIdx];
              const p2 = conduit.points[sIdx + 1];
              for (let k = 0; k < 2; k++) {
                const t = ((now * 0.00055 + k * 0.5 + sIdx * 0.23) % 1 + 1) % 1;
                const px = p1.x + (p2.x - p1.x) * t;
                const py = p1.y + (p2.y - p1.y) * t;
                ctx.fillStyle = conduit.color;
                ctx.fillRect(px - 3, py - 3, 6, 6);
              }
            }
          }

          // 5. Render All 4 Factory Rooms
          const liveRooms = roomsRef.current;
          const pendingMap = pendingRef.current;

          for (const geom of DUNGEON_ROOMS) {
            const roomData = liveRooms.find((r) => r.slug === geom.slug);
            const isHovered = hoveredRef.current === geom.slug;
            const isPaused = roomData?.status === 'paused';
            const pendingCount = pendingMap[geom.slug] || 0;

            // Room Floor Decking
            ctx.fillStyle = '#07100b';
            ctx.fillRect(geom.x, geom.y, geom.w, geom.h);
            ctx.fillStyle = geom.fillTint;
            ctx.fillRect(geom.x, geom.y, geom.w, geom.h);

            // Pixel Floor Checker Sub-tiles inside room
            ctx.fillStyle = 'rgba(255,255,255,0.015)';
            for (let rx = geom.x + 16; rx < geom.x + geom.w - 16; rx += 32) {
              for (let ry = geom.y + 40; ry < geom.y + geom.h - 16; ry += 32) {
                ctx.fillRect(rx, ry, 16, 16);
              }
            }

            // Glowing Room Walls
            ctx.save();
            if (isHovered) {
              ctx.shadowColor = geom.color;
              ctx.shadowBlur = 22;
            }
            ctx.strokeStyle = isPaused ? '#55665c' : geom.color;
            ctx.lineWidth = isHovered ? 3 : 2;
            ctx.strokeRect(geom.x, geom.y, geom.w, geom.h);
            ctx.restore();

            // Corner Pixel Targeting Brackets on Hover
            if (isHovered) {
              ctx.fillStyle = geom.color;
              const b = 12;
              ctx.fillRect(geom.x - 3, geom.y - 3, b, 3);
              ctx.fillRect(geom.x - 3, geom.y - 3, 3, b);
              ctx.fillRect(geom.x + geom.w - b + 3, geom.y - 3, b, 3);
              ctx.fillRect(geom.x + geom.w, geom.y - 3, 3, b);
              ctx.fillRect(geom.x - 3, geom.y + geom.h, b, 3);
              ctx.fillRect(geom.x - 3, geom.y + geom.h - b + 3, 3, b);
              ctx.fillRect(geom.x + geom.w - b + 3, geom.y + geom.h, b, 3);
              ctx.fillRect(geom.x + geom.w, geom.y + geom.h - b + 3, 3, b);
            }

            // Room Header Banner
            ctx.fillStyle = 'rgba(4, 9, 6, 0.92)';
            ctx.fillRect(geom.x + 2, geom.y + 2, geom.w - 4, 34);
            ctx.strokeStyle = 'rgba(255,255,255,0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(geom.x + 2, geom.y + 36);
            ctx.lineTo(geom.x + geom.w - 2, geom.y + 36);
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.font = 'bold 12px monospace';
            ctx.fillStyle = geom.color;
            ctx.fillText(`// ${geom.label}`, geom.x + 12, geom.y + 18);

            ctx.font = '9px monospace';
            ctx.fillStyle = 'rgba(216, 255, 216, 0.65)';
            ctx.fillText(geom.subLabel, geom.x + 12, geom.y + 31);

            // Revenue / Status Pill on Top-Right of Room
            if (geom.slug !== 'ultron-core' && roomData) {
              const revStr = `$${Number(roomData.total_revenue || 0).toLocaleString()}`;
              ctx.textAlign = 'right';
              ctx.font = 'bold 12px monospace';
              ctx.fillStyle = geom.color;
              ctx.fillText(revStr, geom.x + geom.w - 12, geom.y + 18);
            }

            if (pendingCount > 0) {
              ctx.textAlign = 'right';
              ctx.font = 'bold 9px monospace';
              ctx.fillStyle = '#ffb000';
              ctx.fillText(
                `[${pendingCount} AWAITING APPROVAL]`,
                geom.x + geom.w - 12,
                geom.y + 31
              );
            } else {
              ctx.textAlign = 'right';
              ctx.font = '9px monospace';
              ctx.fillStyle = isPaused ? '#ff6b6b' : 'rgba(0,255,102,0.75)';
              ctx.fillText(
                isPaused ? '[PAUSED]' : '[ONLINE // CLICK TO ENTER]',
                geom.x + geom.w - 12,
                geom.y + 31
              );
            }

            // Special Room Architecture Details
            if (geom.slug === 'ultron-core') {
              // Central Glowing Reactor Ring
              const pulseR = 28 + Math.sin(now * 0.004) * 3;
              ctx.strokeStyle = 'rgba(0, 255, 102, 0.35)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(610, 134, pulseR, 0, Math.PI * 2);
              ctx.stroke();
            }

            if (geom.slug === 'baysight-b2b') {
              // 3D Isometric Warehouse Hologram Table Preview inside BaySight room
              const hx = 105;
              const hy = 442;
              ctx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
              ctx.lineWidth = 1.2;
              ctx.strokeRect(hx - 36, hy - 18, 72, 34);
              ctx.fillStyle = 'rgba(0, 229, 255, 0.14)';
              ctx.fillRect(hx - 28, hy - 12, 16, 22);
              ctx.fillRect(hx - 6, hy - 12, 16, 22);
              ctx.fillRect(hx + 16, hy - 12, 14, 22);
              ctx.font = '8px monospace';
              ctx.textAlign = 'center';
              ctx.fillStyle = '#00e5ff';
              ctx.fillText('3D RACK HOLO', hx, hy + 26);
            }

            if (geom.slug === 'viral-clips') {
              // Render Farm Cluster in Viral Clip Factory
              drawServerRackRow(ctx, 930, 520, geom.color, now);
            }

            // Workstations & Room Server Banks
            geom.workstations.forEach((ws) => {
              drawPixelWorkstation(
                ctx,
                ws.x,
                ws.y,
                geom.color,
                ws.label,
                now,
                !isPaused
              );
            });

            drawServerRackRow(
              ctx,
              geom.serverNode.x,
              geom.serverNode.y,
              geom.color,
              now
            );

            // Hover Call-To-Action Footer Strip
            if (isHovered) {
              ctx.fillStyle = geom.color;
              ctx.fillRect(geom.x + geom.w / 2 - 92, geom.y + geom.h - 20, 184, 16);
              ctx.fillStyle = '#050a05';
              ctx.font = 'bold 9.5px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(
                '>> OPEN PRODUCTION TERMINAL <<',
                geom.x + geom.w / 2,
                geom.y + geom.h - 9
              );
            }
          }

          // 6. Update & Draw Animated Robot Sprites
          const liveAgents = agentsRef.current;
          liveAgents.forEach((agent, idx) => {
            const roomObj = liveRooms.find((r) => r.id === agent.room_id);
            const roomGeom =
              DUNGEON_ROOMS.find((g) => g.slug === roomObj?.slug) ||
              DUNGEON_ROOMS[0];
            const isPaused = roomObj?.status === 'paused';

            let sim = spritesRef.current[agent.id];
            if (!sim) {
              const homeIdx = idx % roomGeom.workstations.length;
              const homeWs = roomGeom.workstations[homeIdx];
              sim = {
                x: Number(agent.x_pos) || homeWs.x,
                y: Number(agent.y_pos) || homeWs.y + 38,
                targetX: homeWs.x,
                targetY: homeWs.y + 42,
                dwellTimer: 1200 + (idx * 650) % 2400,
                facing: 1,
                stepPhase: idx * 1.7,
                stationIdx: homeIdx,
              };
              spritesRef.current[agent.id] = sim;
            }

            if (!isPaused) {
              const dx = sim.targetX - sim.x;
              const dy = sim.targetY - sim.y;
              const dist = Math.hypot(dx, dy);
              const speed =
                agent.state === 'working'
                  ? 0.075
                  : agent.state === 'awaiting_approval'
                    ? 0.055
                    : 0.035;

              if (dist > 2.5) {
                sim.x += (dx / dist) * speed * dt;
                sim.y += (dy / dist) * speed * dt;
                sim.stepPhase += dt * 0.045;
                sim.facing = dx >= 0 ? 1 : -1;
              } else {
                sim.dwellTimer -= dt;
                if (sim.dwellTimer <= 0) {
                  // Choose next waypoint between workstations and room server bank
                  const nextChoice = (sim.stationIdx + 1) % (roomGeom.workstations.length + 1);
                  sim.stationIdx = nextChoice;
                  if (nextChoice < roomGeom.workstations.length) {
                    const ws = roomGeom.workstations[nextChoice];
                    sim.targetX = ws.x + ((idx % 2 === 0 ? -1 : 1) * 8);
                    sim.targetY = ws.y + 42;
                  } else {
                    sim.targetX = roomGeom.serverNode.x + ((idx % 3) - 1) * 28;
                    sim.targetY = roomGeom.serverNode.y - 26;
                  }
                  sim.dwellTimer =
                    agent.state === 'working'
                      ? 1600 + Math.random() * 1800
                      : 2800 + Math.random() * 2200;
                }
              }
            }

            drawRobotSprite(
              ctx,
              agent,
              sim,
              roomGeom.color,
              roomGeom.slug === 'ultron-core',
              now
            );
          });

          ctx.restore();

          // 7. Render Clickable Minimap in Bottom-Right
          const mini = minimapRef.current;
          if (mini) {
            const mctx = mini.getContext('2d');
            if (mctx) {
              const mw = mini.width;
              const mh = mini.height;
              const sx = mw / WORLD_WIDTH;
              const sy = mh / WORLD_HEIGHT;

              mctx.fillStyle = '#040905';
              mctx.fillRect(0, 0, mw, mh);

              // Conduits on minimap
              for (const c of CONDUITS) {
                mctx.strokeStyle = c.color;
                mctx.globalAlpha = 0.45;
                mctx.lineWidth = 1;
                mctx.beginPath();
                c.points.forEach((p, i) => {
                  if (i === 0) mctx.moveTo(p.x * sx, p.y * sy);
                  else mctx.lineTo(p.x * sx, p.y * sy);
                });
                mctx.stroke();
                mctx.globalAlpha = 1;
              }

              // Rooms on minimap
              for (const g of DUNGEON_ROOMS) {
                mctx.fillStyle = g.fillTint;
                mctx.fillRect(g.x * sx, g.y * sy, g.w * sx, g.h * sy);
                mctx.strokeStyle = g.color;
                mctx.lineWidth = hoveredRef.current === g.slug ? 2 : 1;
                mctx.strokeRect(g.x * sx, g.y * sy, g.w * sx, g.h * sy);
              }

              // Agent dots on minimap
              Object.values(spritesRef.current).forEach((s) => {
                mctx.fillStyle = '#00ff66';
                mctx.fillRect(s.x * sx - 1.5, s.y * sy - 1.5, 3, 3);
              });

              // Camera viewport frame on minimap
              const vx = (-cam.x / cam.scale) * sx;
              const vy = (-cam.y / cam.scale) * sy;
              const vw = (rect.width / cam.scale) * sx;
              const vh = (rect.height / cam.scale) * sy;
              mctx.strokeStyle = '#ffffff';
              mctx.lineWidth = 1;
              mctx.strokeRect(vx, vy, vw, vh);
            }
          }
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [fitCamera]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#050a05]"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.isDown = false;
          setHoveredRoom(null);
        }}
        onWheel={handleWheel}
        className={`block w-full h-full ${
          hoveredRoom ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Top-Left Canvas Sector Telemetry Breadcrumb */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 bg-[#050a05]/90 border border-[#00ff66]/30 px-3 py-1.5 text-[11px] tracking-wider">
        <span className="inline-block h-2 w-2 bg-[#00ff66] animate-pulse" />
        <span className="text-[#00ff66]/80">SECTOR MAP //</span>
        <span className="text-white font-semibold">
          {hoveredRoom
            ? DUNGEON_ROOMS.find((r) => r.slug === hoveredRoom)?.label
            : 'CLICK ANY GLOWING ROOM TO ACCESS TERMINAL'}
        </span>
      </div>

      {/* Bottom-Left Pan/Zoom Controls */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-[#050a05]/92 border border-[#00ff66]/30 p-1 text-xs">
        <button
          type="button"
          onClick={() => adjustZoom(-0.15)}
          title="Zoom Out"
          className="p-1.5 text-[#00ff66] hover:bg-[#00ff66]/15 transition cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="px-2 text-[11px] text-[#00ff66] font-mono min-w-[46px] text-center">
          {zoomDisplay}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.15)}
          title="Zoom In"
          className="p-1.5 text-[#00ff66] hover:bg-[#00ff66]/15 transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitCamera}
          title="Fit Factory Map"
          className="flex items-center gap-1 px-2 py-1 text-[10px] border-l border-[#00ff66]/25 text-[#00e5ff] hover:bg-[#00e5ff]/15 transition cursor-pointer"
        >
          <LocateFixed className="w-3 h-3" />
          FIT
        </button>
      </div>

      {/* Bottom-Right Clickable Minimap */}
      <div className="absolute bottom-3 right-3 bg-[#050a05]/95 border border-[#00ff66]/40 p-1.5 box-glow-green">
        <div className="flex items-center justify-between text-[9px] text-[#00ff66]/80 mb-1 px-0.5">
          <span>RADAR // MINIMAP</span>
          <span className="text-[#00e5ff]">CLICK TO PAN</span>
        </div>
        <canvas
          ref={minimapRef}
          width={184}
          height={120}
          onClick={handleMinimapClick}
          className="block border border-[#00ff66]/25 cursor-crosshair"
        />
        <div className="mt-1 grid grid-cols-2 gap-1 text-[9px]">
          <button
            type="button"
            onClick={() => onSelectRoom('baysight-b2b')}
            className="text-left px-1 py-0.5 text-[#00e5ff] hover:bg-[#00e5ff]/15 truncate cursor-pointer"
          >
            ■ BAYSIGHT B2B
          </button>
          <button
            type="button"
            onClick={() => onSelectRoom('ultron-core')}
            className="text-left px-1 py-0.5 text-[#00ff66] hover:bg-[#00ff66]/15 truncate cursor-pointer"
          >
            ■ ULTRON CORE
          </button>
          <button
            type="button"
            onClick={() => onSelectRoom('etsy-commerce')}
            className="text-left px-1 py-0.5 text-[#00ff9d] hover:bg-[#00ff9d]/15 truncate cursor-pointer"
          >
            ■ ETSY POD
          </button>
          <button
            type="button"
            onClick={() => onSelectRoom('viral-clips')}
            className="text-left px-1 py-0.5 text-[#ffb000] hover:bg-[#ffb000]/15 truncate cursor-pointer"
          >
            ■ VIRAL CLIPS{VIRAL_BAY_PAUSED ? ' · ON HOLD' : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
