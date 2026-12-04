/**
 * Short-form video generation stays off until this is explicitly turned back on.
 * Set NEXT_PUBLIC_VIRAL_BAY_PAUSED=false in the environment to restore it.
 */
export const VIRAL_BAY_PAUSED = process.env.NEXT_PUBLIC_VIRAL_BAY_PAUSED !== 'false';

export const VIRAL_HOLD_LOG = '[AUTOPILOT] Viral Short Videos skipped (ON HOLD INDEFINITELY)';
