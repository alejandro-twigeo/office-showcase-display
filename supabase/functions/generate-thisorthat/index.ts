import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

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

    if (existing?.questions && (existing.questions as any[]).length >= 5) {
      return new Response(JSON.stringify({ questions: existing.questions, cached: true }), {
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
      ? `\n\nCRITICAL: Do NOT reuse or rephrase any of these recently used questions or comparisons:\n${recentPrompts.map(p => `- ${p}`).join('\n')}\n\nAll 5 questions must be completely different topics and comparisons from the above list.`
      : '';

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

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
              content: "You are a trivia question generator. Generate fun, interesting binary comparison questions where one answer is clearly factually correct. Every day must have COMPLETELY FRESH questions — never repeat topics, subjects, or comparisons from previous days. Be creative and surprising."
            },
            {
              role: "user",
              content: `Generate 5 unique "This or That" trivia questions for ${today}. Each question should ask the player to pick between two options where one is factually correct (e.g. "Which is bigger?", "Which came first?", "Which has more?"). Cover diverse categories — pick 5 DIFFERENT categories from: geography, science, history, nature, food, sport, tech, space, language, music, movies, art, architecture, economics, biology, chemistry, literature, mythology, math, transportation, fashion, medicine. Make sure the facts are accurate and verifiable. Be creative with the comparisons — avoid cliché geography/space comparisons.${avoidSection}`
            }
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "submit_questions",
                description: "Submit 5 This or That trivia questions",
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
    const questions = parsed.questions;

    if (!questions || questions.length < 5) {
      throw new Error("AI did not return 5 questions");
    }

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
