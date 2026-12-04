-- ============================================================================
-- ULTRON-OS // AUTONOMOUS REVENUE FACTORY DATABASE SCHEMA
-- Run this entire script in the Supabase SQL Editor.
-- Enables tables, Row Level Security, Realtime publications, and initial seed.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Drop existing tables safely if re-seeding
DROP TABLE IF EXISTS public.activity_logs CASCADE;
DROP TABLE IF EXISTS public.pipeline_items CASCADE;
DROP TABLE IF EXISTS public.b2b_leads CASCADE;
DROP TABLE IF EXISTS public.agents CASCADE;
DROP TABLE IF EXISTS public.rooms CASCADE;

-- 1. ROOMS
CREATE TABLE public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  total_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
  active_workflows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'paused', 'busy', 'alert')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. AGENTS
CREATE TABLE public.agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'idle' CHECK (state IN ('idle', 'working', 'awaiting_approval', 'error')),
  current_task TEXT NOT NULL DEFAULT 'Standing by at station',
  x_pos NUMERIC(8, 2) NOT NULL DEFAULT 0,
  y_pos NUMERIC(8, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. B2B LEADS (BaySight 3D Warehouse Visibility Pipeline)
CREATE TABLE public.b2b_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_role TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  industry TEXT NOT NULL,
  location TEXT NOT NULL,
  pain_point TEXT NOT NULL,
  email_subject TEXT NOT NULL,
  email_body TEXT NOT NULL,
  deal_type TEXT NOT NULL DEFAULT 'monthly' CHECK (deal_type IN ('monthly', 'one_time')),
  deal_value NUMERIC(12, 2) NOT NULL DEFAULT 349,
  stage TEXT NOT NULL DEFAULT 'Queued' CHECK (
    stage IN (
      'Queued',
      'Contacted',
      'Demo Booked',
      'Proposal Sent',
      'Closed Won: Monthly',
      'Closed Won: One-Time'
    )
  ),
  status TEXT NOT NULL DEFAULT 'needs_approval' CHECK (status IN ('needs_approval', 'approved', 'rejected', 'queued', 'sending', 'sent', 'failed')),
  -- True only when the address was found on the company site or via Hunter.io and passed MX.
  is_verified_contact BOOLEAN NOT NULL DEFAULT false,
  source_url TEXT,
  email_source TEXT,
  website_url TEXT,
  contact_page_url TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. PIPELINE ITEMS (Etsy Commerce POD & Viral Clip Factory)
CREATE TABLE public.pipeline_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  niche TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  seo_tags TEXT[] NOT NULL DEFAULT '{}',
  image_url TEXT NOT NULL DEFAULT '',
  external_id TEXT,
  status TEXT NOT NULL DEFAULT 'needs_approval' CHECK (status IN ('needs_approval', 'published', 'rejected', 'pushed')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Viral Clip Factory production fields live in metadata so existing databases
-- do not need new columns. Keys: topic, hook, alt_hooks, on_screen_text,
-- visual_first_frame, script, broll_prompts, caption, hashtags, hook_style,
-- target_length, preset, production_stage (Queued | Filming | Edited | Posted).

-- 5. ACTIVITY LOGS
CREATE TABLE public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'success', 'warn', 'error', 'system')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast HUD & room queries
CREATE INDEX idx_agents_room_id ON public.agents(room_id);
CREATE INDEX idx_b2b_leads_status_stage ON public.b2b_leads(status, stage);
CREATE INDEX idx_pipeline_items_room_status ON public.pipeline_items(room_id, status);
CREATE INDEX idx_activity_logs_created_at ON public.activity_logs(created_at DESC);

-- Auto-update updated_at timestamp helper
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE TRIGGER trg_agents_updated_at
  BEFORE UPDATE ON public.agents
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Row Level Security (permissive policies for dashboard telemetry + service role)
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.b2b_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read/write on rooms" ON public.rooms FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write on agents" ON public.agents FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write on b2b_leads" ON public.b2b_leads FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write on pipeline_items" ON public.pipeline_items FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow public read/write on activity_logs" ON public.activity_logs FOR ALL USING (true) WITH CHECK (true);

-- Data API grants. RLS policies do not grant table access by themselves.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.rooms,
  public.agents,
  public.b2b_leads,
  public.pipeline_items,
  public.activity_logs
TO anon, authenticated, service_role;

-- Enable Supabase Realtime on ALL 5 tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agents;
ALTER PUBLICATION supabase_realtime ADD TABLE public.b2b_leads;
ALTER PUBLICATION supabase_realtime ADD TABLE public.pipeline_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;

-- ============================================================================
-- REALISTIC INITIAL SEED DATA
-- ============================================================================

INSERT INTO public.rooms (id, slug, name, total_revenue, active_workflows, status) VALUES
  ('11111111-1111-4111-8111-111111111101', 'ultron-core', 'ULTRON CORE', 0, 4, 'online'),
  ('11111111-1111-4111-8111-111111111102', 'baysight-b2b', 'BAYSIGHT B2B BAY', 8447, 5, 'busy'),
  ('11111111-1111-4111-8111-111111111103', 'etsy-commerce', 'ETSY COMMERCE BAY', 1420, 3, 'online'),
  ('11111111-1111-4111-8111-111111111104', 'viral-clips', 'VIRAL CLIP FACTORY', 890, 2, 'online');

INSERT INTO public.agents (name, role, room_id, state, current_task, x_pos, y_pos) VALUES
  -- ULTRON CORE
  ('ULTRON-PRIME', 'Master Orchestrator', '11111111-1111-4111-8111-111111111101', 'working', 'Allocating compute to BaySight B2B outbound pipeline', 600, 145),
  -- BAYSIGHT B2B BAY (3 workstations)
  ('LEAD-SCOUT', 'Prospect Recon Unit', '11111111-1111-4111-8111-111111111102', 'working', 'Scanning SoCal cosmetics & candle SKU warehouses', 175, 295),
  ('PITCH-BOT', 'BaySight Copy Architect', '11111111-1111-4111-8111-111111111102', 'awaiting_approval', '3 custom 3D warehouse pitches awaiting human sign-off', 295, 295),
  ('DISPATCH-01', 'Resend Outbound Relay', '11111111-1111-4111-8111-111111111102', 'idle', 'Monitoring reply webhooks & demo calendar', 415, 295),
  -- ETSY COMMERCE BAY (3 workstations)
  ('TREND-RADAR', 'Niche Demand Scanner', '11111111-1111-4111-8111-111111111103', 'working', 'Reading Sunday & Stem demand across pets, matcha, and pilates', 175, 590),
  ('DESIGN-FORGE', 'Vector Graphics Synth', '11111111-1111-4111-8111-111111111103', 'awaiting_approval', '2 Sunday & Stem artworks queued for approval', 295, 590),
  ('PRINT-SYNC', 'Printify API Publisher', '11111111-1111-4111-8111-111111111103', 'idle', 'Margin guardrail armed at the 45% contribution target', 415, 590),
  -- VIRAL CLIP FACTORY
  ('HOOK-MINER', 'Retention Scorer', '11111111-1111-4111-8111-111111111104', 'working', 'Scoring warehouse automation & founder story hooks', 855, 420),
  ('CLIP-CUTTER', 'Short-Form Script Synth', '11111111-1111-4111-8111-111111111104', 'awaiting_approval', '2 high-retention vertical scripts queued', 985, 420);

INSERT INTO public.b2b_leads (
  company_name, contact_name, contact_role, contact_email, industry, location,
  pain_point, email_subject, email_body, deal_type, deal_value, stage, status
) VALUES
  (
    'Solstice Botanicals & Candle Co.',
    ' Elena Vance',
    'Director of Operations',
    'evance@solsticebotanicals.example.com',
    'Cosmetics & Fragrance Manufacturing',
    'Vernon, CA',
    'Managing 1,400+ seasonal fragrance oils, jars, and packaging components across chaotic multi-rack pallet bays with stale Google Sheets.',
    '3D map of Solstice''s Vernon racks (without moving a box)',
    E'Hi Elena,\n\nSaw Solstice''s rapid seasonal SKU expansion out of Vernon—when fragrance oils, glass vessels, and packaging BOMs share chaotic pallet racks, ops teams lose hours hunting misplaced lots.\n\nWe built BaySight ("3D Warehouse Visibility Without Moving a Single Box"): a custom-mapped interactive 3D twin of your exact racks and storage rooms with instant chaotic-slotting search, live Google Sheets/ERP sync, and an isolated Solstice login.\n\nOpen to a 5-minute live walkthrough of a sample cosmetics warehouse map this week?\n\nBest,\nBaySight Ops Team',
    'monthly',
    399,
    'Queued',
    'needs_approval'
  ),
  (
    'Pacific Crest 3PL Logistics',
    'Marcus Thorne',
    'VP of Warehouse Operations',
    'mthorne@pacificcrest3pl.example.com',
    '3PL Fulfillment & Cold Chain',
    'Ontario, CA',
    'High temp-staff turnover causing slow pick walks and blind spots across 85,000 sq ft of mixed client bays.',
    'Instant 3D bay lookup for Pacific Crest pickers',
    E'Hi Marcus,\n\nRunning multi-client fulfillment in the Inland Empire usually means new floor staff spend half their shift asking leads which rack holds a client''s overflow pallets.\n\nBaySight turns your existing spreadsheet/WMS exports into a custom 3D interactive map of Pacific Crest''s bays—search any SKU, lot, or BOM label and watch the exact rack slot light up in 3D without re-slotting a single pallet.\n\nCan I show you a 5-minute live BaySight demo tailored to a 3PL floorplan?\n\nBest,\nBaySight Ops Team',
    'one_time',
    4500,
    'Queued',
    'needs_approval'
  ),
  (
    'AeroMach Precision Assemblies',
    'David K. Sato',
    'Materials & Inventory Manager',
    'dsato@aeromachprecision.example.com',
    'Aerospace Component Sub-Assembly',
    'Torrance, CA',
    'Hardware kitting delays when anodized fasteners and sub-BOM bins shift between inspection cages and main racking.',
    'Visual 3D BOM & cage tracker for AeroMach Torrance',
    E'Hi David,\n\nTracking sub-assembly BOM kits between receiving, QA cages, and main racking in spreadsheets gets painful fast right before an audit.\n\nBaySight maps your exact storage rooms and racks in interactive 3D ("3D Warehouse Visibility Without Moving a Single Box")—complete with BOM search, live ERP/CSV sync, and isolated company credentials.\n\nWorth a quick 5-minute live BaySight demo on Tuesday or Thursday?\n\nBest,\nBaySight Ops Team',
    'one_time',
    3800,
    'Queued',
    'needs_approval'
  ),
  (
    'Lumina Glow Skincare Labs',
    'Hannah Cho',
    'Head of Supply Chain',
    'hcho@luminaglowlabs.example.com',
    'Contract Cosmetics Manufacturing',
    'Chatsworth, CA',
    'Tracking bulk raw actives and private-label bottle components across two adjacent warehouse units.',
    'Lumina Chatsworth Unit A + B in 1 interactive 3D view',
    E'Hi Hannah,\n\nQuick follow-up with the interactive 3D BaySight preview for Lumina''s two Chatsworth units. Ready whenever you want to hop on our 5-minute walkthrough.',
    'monthly',
    449,
    'Demo Booked',
    'approved'
  ),
  (
    'Harborline Beverage Co-Packers',
    'Trevor Morales',
    'Plant & Warehouse Lead',
    'tmorales@harborlinebev.example.com',
    'Beverage Packaging & Co-Packing',
    'Long Beach, CA',
    'Can ends, shrink sleeves, and flavor extracts scattered across 220 chaotic floor and rack locations.',
    'BaySight 3D Warehouse Proposal // Harborline Long Beach',
    E'Hi Trevor,\n\nSent over the custom build scope + monthly sync option after yesterday''s walkthrough.',
    'one_time',
    3500,
    'Closed Won: One-Time',
    'approved'
  ),
  (
    'Sierra Artisan Candle Works',
    'Claire Bennett',
    'COO',
    'cbennett@sierracandleworks.example.com',
    'Home Fragrance & Candle Manufacturing',
    'Pasadena, CA',
    'Wax pallets, wick spools, and 600 vessel SKUs tracked manually on clipboards.',
    'Welcome to BaySight // Live 3D Rack Sync Active',
    E'Hi Claire,\n\nYour isolated BaySight 3D workspace is live and syncing with your master inventory sheet.',
    'monthly',
    499,
    'Closed Won: Monthly',
    'approved'
  );

INSERT INTO public.pipeline_items (room_id, niche, title, description, seo_tags, image_url, external_id, status, metadata) VALUES
  (
    '11111111-1111-4111-8111-111111111103',
    'Sunday & Stem',
    'My Dog Is My Plus One. Comfort Colors Dog Mom Tee',
    'Garment-dyed Comfort Colors 1717 tee for the woman whose plus-one already has a leash and a favorite café chair. Espresso continuous-line dog on warm cream, vintage serif, nothing extra.',
    ARRAY['dog mom shirt', 'comfort colors dog tee', 'plus one dog shirt', 'minimalist dog lover gift', 'sunday and stem tee'],
    '',
    NULL,
    'needs_approval',
    '{"price": 42, "margin": 21.51, "maxCostCeiling": 20.49, "contribution": 0.5121, "blueprint": "Garment-Dyed Tee (Comfort Colors 1717)", "accent": "#3D302B", "productId": "garment-dyed-tee", "slogan": "My Dog Is My Plus One.", "motif": "dog-chair"}'::jsonb
  ),
  (
    '11111111-1111-4111-8111-111111111104',
    'Warehouse Tech & Ops Tok',
    'POV: Your warehouse manager replaces 14 messy Excel tabs with a live 3D map',
    '0-3s Hook: Split-screen chaotic pallet aisle vs glowing 3D BaySight rack lookup. 3-18s: Typing SKU-4092 and watching Rack B-04 pulse cyan in 3D. CTA: Comment MAP for live sandbox.',
    ARRAY['warehousetok', 'supplychain', '3dwarehouse', 'operationsmanagement', 'b2bsaas'],
    '',
    NULL,
    'needs_approval',
    '{"hookScore": 94, "platform": "TikTok / Reels / Shorts", "estViews": "45K - 120K", "affiliateOffer": "BaySight 5-Min Demo Funnel", "durationSec": 30, "preset": "baysight", "hook_style": "POV / Relatable", "target_length": "30s Punchy", "topic": "3-second warehouse hack", "hook": "POV: fourteen Excel tabs just became one glowing rack", "alt_hooks": ["Your warehouse is not out of space, you cannot see rack B-4", "I found a lost pallet in four seconds without moving a box", "Stop alphabetizing a warehouse that changes every hour"], "on_screen_text": "14 Excel tabs. One live 3D map.", "visual_first_frame": "Split screen: frantic aisle search on the left, a dark rack pulsing cyan on the right.", "script": "POV: fourteen Excel tabs just became one glowing rack.\n[CUT] Split screen, frantic aisle versus a dark rack pulsing cyan.\n[CUT] Type the SKU. Do not walk the aisle.\n[CUT] Rack C-12 lights up. The pallet never moved.\n[CUT] Comment MAP for the five-minute walkthrough.", "broll_prompts": ["Handheld walk down a cluttered pallet aisle, then a hard cut.", "Screen capture: search a SKU and a 3D rack bay pulses cyan.", "Close-up of a pallet label, then the matching bay lighting up."], "caption": "Fourteen spreadsheet tabs. One live 3D map. Comment MAP for the walkthrough.", "hashtags": ["#warehousetok", "#supplychain", "#3dwarehouse", "#operationsmanagement", "#b2bsaas"], "production_stage": null}'::jsonb
  );

INSERT INTO public.activity_logs (room_id, agent_name, level, message) VALUES
  ('11111111-1111-4111-8111-111111111101', 'ULTRON-PRIME', 'system', 'ULTRON-OS kernel v4.9 online. All 4 autonomous revenue bays synchronized.'),
  ('11111111-1111-4111-8111-111111111102', 'LEAD-SCOUT', 'info', 'Found 3 high-SKU SoCal manufacturers & 3PL warehouses with chaotic slotting pain points.'),
  ('11111111-1111-4111-8111-111111111102', 'PITCH-BOT', 'success', 'Drafted personalized BaySight 3D walkthrough emails for Solstice Botanicals, Pacific Crest 3PL & AeroMach.'),
  ('11111111-1111-4111-8111-111111111103', 'DESIGN-FORGE', 'info', 'Queued Sunday & Stem tee "My Dog Is My Plus One." at $42 (cost ceiling $20.49).'),
  ('11111111-1111-4111-8111-111111111104', 'HOOK-MINER', 'success', 'Scored viral clip hook [94/100]: "POV: Replacing 14 Excel tabs with a 3D warehouse map".');

-- Existing projects: run this block once. It does not drop data.
ALTER TABLE public.b2b_leads ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;
ALTER TABLE public.b2b_leads DROP CONSTRAINT IF EXISTS b2b_leads_status_check;
ALTER TABLE public.b2b_leads
  ADD CONSTRAINT b2b_leads_status_check
  CHECK (status IN ('needs_approval', 'approved', 'rejected', 'queued', 'sending', 'sent', 'failed'));
ALTER TABLE public.pipeline_items DROP CONSTRAINT IF EXISTS pipeline_items_status_check;
ALTER TABLE public.pipeline_items
  ADD CONSTRAINT pipeline_items_status_check
  CHECK (status IN ('needs_approval', 'published', 'rejected', 'pushed'));
