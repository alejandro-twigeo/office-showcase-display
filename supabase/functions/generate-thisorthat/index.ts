import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// ── Fair questions: no year, date or figure that hands you the answer ─────────────────────
// Same rules as src/lib/thisOrThatCheck.ts (keep the two in step).
const DATE_HINT = /\b(1\d{3}|20\d{2})s?\b|\b\d{1,2}(st|nd|rd|th)[\s-]+century\b|\b\d+\s*(BC|BCE|AD|CE)\b/i;
const FIGURE_HINT =
  /\d[\d,.\s]*\s*(%|km\/h|mph|°|(km|mi|m|cm|mm|kg|g|lbs?|tons?|tonnes?|million|billion|thousand|years?|yrs|people|inhabitants|metres|meters|feet|ft|miles|calories|kcal|species|episodes|copies|votes|points|goals)\b)/i;

function tidyOption(option: string): string {
  return String(option ?? "")
    .replace(/\s*[([{][^)\]}]*\d[^)\]}]*[)\]}]/g, "")
    .replace(/\s*[,–—-]\s*(in |from |since |built |founded |released )?(1\d{3}|20\d{2})s?\s*$/i, "")
    .trim();
}

function givesAnswerAway(q: any): boolean {
  const prompt = String(q?.prompt ?? "");
  const a = String(q?.a ?? "");
  const b = String(q?.b ?? "");
  if (!prompt || !a || !b || (q.correct !== "a" && q.correct !== "b")) return true;
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if ([prompt, a, b].some((t) => DATE_HINT.test(t))) return true;
  if ([a, b].some((t) => FIGURE_HINT.test(t))) return true;
  const p = prompt.toLowerCase();
  const right = (q.correct === "a" ? a : b).toLowerCase();
  const wrong = (q.correct === "a" ? b : a).toLowerCase();
  return p.includes(right) && !p.includes(wrong);
}

function fairQuestions(questions: any[]): any[] {
  return (questions ?? [])
    .map((q) => ({ ...q, a: tidyOption(q.a), b: tidyOption(q.b) }))
    .filter((q) => !givesAnswerAway(q));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const today = new Date().toISOString().slice(0, 10);
    const roundId = typeof body?.roundId === "string" && body.roundId.length > 0 ? body.roundId : null;

    // Check if already generated for this round, otherwise fall back to daily cache mode.
    const existingQuery = supabase
      .from("daily_thisorthat")
      .select("questions");

    // If the database has no round_id column yet (migration 0012), the round lookup errors:
    // then work by date instead, so a fresh set is still made every day (not the 10 fallback questions)
    let byRound = !!roundId;
    let { data: existing, error: existingErr } = roundId
      ? await existingQuery.eq("round_id", roundId).maybeSingle()
      : await existingQuery.eq("run_date", today).maybeSingle();
    if (existingErr && roundId) {
      console.warn("Round lookup failed, using the date instead:", existingErr.message);
      byRound = false;
      ({ data: existing } = await supabase.from("daily_thisorthat").select("questions").eq("run_date", today).maybeSingle());
    }

    // A saved set is only reused if it still has 5 fair questions (older sets may give answers away)
    if (existing?.questions && fairQuestions(existing.questions as any[]).length >= 5) {
      return new Response(JSON.stringify({ questions: fairQuestions(existing.questions as any[]).slice(0, 5), cached: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Fetch recent questions to avoid repetition
    const { data: recentRows } = await supabase
      .from("daily_thisorthat")
      .select("questions, run_date, created_at")
      .order("created_at", { ascending: false })
      .limit(21);

    const recentPrompts: string[] = [];
    if (recentRows) {
      for (const row of recentRows) {
        const qs = row.questions as any[];
        if (qs) {
          for (const q of qs) {
            if (q.prompt) recentPrompts.push(`${q.prompt} (${q.a} vs ${q.b})`);
          }
        }
      }
    }

    const avoidSection = recentPrompts.length > 0
      ? `\n\nCRITICAL: Do NOT reuse or rephrase any of these recently used questions or comparisons:\n${recentPrompts.map(p => `- ${p}`).join('\n')}\n\nAll questions must be completely different topics and comparisons from the above list.`
      : '';

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    // Ask for a few spare questions, keep only fair ones, and ask again (up to 3 times) until there are 5
    const questions: any[] = [];
    for (let attempt = 1; attempt <= 3 && questions.length < 5; attempt++) {
      // Try the main model first, then a backup. If generation fails, the game falls back to
      // 10 fixed questions in the app, which is why the same ones kept showing up day after day.
      const MODELS = ["google/gemini-3-flash-preview", "google/gemini-2.5-flash"];
      let aiResponse: Response | null = null;
      for (const model of MODELS) {
        const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${LOVABLE_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: "system",
                content: "You are a trivia question generator. Generate fun, interesting binary comparison questions where one answer is clearly factually correct. The player must work the answer out themselves: never put a year, date, century, number or measurement in the question or in the options, and never add hints in brackets. Every day must have COMPLETELY FRESH questions — never repeat topics, subjects, or comparisons from previous days. Be creative and surprising."
              },
              {
                role: "user",
                content: `Generate 8 unique "This or That" trivia questions for ${today}. Each question should ask the player to pick between two options where one is factually correct (e.g. "Which is bigger?", "Which came first?", "Which has more?"). Cover diverse categories — pick 5 DIFFERENT categories from: geography, science, history, nature, food, sport, tech, space, language, music, movies, art, architecture, economics, biology, chemistry, literature, mythology, math, transportation, fashion, medicine. Make sure the facts are accurate and verifiable. IMPORTANT: the question and both options must NOT contain the answer or any clue to it. No years, dates, centuries, numbers, figures or units anywhere (bad: "Which came first?" with "Eiffel Tower (1889)" vs "Statue of Liberty (1886)"; good: "Which came first?" with "Eiffel Tower" vs "Statue of Liberty"). Don't ask "In which year…" questions. Options are just names, short and plain. Be creative with the comparisons — avoid cliché geography/space comparisons.${avoidSection}`
              }
            ],
            tools: [
              {
                type: "function",
                function: {
                  name: "submit_questions",
                  description: "Submit 8 This or That trivia questions",
                  parameters: {
                    type: "object",
                    properties: {
                      questions: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            prompt: { type: "string", description: "The comparison question, e.g. 'Which country has more people?'" },
                            a: { type: "string", description: "Option A" },
                            b: { type: "string", description: "Option B" },
                            correct: { type: "string", enum: ["a", "b"], description: "Which option is correct" },
                            category: { type: "string", description: "Category like Geography, Science, History, etc." }
                          },
                          required: ["prompt", "a", "b", "correct", "category"],
                          additionalProperties: false
                        },
                        minItems: 5,
                        maxItems: 5
                      }
                    },
                    required: ["questions"],
                    additionalProperties: false
                  }
                }
              }
            ],
            tool_choice: { type: "function", function: { name: "submit_questions" } },
          }),
        });
        if (res.ok) { aiResponse = res; break; }
        const errText = await res.text();
        console.error(`AI gateway error with ${model}:`, res.status, errText);
        if (res.status === 402) {
          return new Response(JSON.stringify({ error: "AI credits exhausted" }), {
            status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        aiResponse = res;
      }

      if (!aiResponse || !aiResponse.ok) {
        throw new Error(`AI gateway error: ${aiResponse?.status ?? "no response"}`);
      }

      const aiData = await aiResponse.json();
      const toolCall = aiData.choices?.[0]?.message?.tool_calls?.[0];
      if (!toolCall) throw new Error("No tool call in AI response");

      const parsed = JSON.parse(toolCall.function.arguments);
      const fair = fairQuestions(parsed.questions ?? []);
      const dropped = (parsed.questions?.length ?? 0) - fair.length;
      if (dropped > 0) console.warn(`Dropped ${dropped} question(s) that gave the answer away (attempt ${attempt})`);
      for (const q of fair) {
        if (!questions.some((x) => x.prompt === q.prompt)) questions.push(q);
      }
    }

    if (questions.length < 5) {
      throw new Error("AI did not return 5 fair questions");
    }
    questions.splice(5);

    // Upsert into DB
    // Saved so everyone gets the same set; a failed save still returns the new questions
    const { error: upsertErr } = await supabase
      .from("daily_thisorthat")
      .upsert(
        byRound
          ? { run_date: today, round_id: roundId, questions }
          : { run_date: today, questions },
        { onConflict: byRound ? "round_id" : "run_date" }
      );

    if (upsertErr) {
      console.error("Upsert error:", upsertErr);
    }

    return new Response(JSON.stringify({ questions, cached: false }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-thisorthat error:", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
