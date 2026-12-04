import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getOpenAIApiKey } from '@/lib/openai';
import { getPrintifyApiToken, getPrintifyShopId } from '@/lib/printify';

function isValidEnvValue(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.includes('your-project-id') || trimmed.includes('your-supabase') || trimmed.includes('your-openai')) {
    return false;
  }
  return true;
}

export function hasSupabaseEnv(): boolean {
  return (
    isValidEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    isValidEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );
}

export function hasOpenAIEnv(): boolean {
  return isValidEnvValue(getOpenAIApiKey());
}

export function hasResendEnv(): boolean {
  return isValidEnvValue(process.env.RESEND_API_KEY);
}

export function hasPrintifyEnv(): boolean {
  return isValidEnvValue(getPrintifyApiToken()) && isValidEnvValue(getPrintifyShopId());
}

/**
 * Dual-Mode check:
 * DEMO MODE is automatically active if NEXT_PUBLIC_SUPABASE_URL or OPENAI_API_KEY are missing.
 * LIVE MODE activates when credentials are configured in .env.local.
 */
export function isServerLiveMode(): boolean {
  return hasSupabaseEnv() && hasOpenAIEnv();
}

export { getBrowserSupabase } from '@/lib/supabase-browser';

export function getServerSupabase(): SupabaseClient | null {
  if (!hasSupabaseEnv()) return null;
  const key = isValidEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY)
    ? process.env.SUPABASE_SERVICE_ROLE_KEY!
    : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Service-role client. Bypasses RLS. Required for b2b_leads reads and inserts
 * so a missing anon policy cannot silently return [] or drop the write.
 */
export function getAdminSupabase(): SupabaseClient | null {
  if (!isValidEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL)) return null;
  if (!isValidEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY)) return null;
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
