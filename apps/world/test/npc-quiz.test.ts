import { expect, test } from "bun:test";
import type { Db } from "@xom/db";
import { createQuizzes } from "#src/npc/tools/quiz.ts";

test("A quiz stays private, accepts each index once and expires after five idle minutes", async () => {
  let now = 0;
  const games = createQuizzes({} as Db, crypto.randomUUID(), () => now);
  const player = crypto.randomUUID();
  const questions = Array.from({ length: 5 }, (_, i) => ({
    question: String(i),
    choices: ["A", "B", "C", "D"],
    correct: 1,
    explanation: "B",
  }));
  const first = games.start(player, questions);
  expect(first).not.toHaveProperty("correct");
  expect(games.snapshot(crypto.randomUUID())).toEqual({});
  const answer = { action: "quiz_answer" as const, quizId: first.quizId, index: 0, choice: 1 };
  now = 1000;
  const next = await games.act(player, answer);
  expect(next.quiz).toMatchObject({ index: 1, score: 1 });
  expect(await games.act(player, answer)).toEqual(next);
  now += 299999;
  expect(games.snapshot(player)).toEqual(next);
  now++;
  expect(games.snapshot(player)).toEqual({});
});
