import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "GET") return new Response(null, { status: 405, headers: cors });
  const missing = () => new Response(null, { status: 404, headers: cors });
  const path = new URL(req.url).searchParams.get("path") || "";
  if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(png|jpg|webp)$/i.test(path)) return missing();
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return new Response(null, { status: 503, headers: cors });
  try {
    const db = createClient(url, key);
    const { data: org, error } = await db.from("organizations").select("logo_url").eq("id", path.split("/")[0]).maybeSingle();
    if (error || !org?.logo_url) return missing();
    const saved = new URL(org.logo_url);
    if (saved.pathname !== "/functions/v1/business-logo" || saved.searchParams.get("path") !== path) return missing();
    const { data: image, error: downloadError } = await db.storage.from("org-logos").download(path);
    if (downloadError || !image || !["image/png", "image/jpeg", "image/webp"].includes(image.type)) return missing();
    return new Response(image, { headers: { ...cors, "Content-Type": image.type, "Cache-Control": "public, max-age=60", "X-Content-Type-Options": "nosniff" } });
  } catch { return missing(); }
});