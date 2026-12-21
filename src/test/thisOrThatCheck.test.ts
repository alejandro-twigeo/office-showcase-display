import { describe, it, expect } from "vitest";
import { fairQuestions, givesAnswerAway, tidyOption } from "@/lib/thisOrThatCheck";
const q = (prompt: string, a: string, b: string, correct: "a"|"b" = "a") => ({ prompt, a, b, correct, category: "x" });
describe("this or that fairness", () => {
  it("drops year giveaways", () => {
    expect(givesAnswerAway(q("In which year did the Berlin Wall fall?", "1989", "1991"))).toBe(true);
    expect(givesAnswerAway(q("The Eiffel Tower opened in 1889. Which came first?", "Eiffel Tower", "Statue of Liberty"))).toBe(true);
    expect(givesAnswerAway(q("Which is taller?", "Everest (8,848 m)", "K2 (8,611 m)"))).toBe(true);
    // …but once the hints in brackets are taken out, the question is fine
    expect(fairQuestions([q("Which is taller?", "Everest (8,848 m)", "K2 (8,611 m)")])[0]?.a).toBe("Everest");
  });
  it("tidies hints out of options", () => {
    expect(tidyOption("Eiffel Tower (1889)")).toBe("Eiffel Tower");
    expect(tidyOption("Statue of Liberty, 1886")).toBe("Statue of Liberty");
    const out = fairQuestions([q("Which came first?", "Eiffel Tower (1889)", "Statue of Liberty (1886)", "b")]);
    expect(out[0].a).toBe("Eiffel Tower");
  });
  it("keeps normal questions", () => {
    expect(fairQuestions([q("Which planet is larger?", "Neptune", "Uranus"), q("Which is older?", "Windows 95", "Linux")]).length).toBe(2);
    expect(givesAnswerAway(q("Which mountain is taller?", "Mount Everest", "K2"))).toBe(false);
    expect(givesAnswerAway(q("Which has more people?", "Tokyo (37 million)", "Delhi"))).toBe(true);
    expect(givesAnswerAway(q("Which is bigger, a blue whale or an elephant?", "Blue whale", "Elephant"))).toBe(false);
  });
});
