import type { History, Student } from "@/contracts";

const percent = (attempt: History) =>
  attempt.max ? (100 * attempt.score) / attempt.max : 0;

export const completed = (student: Student) =>
  student.history
    .filter(attempt => attempt.passed !== null)
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));

/** Count one completed attempt per learner, assessment and course release. */
export const skillSummary = (students: Student[]) => {
  const skills = new Map<string, { correct: number; count: number }>();
  for (const student of students) {
    const seen = new Set<string>();
    for (const attempt of completed(student)) {
      const key = `${attempt.version}/${attempt.itemId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const row of attempt.results) {
        const skill = skills.get(row.skill) ?? { correct: 0, count: 0 };
        skill.count++;
        if (row.status === "correct") skill.correct++;
        skills.set(row.skill, skill);
      }
    }
  }
  return [...skills.entries()];
};

export const scores = (student: Student) => {
  const attempts = completed(student);
  const recent = attempts.at(-1);
  return recent
    ? {
        best: Math.round(Math.max(...attempts.map(percent))),
        recent: Math.round(percent(recent)),
      }
    : null;
};
