export type ExtractionPreset =
  | "startup-research"
  | "product-specs"
  | "article-notes"
  | "custom";

export interface PageBrief {
  summary: string;
  targetAudience: string;
  keyTakeaways: string[];
  topics: string[];
  contentType: string;
}

export interface CrawlRecord {
  id: string;
  url: string;
  domain: string;
  title: string;
  description: string;
  markdown: string;
  wordCount: number;
  readingTimeMinutes: number;
  linksCount: number;
  preset: ExtractionPreset;
  aiSummary: string | null;
  keyTakeaways: string[];
  structuredJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface QaMessage {
  id: string;
  crawlId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export type AiProvider = "gemini" | "openai" | "groq" | "none";
