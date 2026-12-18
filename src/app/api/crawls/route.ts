import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { crawlWebpage } from "@/lib/crawler";
import {
  extractStructuredData,
  generatePageBrief,
  type SchemaPreset,
} from "@/lib/ai";
import { createCrawl, listCrawls } from "@/lib/db";

export async function GET() {
  try {
    const crawls = await listCrawls(30);
    return NextResponse.json({ crawls });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load crawls" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      url?: string;
      schemaPreset?: SchemaPreset;
      customFields?: string;
    };

    if (!body.url || typeof body.url !== "string") {
      return NextResponse.json(
        { error: "Please provide a valid URL to crawl." },
        { status: 400 }
      );
    }

    const preset: SchemaPreset = body.schemaPreset || "startup";
    const crawled = await crawlWebpage(body.url);

    if (!crawled.markdown) {
      return NextResponse.json(
        { error: "No readable text content could be extracted from that URL." },
        { status: 422 }
      );
    }

    const [brief, structuredData] = await Promise.all([
      generatePageBrief({
        title: crawled.title,
        url: crawled.url,
        markdown: crawled.markdown,
      }),
      extractStructuredData({
        title: crawled.title,
        url: crawled.url,
        markdown: crawled.markdown,
        preset,
        customFields: body.customFields
          ? body.customFields
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined,
      }),
    ]);

    const presetMap: Record<SchemaPreset, "startup-research" | "article-notes" | "product-specs" | "custom"> = {
      startup: "startup-research",
      article: "article-notes",
      product: "product-specs",
      custom: "custom",
    };

    const saved = await createCrawl({
      id: randomUUID(),
      url: crawled.url,
      domain: crawled.domain,
      title: crawled.title,
      description: crawled.description,
      markdown: crawled.markdown,
      wordCount: crawled.wordCount,
      readingTimeMinutes: crawled.readingTimeMinutes,
      linksCount: crawled.linksCount,
      preset: presetMap[preset],
      aiSummary: brief.summary,
      keyTakeaways: brief.keyTakeaways,
      structuredJson: structuredData,
    });

    return NextResponse.json({ crawl: saved }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to crawl and analyze URL.";
    const status =
      message.includes("valid URL") ||
      message.includes("HTTP and HTTPS") ||
      message.includes("Private or local")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
