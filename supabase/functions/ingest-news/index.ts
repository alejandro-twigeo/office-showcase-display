import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function isFreshNews(date: unknown): boolean {
  if (
    date === null ||
    date === undefined ||
    (typeof date !== "string" && typeof date !== "number" && !(date instanceof Date)) ||
    (typeof date === "string" && date.trim() === "")
  ) {
    return false;
  }

  const timestamp = date instanceof Date ? date.getTime() : new Date(date).getTime();
  if (!Number.isFinite(timestamp)) return false;

  const age = Date.now() - timestamp;
  return age <= THREE_DAYS_MS && age >= -ONE_DAY_MS;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();

    // Accept the exact JSON structure from Google Sheets
    const { run_datetime, items } = body;
    if (!items || !Array.isArray(items)) {
      return new Response(
        JSON.stringify({ error: "items array is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Extract date from run_datetime
    const run_date = run_datetime
      ? new Date(run_datetime).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    const freshItems = items.filter((item) => isFreshNews(item?.date));
    const droppedStale = items.length - freshItems.length;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { error } = await supabase.from("daily_news").upsert(
      { run_date, run_datetime, items: freshItems },
      { onConflict: "run_date" }
    );

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Keep historical news for browsing on the Play page

    return new Response(
      JSON.stringify({ ok: true, run_date, item_count: freshItems.length, dropped_stale: droppedStale }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: (e as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
