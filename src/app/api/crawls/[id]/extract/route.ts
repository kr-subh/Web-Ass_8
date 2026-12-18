import { NextResponse } from "next/server";
import { extractStructuredData, type SchemaPreset } from "@/lib/ai";
import { getCrawlById, updateCrawlStructured } from "@/lib/db";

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

    const body = (await req.json()) as {
      preset?: SchemaPreset;
      customFields?: string[];
    };

    const preset: SchemaPreset = body.preset ?? "startup";
    const structured = await extractStructuredData({
      url: crawl.url,
      title: crawl.title,
      markdown: crawl.markdown,
      preset,
      customFields: body.customFields,
    });

    const updated = updateCrawlStructured(id, preset, structured);
    return NextResponse.json({ crawl: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Extraction failed" },
      { status: 500 }
    );
  }
}

