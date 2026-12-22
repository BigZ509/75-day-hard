import type { SupabaseClient } from "@supabase/supabase-js"
export type PushSettings = { preferences: { enabled: boolean; paused: boolean; quiet_start: string | null; quiet_end: string | null; timezone: string | null }; subscriptions: { id: string; endpoint_hash: string; endpoint_origin: string; active: boolean; created_at: string }[] }
export async function getPushSettings(supabase: SupabaseClient): Promise<PushSettings> {
  const { data, error } = await supabase.rpc("get_push_settings")
  if (error) throw new Error("Push settings could not be loaded")
  return data as PushSettings
}
