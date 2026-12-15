import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export function isFreshNews(date: unknown): boolean {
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

/**
 * Google wraps some feed links in https://www.google.com/url?q=<real link>.
 * Unwrap them so we read the article itself, and reject anything that isn't a real http(s) link.
 */
export function resolveArticleUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const host = url.hostname.toLowerCase();
  if (host === "google.com" || host.endsWith(".google.com")) {
    const wrapped = url.searchParams.get("q");
    if (!wrapped) return null;
    try {
      const inner = new URL(wrapped);
      if (inner.protocol !== "http:" && inner.protocol !== "https:") return null;
      return inner.toString();
    } catch {
      return null;
    }
  }

  return url.toString();
}

const PUBLISHED_DATE_PATTERNS = [
  /<meta[^>]+property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*property=["']article:published_time["']/i,
  /<meta[^>]+itemprop=["']datePublished["'][^>]*content=["']([^"']+)["']/i,
  /<meta[^>]+content=["']([^"']+)["'][^>]*itemprop=["']datePublished["']/i,
  /"datePublished"\s*:\s*"([^"]+)"/,
  /<time[^>]+datetime=["']([^"']+)["']/i,
];

/**
 * Read the article's own published date from its page.
 * Returns null when the site blocks the request or says nothing usable.
 */
export async function fetchPublishedDate(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
      signal: controller.signal,
    });

    if (!res.ok) return null;

    const html = await res.text();
    for (const pattern of PUBLISHED_DATE_PATTERNS) {
      const match = html.match(pattern);
      if (match && match[1] && match[1].trim() !== "") return match[1].trim();
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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

    let droppedStale = 0;
    let droppedDuplicates = 0;

    // One item per link: keep the first item seen for each article, drop the rest.
    const seenUrls = new Set<string>();
    const unique: { item: Record<string, unknown>; url: string }[] = [];

    for (const rawItem of items) {
      const url = resolveArticleUrl(rawItem?.url);
      if (!url) {
        // A link we can't open is a link we can't verify.
        droppedStale++;
        continue;
      }
      if (seenUrls.has(url)) {
        droppedDuplicates++;
        continue;
      }
      seenUrls.add(url);
      unique.push({ item: rawItem as Record<string, unknown>, url });
    }

    // Read each article's real published date once, in parallel.
    const publishedDates = await Promise.all(
      unique.map((entry) => fetchPublishedDate(entry.url))
    );

    const freshItems: Record<string, unknown>[] = [];
    publishedDates.forEach((published, index) => {
      if (!published || !isFreshNews(published)) {
        droppedStale++;
        return;
      }
      // Store the verified publish date and the unwrapped article link.
      freshItems.push({ ...unique[index].item, url: unique[index].url, date: published });
    });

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

    return new Response(
      JSON.stringify({
        ok: true,
        run_date,
        item_count: freshItems.length,
        dropped_stale: droppedStale,
        dropped_duplicates: droppedDuplicates,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    return new Response(
      JSON.stringify({ error: (e as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
