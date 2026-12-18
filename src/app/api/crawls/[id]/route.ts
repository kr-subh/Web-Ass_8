import { NextResponse } from "next/server";
import { deleteCrawl, getCrawlById, listMessages } from "@/lib/db";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const crawl = await getCrawlById(id);
  if (!crawl) {
    return NextResponse.json({ error: "Crawl not found" }, { status: 404 });
  }
  const messages = await listMessages(id);
  return NextResponse.json({ crawl, messages });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const deleted = await deleteCrawl(id);
  if (!deleted) {
    return NextResponse.json({ error: "Crawl not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
