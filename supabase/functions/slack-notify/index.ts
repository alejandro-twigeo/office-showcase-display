import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Posts TVigeo activity to Slack.
 *
 * - The first chat message or game of the day (Stockholm time) creates one post
 *   in the channel. That post is kept up to date with today's games and players.
 * - Under it, a thread gets a reply only when someone is challenged or tagged in
 *   the chat, and that reply @-mentions them so only they get pinged.
 *
 * Called by database triggers with { table, id }. The row is read back here with
 * the service key, so the caller can't choose what gets posted, and every event
 * is recorded once, so retries never double-post.
 *
 * Secrets: SLACK_BOT_TOKEN, SLACK_CHANNEL_ID
 */

const PLAY_URL = "https://twigeo-tv.lovable.app/play";
const TZ = "Europe/Stockholm";
const MAX_AGE_MS = 10 * 60_000; // ignore rows older than this (no replaying old IDs)
const CHALLENGES_PER_HOUR = 3; // per challenger
const MENTIONS_PER_MESSAGE = 5;

const GAME_NAMES: Record<string, string> = {
  geo: "GeoGuessr",
  wordle: "Wordle",
  city_guess: "City Guess",
  color_memory: "Color Memory",
  this_or_that: "This or That",
  sudoku: "Sudoku",
  pairs: "Pairs",
  labyrinth: "Zip",
  riddle: "Riddle",
};
const NOT_GAMES = new Set(["challenge", "team_riddle"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/* ── Small helpers ─────────────────────────────────────────────────────── */

/** Slack treats <, > and & as markup, so player text must never carry them raw. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const stockholmDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // YYYY-MM-DD

const prettyDay = (d = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(d);

/** Midnight today in Stockholm, as a UTC ISO string. */
function dayStartIso(): string {
  const now = new Date();
  const stockholmNow = new Date(now.toLocaleString("en-US", { timeZone: TZ }));
  const offsetMs = stockholmNow.getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  return new Date(new Date(`${stockholmDay(now)}T00:00:00Z`).getTime() - offsetMs).toISOString();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Players tagged as "@Name" in a chat message (same matching as the app: longest name wins). */
function taggedPlayers(body: string, playerNames: string[]): string[] {
  const names = [...new Set(playerNames.filter((n) => n && n.trim().length >= 2))].sort((a, b) => b.length - a.length);
  if (!names.length) return [];
  const re = new RegExp(`@(${names.map(escapeRe).join("|")})(?![\\p{L}\\d])`, "giu");
  const found = new Map<string, string>();
  for (const m of body.matchAll(re)) {
    const name = names.find((n) => n.toLowerCase() === m[1].toLowerCase());
    if (name) found.set(name.toLowerCase(), name);
  }
  return [...found.values()];
}

/* ── Slack ─────────────────────────────────────────────────────────────── */

async function slack(method: string, body: Record<string, unknown>) {
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("SLACK_BOT_TOKEN")}`,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) console.error(`slack ${method} failed:`, data.error);
  return data;
}

async function lookupSlackId(email: string): Promise<string | null> {
  const res = await fetch(`https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${Deno.env.get("SLACK_BOT_TOKEN")}` },
  });
  const data = await res.json();
  return data.ok ? data.user?.id ?? null : null;
}

/* ── Main ──────────────────────────────────────────────────────────────── */

type Ctx = { db: SupabaseClient; channel: string; day: string };

/** "<@U123>" if we know their Slack account, otherwise their name in bold. Cached per player. */
async function tag(ctx: Ctx, playerName: string): Promise<string> {
  const { data: cached } = await ctx.db.from("slack_users").select("slack_id, looked_up_at").eq("player_name", playerName).maybeSingle();
  const fresh = cached && Date.now() - new Date(cached.looked_up_at).getTime() < 7 * 86_400_000;
  let slackId = fresh ? cached.slack_id : null;

  if (!fresh) {
    const { data: player } = await ctx.db.from("players").select("email").eq("name", playerName).maybeSingle();
    const email = player?.email?.trim().toLowerCase();
    // Only Twigeo accounts get looked up
    slackId = email && email.endsWith("@twigeo.com") ? await lookupSlackId(email) : null;
    await ctx.db.from("slack_users").upsert({ player_name: playerName, slack_id: slackId, looked_up_at: new Date().toISOString() });
  }
  return slackId ? `<@${slackId}>` : `*${esc(playerName)}*`;
}

/** Record an event once. Returns false if it was already handled. */
async function claim(ctx: Ctx, key: string, kind: string, actor?: string): Promise<boolean> {
  const { error } = await ctx.db.from("slack_events").insert({ key, kind, actor: actor ?? null });
  return !error; // unique-key clash = already done
}

/** Today's numbers for the top post */
async function todayStats(ctx: Ctx) {
  const since = dayStartIso();
  const [{ data: mini }, { data: wordle }] = await Promise.all([
    ctx.db.from("minigame_scores").select("player_name, game_id").gte("created_at", since),
    ctx.db.from("wordle_scores").select("player_name").gte("created_at", since),
  ]);
  const games = ((mini ?? []) as { player_name: string; game_id: string }[]).filter((r) => !NOT_GAMES.has(r.game_id));
  const players = new Set([...games.map((r) => r.player_name), ...((wordle ?? []) as { player_name: string }[]).map((r) => r.player_name)]);
  return { games: games.length + (wordle ?? []).length, players: players.size };
}

/** The top post. Names here are plain text on purpose: a tag in the channel post would ping people every day. */
async function topPostText(ctx: Ctx, opener: string) {
  const { games, players } = await todayStats(ctx);
  const counts = games
    ? `🕹️ ${games} game${games === 1 ? "" : "s"} played · 👥 ${players} player${players === 1 ? "" : "s"}`
    : "🕹️ No games yet today";
  return `📺 *TVigeo is open* · ${prettyDay()}\n${opener}\n${counts}\n👉 <${PLAY_URL}|Jump in>`;
}

/**
 * Today's thread. The first event of the day creates the post; anything that
 * arrives at the same moment waits for it instead of making a second one.
 */
async function ensureThread(ctx: Ctx, opener: string): Promise<{ ts: string; opener: string; created: boolean } | null> {
  const { data: claimed } = await ctx.db
    .from("slack_daily_threads")
    .insert({ day: ctx.day, channel: ctx.channel, opener })
    .select()
    .maybeSingle();

  if (claimed) {
    const res = await slack("chat.postMessage", { channel: ctx.channel, text: await topPostText(ctx, opener), unfurl_links: false });
    if (!res.ok) {
      await ctx.db.from("slack_daily_threads").delete().eq("day", ctx.day); // let the next event try again
      return null;
    }
    await ctx.db.from("slack_daily_threads").update({ ts: res.ts }).eq("day", ctx.day);
    return { ts: res.ts, opener, created: true };
  }

  // Someone else is creating it: wait up to ~5 s for the post to exist
  for (let i = 0; i < 10; i++) {
    const { data } = await ctx.db.from("slack_daily_threads").select("ts, opener").eq("day", ctx.day).maybeSingle();
    if (data?.ts) return { ts: data.ts, opener: data.opener ?? "", created: false };
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

async function reply(ctx: Ctx, ts: string, text: string) {
  await slack("chat.postMessage", { channel: ctx.channel, thread_ts: ts, text, unfurl_links: false, reply_broadcast: false });
}

async function refreshTopPost(ctx: Ctx, thread: { ts: string; opener: string }) {
  await slack("chat.update", { channel: ctx.channel, ts: thread.ts, text: await topPostText(ctx, thread.opener) });
}

/* ── Events ────────────────────────────────────────────────────────────── */

async function onChatMessage(ctx: Ctx, row: { id: string; body: string; created_by: string }) {
  const { data: players } = await ctx.db.from("players").select("name");
  const names = ((players ?? []) as { name: string }[]).map((p) => p.name);
  // Daily poll, news topics and other bots never open the thread or ping anyone
  if (!names.includes(row.created_by)) return "bot message";
  if (!(await claim(ctx, `chat:${row.id}`, "chat", row.created_by))) return "already handled";

  const thread = await ensureThread(ctx, `💬 ${esc(row.created_by)} opened the chat`);
  if (!thread) return "no thread";

  const tagged = taggedPlayers(row.body, names).filter((n) => n !== row.created_by).slice(0, MENTIONS_PER_MESSAGE);
  if (!tagged.length) return "no mentions";

  const who = (await Promise.all(tagged.map((n) => tag(ctx, n)))).join(", ");
  // No message text: chat stays in TVigeo, Slack only says where to look
  await reply(ctx, thread.ts, `💬 *${esc(row.created_by)}* tagged ${who} in the <${PLAY_URL}|TVigeo chat>`);
  return "mention sent";
}

async function onChallenge(ctx: Ctx, row: { id: string; meta: Record<string, unknown> }) {
  const from = String(row.meta?.from ?? "");
  const to = String(row.meta?.to ?? "");
  const game = GAME_NAMES[String(row.meta?.game ?? "")] ?? "a game";
  const target = row.meta?.target;
  if (!from || !to || from === to) return "bad challenge";

  const { count } = await ctx.db
    .from("slack_events")
    .select("key", { count: "exact", head: true })
    .eq("kind", "challenge")
    .eq("actor", from)
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= CHALLENGES_PER_HOUR) return "rate limited";
  if (!(await claim(ctx, `challenge:${row.id}`, "challenge", from))) return "already handled";

  const thread = await ensureThread(ctx, `⚔️ ${esc(from)} started the day with a challenge`);
  if (!thread) return "no thread";

  const toBeat = typeof target === "number" ? ` Score to beat: *${target}*` : "";
  await reply(ctx, thread.ts, `⚔️ *${esc(from)}* challenged ${await tag(ctx, to)} to *${esc(game)}*.${toBeat} <${PLAY_URL}|Accept>`);
  return "challenge sent";
}

async function onGame(ctx: Ctx, key: string, player: string, gameId: string) {
  if (!(await claim(ctx, key, "game", player))) return "already handled";
  const thread = await ensureThread(ctx, `🎮 ${esc(player)} kicked off with ${esc(GAME_NAMES[gameId] ?? gameId)}`);
  if (!thread) return "no thread";
  // A brand-new post already has today's numbers
  if (!thread.created) await refreshTopPost(ctx, thread);
  return thread.created ? "top post created" : "top post updated";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    const token = Deno.env.get("SLACK_BOT_TOKEN");
    const channel = Deno.env.get("SLACK_CHANNEL_ID");
    if (!token || !channel) return json({ skipped: "Slack secrets missing" });

    const { table, id } = await req.json().catch(() => ({}));
    if (typeof table !== "string" || typeof id !== "string") return json({ error: "bad request" }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: settings } = await db.from("slack_settings").select("enabled").maybeSingle();
    if (settings && !settings.enabled) return json({ skipped: "turned off" });

    const ctx: Ctx = { db, channel, day: stockholmDay() };
    const fresh = (createdAt: string) => Date.now() - new Date(createdAt).getTime() < MAX_AGE_MS;

    if (table === "chat_messages") {
      const { data: row } = await db.from("chat_messages").select("id, body, created_by, created_at, thread_id").eq("id", id).maybeSingle();
      if (!row || !fresh(row.created_at)) return json({ skipped: "unknown or old row" });
      return json({ result: await onChatMessage(ctx, row) });
    }

    if (table === "minigame_scores") {
      const { data: row } = await db.from("minigame_scores").select("id, game_id, player_name, meta, created_at").eq("id", id).maybeSingle();
      if (!row || !fresh(row.created_at)) return json({ skipped: "unknown or old row" });
      if (row.game_id === "challenge") return json({ result: await onChallenge(ctx, row) });
      if (NOT_GAMES.has(row.game_id)) return json({ skipped: "not a game" });
      return json({ result: await onGame(ctx, `mini:${row.id}`, row.player_name, row.game_id) });
    }

    if (table === "wordle_scores") {
      const { data: row } = await db.from("wordle_scores").select("id, player_name, created_at").eq("id", id).maybeSingle();
      if (!row || !fresh(row.created_at)) return json({ skipped: "unknown or old row" });
      return json({ result: await onGame(ctx, `wordle:${row.id}`, row.player_name, "wordle") });
    }

    return json({ skipped: "table not handled" });
  } catch (e) {
    console.error("slack-notify error:", e);
    return json({ error: "failed" }, 500);
  }
});
