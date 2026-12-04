import { createClient, SupabaseClient } from '@supabase/supabase-js';

function isValidEnvValue(val: string | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (
    trimmed.includes('your-project-id') ||
    trimmed.includes('your-supabase') ||
    trimmed.includes('your-openai')
  ) {
    return false;
  }
  return true;
}

let browserSupabase: SupabaseClient | null = null;

export function getBrowserSupabase(): SupabaseClient | null {
  if (
    !isValidEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    !isValidEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    return null;
  }
  if (!browserSupabase) {
    browserSupabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
  }
  return browserSupabase;
}
