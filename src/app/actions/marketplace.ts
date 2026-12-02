"use server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor, str } from "./_util";
import { invalid, notFound } from "@/lib/errors";
import { canViewTenderDetails } from "@/modules/tenders/access";

export async function toggleBookmarkAction(tenderId: string) {
  return withActor(async (a) => {
    const ex = await db.query.tenderBookmarks.findFirst({ where: and(eq(schema.tenderBookmarks.userId, a.userId), eq(schema.tenderBookmarks.tenderId, tenderId)) });
    if (ex) await db.delete(schema.tenderBookmarks).where(and(eq(schema.tenderBookmarks.userId, a.userId), eq(schema.tenderBookmarks.tenderId, tenderId)));
    else await db.insert(schema.tenderBookmarks).values({ userId: a.userId, tenderId });
  });
}

export async function askQuestionAction(tenderId: string, fd: FormData) {
  return withActor(async (a) => {
    const q = str(fd, "question");
    if (q.length < 5) throw invalid("Bitte eine aussagekräftige Frage formulieren.");
    const t = await db.query.tenders.findFirst({ where: eq(schema.tenders.id, tenderId) });
    if (!t || !(await canViewTenderDetails(a.orgId, t))) throw notFound();
    await db.insert(schema.tenderQuestions).values({ tenderId, askedByOrgId: a.orgId, question: q.slice(0, 2000) });
    await db.insert(schema.notifications).values({ organizationId: t.organizationId, kind: "question", title: `Rückfrage zu ${t.title}`, link: `/app/ausschreibungen/${t.id}` });
  });
}

export async function answerQuestionAction(questionId: string, fd: FormData) {
  return withActor(async (a) => {
    const q = await db.query.tenderQuestions.findFirst({ where: eq(schema.tenderQuestions.id, questionId) });
    const t = q && (await db.query.tenders.findFirst({ where: and(eq(schema.tenders.id, q.tenderId), eq(schema.tenders.organizationId, a.orgId)) }));
    if (!q || !t) throw notFound();
    const answer = str(fd, "answer");
    if (!answer) throw invalid("Antwort fehlt.");
    await db.update(schema.tenderQuestions).set({ answer: answer.slice(0, 5000), isPublic: fd.get("public") === "on", answeredAt: new Date() }).where(eq(schema.tenderQuestions.id, questionId));
  }, "Antwort gespeichert.");
}
