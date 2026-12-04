export type RoomSlug =
  | 'ultron-core'
  | 'baysight-b2b'
  | 'etsy-commerce'
  | 'viral-clips';

export type RoomStatus = 'online' | 'paused' | 'busy' | 'alert';

export type AgentState = 'idle' | 'working' | 'awaiting_approval' | 'error';

export type DealType = 'monthly' | 'one_time';

export type LeadStage =
  | 'Queued'
  | 'Contacted'
  | 'Demo Booked'
  | 'Proposal Sent'
  | 'Closed Won: Monthly'
  | 'Closed Won: One-Time';

export type ApprovalStatus =
  | 'needs_approval'
  | 'approved'
  | 'rejected'
  | 'queued'
  | 'sending'
  | 'sent'
  | 'failed';

export type PipelineItemStatus = 'needs_approval' | 'published' | 'rejected' | 'pushed';

export type ViralProductionStage = 'Queued' | 'Filming' | 'Edited' | 'Posted';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'system';

export interface Room {
  id: string;
  slug: RoomSlug;
  name: string;
  total_revenue: number;
  active_workflows: number;
  status: RoomStatus;
  updated_at: string;
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  room_id: string;
  state: AgentState;
  current_task: string;
  x_pos: number;
  y_pos: number;
  updated_at: string;
}

export interface B2BLead {
  id: string;
  company_name: string;
  contact_name: string;
  contact_role: string;
  contact_email: string;
  industry: string;
  location: string;
  pain_point: string;
  email_subject: string;
  email_body: string;
  deal_type: DealType;
  deal_value: number;
  stage: LeadStage;
  status: ApprovalStatus;
  is_verified_contact?: boolean;
  source_url?: string | null;
  email_source?: string | null;
  website_url?: string | null;
  contact_page_url?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface PipelineItemMetadata {
  price?: number;
  margin?: number;
  maxCostCeiling?: number;
  contribution?: number;
  estimatedCost?: number;
  blueprint?: string;
  accent?: string;
  productId?: string;
  slogan?: string;
  motif?:
    | 'dog-chair'
    | 'croissant-reformer'
    | 'books-botanical'
    | 'moon-label'
    | 'iced-drink'
    | 'botanical';
  imagePrompt?: string;
  imageModel?: string;
  imageQuality?: 'low' | 'medium' | 'high';
  imageBackground?: 'transparent' | 'opaque';
  imageSize?: string;
  artStyle?: string;
  artDirection?: string;
  conceptNote?: string;
  hookScore?: number;
  platform?: string;
  estViews?: string;
  affiliateOffer?: string;
  durationSec?: number;
  scriptBeats?: string[];
  topic?: string;
  hook?: string;
  alt_hooks?: string[];
  on_screen_text?: string;
  visual_first_frame?: string;
  script?: string;
  broll_prompts?: string[];
  caption?: string;
  hashtags?: string[];
  hook_style?: string;
  target_length?: string;
  preset?: string;
  production_stage?: ViralProductionStage | null;
  printify_shop_id?: string;
  printify_shop_title?: string;
  printify_product_url?: string;
  printify_blueprint_id?: number;
  printify_print_provider_id?: number;
}

export interface PipelineItem {
  id: string;
  room_id: string;
  niche: string;
  title: string;
  description: string;
  seo_tags: string[];
  image_url: string;
  external_id: string | null;
  status: PipelineItemStatus;
  metadata?: PipelineItemMetadata;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  room_id: string | null;
  agent_name: string;
  level: LogLevel;
  message: string;
  created_at: string;
}

export interface SystemTelemetry {
  mode: 'DEMO' | 'LIVE';
  mrr: number;
  oneTimeRevenue: number;
  ecommerceRevenue: number;
  totalRevenue: number;
  hasSupabase: boolean;
  hasOpenAI: boolean;
  hasResend: boolean;
  hasPrintify: boolean;
}

export const ROOM_IDS: Record<RoomSlug, string> = {
  'ultron-core': '11111111-1111-4111-8111-111111111101',
  'baysight-b2b': '11111111-1111-4111-8111-111111111102',
  'etsy-commerce': '11111111-1111-4111-8111-111111111103',
  'viral-clips': '11111111-1111-4111-8111-111111111104',
};

export const ROOM_ID_TO_SLUG: Record<string, RoomSlug> = {
  '11111111-1111-4111-8111-111111111101': 'ultron-core',
  '11111111-1111-4111-8111-111111111102': 'baysight-b2b',
  '11111111-1111-4111-8111-111111111103': 'etsy-commerce',
  '11111111-1111-4111-8111-111111111104': 'viral-clips',
};
