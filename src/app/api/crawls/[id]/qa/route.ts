import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { answerPageQuestion } from "@/lib/ai";
import { addQaMessage, getCrawlById, getQaMessages } from "@/lib/db";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const crawl = getCrawlById(id);
    if (!crawl) {
      return NextResponse.json({ error: "Crawl not found" }, { status: 404 });
    }

    const body = (await req.json()) as { question?: string };
    const question = body.question?.trim();
    if (!question) {
      return NextResponse.json(
        { error: "Please enter a question." },
        { status: 400 }
      );
    }

    const history = getQaMessages(id);
    const answer = await answerPageQuestion({
      url: crawl.url,
      title: crawl.title,
      markdown: crawl.markdown,
      question,
      history,
    });

    addQaMessage(randomUUID(), id, "user", question);
    addQaMessage(randomUUID(), id, "assistant", answer);

    const messages = getQaMessages(id);
    return NextResponse.json({ messages });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to answer question" },
      { status: 500 }
    );
  }
}

