"use server"

import { refresh } from "next/cache"

import { getUser } from "@/lib/supabase/server"

/** Return the current route in the action response. A failed router.refresh() can instead reload the document. */
export async function refreshCurrentRoute() {
  if (await getUser()) refresh()
}
