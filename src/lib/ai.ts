import type { PageBrief, QaMessage } from "./db";

export type SchemaPreset = "startup" | "article" | "product" | "custom";

const PRESET_SCHEMAS: Record<Exclude<SchemaPreset, "custom">, string[]> = {
  startup: [
    "companyOrProductName",
    "oneLinePitch",
    "problemSolved",
    "targetAudience",
    "keyFeatures",
    "pricingOrBusinessModel",
    "techOrAiSignals",
  ],
  article: [
    "headline",
    "coreThesis",
    "keyArguments",
    "notableEntitiesOrTools",
    "actionableTakeaways",
  ],
  product: [
    "productName",
    "category",
    "capabilities",
    "integrations",
    "pricingModel",
    "limitations",
  ],
};

export function detectAiProvider(): "gemini" | "openai" | "groq" | "none" {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.OPENAI_API_KEY?.trim()) return "openai";
  if (process.env.GROQ_API_KEY?.trim()) return "groq";
  return "none";
}

async function callLlm(prompt: string, expectJson: boolean): Promise<string> {
  const provider = detectAiProvider();
  if (provider === "none") {
    throw new Error(
      "No AI API key configured. Add GEMINI_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY to .env.local."
    );
  }

  if (provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY!.trim();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          ...(expectJson ? { responseMimeType: "application/json" } : {}),
        },
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini returned an empty response.");
    return text;
  }

  const isGroq = provider === "groq";
  const apiKey = isGroq
    ? process.env.GROQ_API_KEY!.trim()
    : process.env.OPENAI_API_KEY!.trim();
  const baseUrl = isGroq
    ? "https://api.groq.com/openai/v1"
    : process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
  const model = isGroq
    ? process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile"
    : process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      ...(expectJson ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `${isGroq ? "Groq" : "OpenAI"} API error (${res.status}): ${errText.slice(0, 300)}`
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("LLM returned an empty response.");
  return text;
}

function parseJson(raw: string): Record<string, unknown> {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned) as Record<string, unknown>;
}

export async function generatePageBrief(input: {
  url: string;
  title: string;
  markdown: string;
}): Promise<PageBrief> {
  const context = input.markdown.slice(0, 20_000);
  const prompt = `Analyze this webpage strictly using the provided Markdown and return a JSON object with:
- "summary": 2-3 sentence executive summary
- "targetAudience": string describing who this page is for
- "keyTakeaways": array of 4-6 concise bullet strings
- "topics": array of 3-5 short topic tags
- "contentType": short label like "Startup Landing Page", "Documentation", "Blog Post", etc.

URL: ${input.url}
Title: ${input.title}

--- MARKDOWN ---
${context}`;

  const parsed = parseJson(await callLlm(prompt, true));
  return {
    summary: typeof parsed.summary === "string" ? parsed.summary : "",
    targetAudience:
      typeof parsed.targetAudience === "string" ? parsed.targetAudience : "",
    keyTakeaways: Array.isArray(parsed.keyTakeaways)
      ? parsed.keyTakeaways.map(String)
      : [],
    topics: Array.isArray(parsed.topics) ? parsed.topics.map(String) : [],
    contentType:
      typeof parsed.contentType === "string" ? parsed.contentType : "Webpage",
  };
}

export async function extractStructuredData(input: {
  url: string;
  title: string;
  markdown: string;
  preset: SchemaPreset;
  customFields?: string[];
}): Promise<Record<string, unknown>> {
  const fields =
    input.preset === "custom"
      ? input.customFields?.length
        ? input.customFields
        : ["title", "summary", "keyPoints"]
      : PRESET_SCHEMAS[input.preset];

  const context = input.markdown.slice(0, 20_000);
  const prompt = `Extract structured JSON from the webpage Markdown below.
Return a single JSON object containing exactly these keys: ${fields
    .map((f) => `"${f}"`)
    .join(", ")}.
Only use facts present in the Markdown; use null or [] if missing.

URL: ${input.url}
Title: ${input.title}

--- MARKDOWN ---
${context}`;

  return parseJson(await callLlm(prompt, true));
}

export async function answerPageQuestion(input: {
  url: string;
  title: string;
  markdown: string;
  question: string;
  history: QaMessage[];
}): Promise<string> {
  const context = input.markdown.slice(0, 20_000);
  const historyText = input.history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const prompt = `Answer the user's question strictly using the provided webpage Markdown.
If the answer is not in the Markdown, say: "The crawled page does not contain that information."
Be concise and cite relevant facts from the page.

URL: ${input.url}
Title: ${input.title}

--- MARKDOWN ---
${context}

${historyText ? `--- HISTORY ---\n${historyText}\n` : ""}
Question: ${input.question}`;

  return (await callLlm(prompt, false)).trim();
}
