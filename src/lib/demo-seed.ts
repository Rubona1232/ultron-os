import {
  ActivityLog,
  Agent,
  B2BLead,
  PipelineItem,
  Room,
  ROOM_IDS,
} from '@/types/ultron';
import { createViralClipSvg } from '@/lib/svg-forge';
import { buildDemoViralBatch, type ViralGenerateRequest } from '@/lib/viral';
import {
  SUNDAY_STEM_DROP_ONE,
  buildSundayStemItem,
  createSundayStemForge,
} from '@/lib/sunday-stem';

const SEED_BASE_MS = 1795640400000; // Deterministic SSR-safe seed epoch
const SEED_BASE_ISO = '2026-11-25T21:00:00.000Z';

export function createInitialRooms(): Room[] {
  const now = SEED_BASE_ISO;
  return [
    {
      id: ROOM_IDS['ultron-core'],
      slug: 'ultron-core',
      name: 'ULTRON CORE',
      total_revenue: 0,
      active_workflows: 4,
      status: 'online',
      updated_at: now,
    },
    {
      id: ROOM_IDS['baysight-b2b'],
      slug: 'baysight-b2b',
      name: 'BAYSIGHT B2B BAY',
      total_revenue: 8447,
      active_workflows: 5,
      status: 'busy',
      updated_at: now,
    },
    {
      id: ROOM_IDS['etsy-commerce'],
      slug: 'etsy-commerce',
      name: 'ETSY COMMERCE BAY',
      total_revenue: 1420,
      active_workflows: 3,
      status: 'online',
      updated_at: now,
    },
    {
      id: ROOM_IDS['viral-clips'],
      slug: 'viral-clips',
      name: 'VIRAL CLIP FACTORY',
      total_revenue: 890,
      active_workflows: 2,
      status: 'online',
      updated_at: now,
    },
  ];
}

export function createInitialAgents(): Agent[] {
  const now = SEED_BASE_ISO;
  return [
    {
      id: 'agent-ultron-prime',
      name: 'ULTRON-PRIME',
      role: 'Master Orchestrator',
      room_id: ROOM_IDS['ultron-core'],
      state: 'working',
      current_task: 'Routing compute to BaySight B2B outbound pipeline',
      x_pos: 600,
      y_pos: 145,
      updated_at: now,
    },
    // BAYSIGHT B2B BAY (3 workstations)
    {
      id: 'agent-lead-scout',
      name: 'LEAD-SCOUT',
      role: 'Prospect Recon Unit',
      room_id: ROOM_IDS['baysight-b2b'],
      state: 'working',
      current_task: 'Scanning high-SKU manufacturers & 3PL warehouses',
      x_pos: 160,
      y_pos: 295,
      updated_at: now,
    },
    {
      id: 'agent-pitch-bot',
      name: 'PITCH-BOT',
      role: 'BaySight Copy Architect',
      room_id: ROOM_IDS['baysight-b2b'],
      state: 'awaiting_approval',
      current_task: '3 BaySight 3D walkthrough pitches awaiting approval',
      x_pos: 285,
      y_pos: 295,
      updated_at: now,
    },
    {
      id: 'agent-dispatch-01',
      name: 'DISPATCH-01',
      role: 'Resend Outbound Relay',
      room_id: ROOM_IDS['baysight-b2b'],
      state: 'idle',
      current_task: 'Monitoring Resend delivery & demo calendar slots',
      x_pos: 410,
      y_pos: 295,
      updated_at: now,
    },
    // ETSY COMMERCE BAY (3 workstations)
    {
      id: 'agent-trend-radar',
      name: 'TREND-RADAR',
      role: 'Niche Demand Scanner',
      room_id: ROOM_IDS['etsy-commerce'],
      state: 'working',
      current_task: 'Reading Sunday & Stem demand across pets, matcha, and pilates',
      x_pos: 160,
      y_pos: 590,
      updated_at: now,
    },
    {
      id: 'agent-design-forge',
      name: 'DESIGN-FORGE',
      role: 'Vector Graphics Synth',
      room_id: ROOM_IDS['etsy-commerce'],
      state: 'awaiting_approval',
      current_task: '2 Sunday & Stem artworks queued for approval',
      x_pos: 285,
      y_pos: 590,
      updated_at: now,
    },
    {
      id: 'agent-print-sync',
      name: 'PRINT-SYNC',
      role: 'Printify API Publisher',
      room_id: ROOM_IDS['etsy-commerce'],
      state: 'idle',
      current_task: 'Margin guardrail armed at the 45% contribution target',
      x_pos: 410,
      y_pos: 590,
      updated_at: now,
    },
    // VIRAL CLIP FACTORY (3 workstations)
    {
      id: 'agent-hook-miner',
      name: 'HOOK-MINER',
      role: 'Retention Scorer',
      room_id: ROOM_IDS['viral-clips'],
      state: 'working',
      current_task: 'Scoring supply-chain & warehouse transformation hooks',
      x_pos: 815,
      y_pos: 430,
      updated_at: now,
    },
    {
      id: 'agent-clip-cutter',
      name: 'CLIP-CUTTER',
      role: 'Short-Form Script Synth',
      room_id: ROOM_IDS['viral-clips'],
      state: 'awaiting_approval',
      current_task: '2 vertical clip scripts ready for release review',
      x_pos: 940,
      y_pos: 430,
      updated_at: now,
    },
    {
      id: 'agent-affil-router',
      name: 'AFFIL-ROUTER',
      role: 'CTA & Funnel Injector',
      room_id: ROOM_IDS['viral-clips'],
      state: 'idle',
      current_task: 'Tracking bio-link demo attribution & affiliate clicks',
      x_pos: 1065,
      y_pos: 430,
      updated_at: now,
    },
  ];
}

export function createInitialB2BLeads(): B2BLead[] {
  const now = SEED_BASE_MS;
  return [
    {
      id: 'lead-solstice-01',
      company_name: 'Solstice Botanicals & Candle Co.',
      contact_name: 'Elena Vance',
      contact_role: 'Director of Operations',
      contact_email: '',
      is_verified_contact: false,
      industry: 'Cosmetics & Fragrance Manufacturing',
      location: 'Vernon, CA',
      pain_point:
        '1,400+ seasonal fragrance oils, vessels, and packaging BOMs stored in chaotic multi-rack pallet bays tracked on stale spreadsheets.',
      email_subject: "3D map of Solstice's Vernon racks (without moving a box)",
      email_body: `Hi Elena,

Saw Solstice's rapid seasonal SKU expansion out of Vernon—when fragrance oils, glass vessels, and packaging BOMs share chaotic pallet racks, ops teams lose hours hunting misplaced lots.

We built BaySight ("3D Warehouse Visibility Without Moving a Single Box"): a custom-mapped interactive 3D twin of your exact racks and storage rooms with instant chaotic-slotting search, live Google Sheets/ERP sync, and an isolated Solstice login.

Whether you prefer a simple Monthly Subscription ($299/mo) or a One-Time Custom Build, we map your floorplan in days. Open to a 5-minute live BaySight demo this week?

Best,
BaySight Ops Team`,
      deal_type: 'monthly',
      deal_value: 399,
      stage: 'Queued',
      status: 'needs_approval',
      created_at: new Date(now - 1000 * 60 * 18).toISOString(),
    },
    {
      id: 'lead-pacific-02',
      company_name: 'Pacific Crest 3PL Logistics',
      contact_name: 'Marcus Thorne',
      contact_role: 'VP of Warehouse Operations',
      contact_email: '',
      is_verified_contact: false,
      industry: '3PL Fulfillment & Cold Chain',
      location: 'Ontario, CA',
      pain_point:
        'High seasonal temp-picker turnover causing 22-minute average pallet lookups across 85,000 sq ft of mixed client overflow bays.',
      email_subject: 'Instant 3D bay lookup for Pacific Crest pickers',
      email_body: `Hi Marcus,

Running multi-client fulfillment in Ontario usually means temp floor staff spend half their shift asking leads which rack holds a client's overflow pallets.

BaySight gives you "3D Warehouse Visibility Without Moving a Single Box"—we turn your existing WMS/spreadsheet exports into a custom 3D interactive map of Pacific Crest's exact bays. Type any SKU, lot, or client label and watch the exact rack slot light up in 3D, with isolated company logins for your team.

Can I show you a 5-minute live BaySight demo tailored to a 3PL warehouse?

Best,
BaySight Ops Team`,
      deal_type: 'one_time',
      deal_value: 4500,
      stage: 'Queued',
      status: 'needs_approval',
      created_at: new Date(now - 1000 * 60 * 12).toISOString(),
    },
    {
      id: 'lead-aeromach-03',
      company_name: 'AeroMach Precision Assemblies',
      contact_name: 'David K. Sato',
      contact_role: 'Materials & Inventory Manager',
      contact_email: '',
      is_verified_contact: false,
      industry: 'Aerospace Component Sub-Assembly',
      location: 'Torrance, CA',
      pain_point:
        'Sub-assembly kitting delays when anodized fasteners and BOM bins shift between QA cages and main racking prior to AS9100 audits.',
      email_subject: 'Visual 3D BOM & cage tracker for AeroMach Torrance',
      email_body: `Hi David,

Tracking sub-assembly BOM kits between receiving, QA inspection cages, and main racking in Excel gets painful right before an audit.

BaySight maps your exact storage rooms and racks in interactive 3D ("3D Warehouse Visibility Without Moving a Single Box")—complete with instant BOM/label search, live CSV/ERP sync, and isolated AeroMach credentials ($3,800 one-time build or $349/mo managed).

Worth a quick 5-minute live BaySight demo on Tuesday or Thursday?

Best,
BaySight Ops Team`,
      deal_type: 'one_time',
      deal_value: 3800,
      stage: 'Queued',
      status: 'needs_approval',
      created_at: new Date(now - 1000 * 60 * 6).toISOString(),
    },
    // Existing Approved CRM Leads
    {
      id: 'lead-lumina-04',
      company_name: 'Lumina Glow Skincare Labs',
      contact_name: 'Hannah Cho',
      contact_role: 'Head of Supply Chain',
      contact_email: 'hcho@luminaglowlabs.example.com',
      industry: 'Contract Cosmetics Manufacturing',
      location: 'Chatsworth, CA',
      pain_point:
        'Bulk actives, pumps, and private-label jars split across two adjacent Chatsworth buildings with zero visual slot map.',
      email_subject: 'Lumina Chatsworth Unit A + B in 1 interactive 3D view',
      email_body:
        'Hi Hannah, excited for Thursday! Sending over our 5-minute BaySight sandbox preview link ahead of our live walkthrough.',
      deal_type: 'monthly',
      deal_value: 449,
      stage: 'Demo Booked',
      status: 'approved',
      created_at: new Date(now - 1000 * 60 * 140).toISOString(),
    },
    {
      id: 'lead-westcoast-05',
      company_name: 'WestCoast Nutra & Botanicals',
      contact_name: 'Ryan Alverez',
      contact_role: 'Director of Fulfillment',
      contact_email: 'ralverez@wcnutra.example.com',
      industry: 'Nutraceutical Packaging',
      location: 'Irvine, CA',
      pain_point:
        'Lot-expiry quarantine pallets mixed into general storage racks across 180 bays.',
      email_subject: 'BaySight Custom 3D Build Scope // WestCoast Nutra',
      email_body:
        'Hi Ryan, attached the $3,950 One-Time Custom Build proposal for mapping all 180 Irvine bays with live Google Sheets lot sync.',
      deal_type: 'one_time',
      deal_value: 3950,
      stage: 'Proposal Sent',
      status: 'approved',
      created_at: new Date(now - 1000 * 60 * 280).toISOString(),
    },
    {
      id: 'lead-harborline-06',
      company_name: 'Harborline Beverage Co-Packers',
      contact_name: 'Trevor Morales',
      contact_role: 'Plant & Warehouse Lead',
      contact_email: 'tmorales@harborlinebev.example.com',
      industry: 'Beverage Packaging & Co-Packing',
      location: 'Long Beach, CA',
      pain_point:
        'Can ends, shrink sleeves, and flavor extracts scattered across 220 chaotic floor and rack locations.',
      email_subject: 'BaySight 3D Warehouse Live // Harborline Long Beach',
      email_body:
        'Hi Trevor, Harborline custom 3D warehouse build ($4,250) signed and deployed with isolated team login.',
      deal_type: 'one_time',
      deal_value: 4250,
      stage: 'Closed Won: One-Time',
      status: 'approved',
      created_at: new Date(now - 1000 * 60 * 600).toISOString(),
    },
    {
      id: 'lead-sierra-07',
      company_name: 'Sierra Artisan Candle Works',
      contact_name: 'Claire Bennett',
      contact_role: 'COO',
      contact_email: 'cbennett@sierracandleworks.example.com',
      industry: 'Home Fragrance & Candle Manufacturing',
      location: 'Pasadena, CA',
      pain_point:
        'Soy wax pallets, wick spools, and 600 vessel SKUs previously tracked manually on clipboards.',
      email_subject: 'Welcome to BaySight // Monthly 3D Sync Active',
      email_body:
        'Hi Claire, your $499/mo BaySight 3D workspace is synced live with your master inventory sheet.',
      deal_type: 'monthly',
      deal_value: 499,
      stage: 'Closed Won: Monthly',
      status: 'approved',
      created_at: new Date(now - 1000 * 60 * 900).toISOString(),
    },
    {
      id: 'lead-apex-08',
      company_name: 'Apex Industrial Fasteners',
      contact_name: 'Nolan Greer',
      contact_role: 'Warehouse Operations Manager',
      contact_email: 'ngreer@apexfasteners.example.com',
      industry: 'Industrial MRO Distribution',
      location: 'Anaheim, CA',
      pain_point:
        '9,000 bin labels across mezzanine shelving where veteran pickers hold tribal knowledge.',
      email_subject: '3D Mezzanine Bin Search for Apex Anaheim',
      email_body:
        'Hi Nolan, sent our initial note on mapping Apex’s mezzanine bins in interactive 3D without re-labeling racks.',
      deal_type: 'monthly',
      deal_value: 349,
      stage: 'Contacted',
      status: 'approved',
      created_at: new Date(now - 1000 * 60 * 400).toISOString(),
    },
  ];
}

export function createInitialPipelineItems(): PipelineItem[] {
  const now = SEED_BASE_MS;
  return [
    buildSundayStemItem(SUNDAY_STEM_DROP_ONE[0], {
      id: 'etsy-stem-tee-01',
      createdAt: new Date(now - 1000 * 60 * 25).toISOString(),
    }),
    buildSundayStemItem(SUNDAY_STEM_DROP_ONE[1], {
      id: 'etsy-stem-crew-02',
      createdAt: new Date(now - 1000 * 60 * 14).toISOString(),
    }),
    {
      id: 'viral-clip-01',
      room_id: ROOM_IDS['viral-clips'],
      niche: 'Warehouse Ops & B2B SaaS Behind-The-Scenes',
      title: 'POV: Replacing 14 messy warehouse Excel tabs with a live 3D map',
      description:
        '[0-3s HOOK] Split-screen frantic pallet search vs glowing 3D BaySight rack pulse. [3-18s BODY] Type "LAVENDER-OIL-LOT4" -> Rack C-12 illuminates in cyan 3D without moving a single box. [18-24s CTA] "Comment BAYSIGHT for the 5-min interactive sandbox."',
      seo_tags: [
        '#warehousetok',
        '#supplychain',
        '#3dwarehouse',
        '#operationsmanager',
        '#smallbusinessops',
      ],
      image_url: createViralClipSvg('14 EXCEL TABS -> 1 LIVE 3D MAP', 95, '#ffb000'),
      external_id: null,
      status: 'needs_approval',
      metadata: {
        hookScore: 95,
        platform: 'TikTok / IG Reels / YT Shorts',
        estViews: '55K – 140K',
        affiliateOffer: 'BaySight Inbound Demo Link (+$399/mo MRR)',
        durationSec: 24,
        preset: 'baysight',
        hook_style: 'POV / Relatable',
        target_length: '30s Punchy',
        topic: 'Warehouse Ops & B2B SaaS Behind-The-Scenes',
        hook: 'POV: fourteen Excel tabs just became one glowing rack',
        alt_hooks: [
          'Your warehouse is not out of space, you cannot see rack B-4',
          'I found a lost pallet in four seconds without moving a box',
          'Stop alphabetizing a warehouse that changes every hour',
        ],
        on_screen_text: '14 Excel tabs. One live 3D map.',
        visual_first_frame:
          'Split screen: frantic pallet search on the left, a cyan 3D rack pulse on the right.',
        script:
          'POV: fourteen Excel tabs just became one glowing rack.\n[CUT] Split screen, frantic pallet search versus a glowing 3D rack.\n[CUT] Type LAVENDER-OIL-LOT4. Do not walk the aisle.\n[CUT] Rack C-12 lights up. The pallet never moved.\n[CUT] Comment BAYSIGHT for the five-minute sandbox.',
        broll_prompts: [
          'Handheld walk through a cluttered pallet aisle, then a hard cut.',
          'Screen capture: type a lot code and watch rack C-12 pulse cyan.',
          'Close-up of the lot label, then the matching bay lighting up.',
        ],
        caption:
          'Fourteen spreadsheet tabs. One live 3D map. Comment BAYSIGHT for the sandbox.',
        hashtags: [
          '#warehousetok',
          '#supplychain',
          '#3dwarehouse',
          '#operationsmanager',
          '#smallbusinessops',
        ],
        production_stage: null,
      },
      created_at: new Date(now - 1000 * 60 * 19).toISOString(),
    },
    {
      id: 'viral-clip-02',
      room_id: ROOM_IDS['viral-clips'],
      niche: '3PL & E-Commerce Fulfillment Hacks',
      title: 'Why Amazon uses "Chaotic Slotting" (and how 20-person warehouses copy it)',
      description:
        '[0-3s HOOK] "Stop organizing your warehouse alphabetically—it is costing you 3 hours a day." [3-22s BODY] Breakdown of chaotic slotting + visual 3D BOM lookup so any temp worker finds any box in 6 seconds. [22-28s CTA] Bio link to interactive 3D warehouse tour + zebra scanner affiliate kit.',
      seo_tags: [
        '#3pl',
        '#fulfillment',
        '#ecommercewarehouse',
        '#inventorymanagement',
        '#logistics',
      ],
      image_url: createViralClipSvg('CHAOTIC SLOTTING EXPLAINED IN 28S', 91, '#ffb000'),
      external_id: null,
      status: 'needs_approval',
      metadata: {
        hookScore: 91,
        platform: 'YouTube Shorts / TikTok',
        estViews: '38K – 95K',
        affiliateOffer: 'BaySight Demo + Barcode Hardware Kit ($48 CPA)',
        durationSec: 28,
        preset: 'baysight',
        hook_style: 'Contrarian',
        target_length: '30s Punchy',
        topic: '3PL & E-Commerce Fulfillment Hacks',
        hook: 'Stop organizing your warehouse alphabetically right now',
        alt_hooks: [
          'Alphabetical aisles are costing you three hours a day',
          'If only one person knows lot 88, you are stuck',
          'Chaotic slotting sounds messy until the search takes six seconds',
        ],
        on_screen_text: 'Alphabetical aisles are slowing every pick.',
        visual_first_frame:
          'Clipboard in the foreground, a chaotic pallet bay behind it, text already on screen.',
        script:
          'Stop organizing your warehouse alphabetically right now.\n[CUT] Clipboard up, chaotic pallet bay behind it.\n[CUT] If only one person knows where lot 88 is, you have a single point of failure.\n[CUT] Search the label. The 3D bay lights up in six seconds.\n[CUT] Bio link for the tour and the scanner kit.',
        broll_prompts: [
          'Hold a clipboard in front of an unlabeled overflow bay.',
          'Side-by-side spreadsheet row and the matching 3D storage bay lighting up.',
          'Temp worker finds a box from a phone search, no veteran picker in frame.',
        ],
        caption:
          'Alphabetical warehouses feel organized and still hide the box. Comment MAP for the 3D tour.',
        hashtags: [
          '#3pl',
          '#fulfillment',
          '#ecommercewarehouse',
          '#inventorymanagement',
          '#logistics',
        ],
        production_stage: null,
      },
      created_at: new Date(now - 1000 * 60 * 9).toISOString(),
    },
  ];
}

export function createInitialLogs(): ActivityLog[] {
  const now = SEED_BASE_MS;
  return [
    {
      id: 'log-1',
      room_id: ROOM_IDS['ultron-core'],
      agent_name: 'ULTRON-PRIME',
      level: 'system',
      message: 'ULTRON-OS v4.9 autonomous kernel booted. All 4 factory bays linked.',
      created_at: new Date(now - 1000 * 75).toISOString(),
    },
    {
      id: 'log-2',
      room_id: ROOM_IDS['baysight-b2b'],
      agent_name: 'LEAD-SCOUT',
      level: 'info',
      message:
        'Found 5 cosmetics & candle manufacturers in Southern California with multi-rack SKU sprawl.',
      created_at: new Date(now - 1000 * 58).toISOString(),
    },
    {
      id: 'log-3',
      room_id: ROOM_IDS['baysight-b2b'],
      agent_name: 'PITCH-BOT',
      level: 'success',
      message:
        'Drafted BaySight 3D walkthrough email for Ops Director at Solstice Botanicals ($399/mo tier).',
      created_at: new Date(now - 1000 * 41).toISOString(),
    },
    {
      id: 'log-4',
      room_id: ROOM_IDS['etsy-commerce'],
      agent_name: 'DESIGN-FORGE',
      level: 'info',
      message:
        'Queued Sunday & Stem tee "My Dog Is My Plus One." at $42 (cost ceiling $20.49).',
      created_at: new Date(now - 1000 * 26).toISOString(),
    },
    {
      id: 'log-5',
      room_id: ROOM_IDS['viral-clips'],
      agent_name: 'HOOK-MINER',
      level: 'success',
      message:
        'Scored viral short [95/100]: "POV: Replacing 14 messy warehouse Excel tabs with a live 3D map".',
      created_at: new Date(now - 1000 * 11).toISOString(),
    },
  ];
}

const DEMO_PROSPECT_TEMPLATES = [
  {
    companySuffix: 'Artisan Fragrances & Apothecary',
    contactName: ' Lauren Park',
    role: 'VP of Operations',
    emailPrefix: 'lpark',
    pain: 'Over 950 glass bottle SKUs, essential oil drums, and seasonal gift-box BOMs spread across unlabeled overflow racks.',
    dealType: 'monthly' as const,
    dealValue: 399,
  },
  {
    companySuffix: 'Precision Fulfillment & Kitting',
    contactName: 'Carlos Mendez',
    role: 'Warehouse Director',
    emailPrefix: 'cmendez',
    pain: 'Chaotic client pallet slotting across 60,000 sq ft causing slow onboarding for new forklift operators and pickers.',
    dealType: 'one_time' as const,
    dealValue: 4200,
  },
  {
    companySuffix: 'Craft Roasters & Cold Brew Co.',
    contactName: 'Megan Callahan',
    role: 'Supply Chain & Inventory Lead',
    emailPrefix: 'mcallahan',
    pain: 'Green bean lots, printed can pallets, and packaging cartons tracked manually in disconnected spreadsheets.',
    dealType: 'monthly' as const,
    dealValue: 299,
  },
];

export function generateDemoB2BBatch(
  targetIndustry: string,
  location: string
): B2BLead[] {
  const cleanIndustry = targetIndustry.trim() || 'Cosmetics & 3PL Warehouses';
  const cleanLocation = location.trim() || 'Southern California';
  const prefixes = ['SunCoast', 'Veridian', 'Ironwood', 'Monarch', 'Caliber', 'Redline'];
  const stamp = Date.now();

  return DEMO_PROSPECT_TEMPLATES.map((tpl, idx) => {
    const brand = `${prefixes[(stamp + idx * 2) % prefixes.length]} ${tpl.companySuffix}`;
    const pricingPitch =
      tpl.dealType === 'monthly'
        ? `a turnkey Monthly Subscription ($${tpl.dealValue}/mo)`
        : `a One-Time Custom Build ($${tpl.dealValue.toLocaleString()})`;

    return {
      id: `demo-lead-${stamp}-${idx}`,
      company_name: brand,
      contact_name: tpl.contactName.trim(),
      contact_role: tpl.role,
      contact_email: '',
      is_verified_contact: false,
      industry: cleanIndustry,
      location: cleanLocation,
      pain_point: `${tpl.pain} (${cleanIndustry} in ${cleanLocation}).`,
      email_subject: `3D rack visibility for ${brand.split(' ')[0]} (without moving a box)`,
      email_body: `Hi ${tpl.contactName.trim().split(' ')[0]},

Noticed your ${cleanIndustry.toLowerCase()} operations in ${cleanLocation}—when fast-moving SKUs, raw materials, and packaging BOMs share chaotic racks, ops teams burn hours hunting down pallets.

We built BaySight ("3D Warehouse Visibility Without Moving a Single Box"): a custom-mapped 3D interactive model of your exact warehouse and storage rooms with chaotic-slotting search, live spreadsheet/ERP sync, and an isolated company login—available as ${pricingPitch}.

Open to a quick 5-minute live BaySight demo this week? https://www.bay-sight.com

Ruben — Founder, BaySight`,
      deal_type: tpl.dealType,
      deal_value: tpl.dealValue,
      stage: 'Queued',
      status: 'needs_approval',
      created_at: new Date(stamp + idx * 100).toISOString(),
    };
  });
}

export function generateDemoEtsyBatch(
  niche: string,
  productType?: string
): PipelineItem[] {
  return createSundayStemForge(productType, niche);
}

export function generateDemoViralBatch(
  topic: string,
  options?: Partial<Pick<ViralGenerateRequest, 'preset' | 'hookStyle' | 'targetLength'>>
): PipelineItem[] {
  return buildDemoViralBatch({
    topic,
    preset: options?.preset ?? 'custom',
    hookStyle: options?.hookStyle ?? 'Mix All',
    targetLength: options?.targetLength ?? '30s Punchy',
  });
}
