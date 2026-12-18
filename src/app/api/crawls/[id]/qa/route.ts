import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { answerPageQuestion } from "@/lib/ai";
import { addMessage, getCrawlById, listMessages } from "@/lib/db";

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

    const history = listMessages(id);
    const answer = await answerPageQuestion({
      url: crawl.url,
      title: crawl.title,
      markdown: crawl.markdown,
      question,
      history,
    });

    addMessage(randomUUID(), id, "user", question);
    addMessage(randomUUID(), id, "assistant", answer);

    const messages = listMessages(id);
    return NextResponse.json({ messages });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to answer question" },
      { status: 500 }
    );
  }
}

