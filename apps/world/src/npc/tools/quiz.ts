import type { Db } from "@xom/db";
import { NpcQuestions, type NpcQuiz, type NpcReply, type NpcRequest } from "@xom/protocol";
import { recordNpcQuiz } from "@xom/services";

type Round = {
  id: string;
  questions: NpcQuestions;
  index: number;
  score: number;
  expiry: number;
  explanation?: string;
};
function view(r: Round): NpcQuiz {
  const q = r.questions[r.index];
  return {
    quizId: r.id,
    index: r.index,
    total: r.questions.length,
    score: r.score,
    question: q?.question ?? "Đã hoàn thành",
    choices: q?.choices ?? [],
    finished: !q,
    explanation: r.explanation,
  };
}
export function createQuizzes(db: Db, spaceId: string, now: () => number) {
  const games = new Map<string, Round>();
  function current(id: string) {
    for (const [uid, r] of games) if (now() >= r.expiry) games.delete(uid);
    return games.get(id);
  }
  return {
    snapshot(id: string): Partial<NpcReply> {
      const game = current(id);
      return game ? { quiz: view(game) } : {};
    },
    start(id: string, questions: unknown) {
      const r = current(id) ?? {
        id: crypto.randomUUID(),
        questions: NpcQuestions.parse(questions),
        index: 0,
        score: 0,
        expiry: now() + 300000,
      };
      games.set(id, r);
      return view(r);
    },
    async act(id: string, input: NpcRequest): Promise<Partial<NpcReply>> {
      const r = current(id);
      if ((input.action !== "quiz_answer" && input.action !== "quiz_end") || !r || r.id !== input.quizId)
        return { text: "Ván này đã kết thúc." };
      if (input.action === "quiz_end") {
        games.delete(id);
        return { text: "Hẹn cậu ván sau nhé!" };
      }
      const q = r.questions[r.index];
      if (!q || r.index !== input.index) return { quiz: view(r) };
      const correct = q.correct === input.choice;
      r.score += Number(correct);
      r.explanation = (correct ? "Đúng rồi! " : `Đáp án đúng là ${q.choices[q.correct]}. `) + q.explanation;
      r.index++;
      r.expiry = now() + 300000;
      if (r.index === r.questions.length) {
        games.delete(id);
        await recordNpcQuiz(db, spaceId, id, "may", r.score);
      }
      return { quiz: view(r) };
    },
  };
}
