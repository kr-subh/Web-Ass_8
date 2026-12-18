"use client";

import { useState, useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};
import {
  AlertCircle,
  BookOpen,
  Braces,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Link2,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AiProvider,
  CrawlRecord,
  ExtractionPreset,
  QaMessage,
} from "@/lib/types";

type ActiveTab = "brief" | "json" | "markdown" | "qa";

const PRESET_OPTIONS: Array<{
  value: ExtractionPreset;
  label: string;
  hint: string;
}> = [
  {
    value: "startup-research",
    label: "Startup Research",
    hint: "Problem, audience, business model, tech stack",
  },
  {
    value: "product-specs",
    label: "Product Specs",
    hint: "Capabilities, integrations, pricing, limits",
  },
  {
    value: "article-notes",
    label: "Article Notes",
    hint: "Thesis, key arguments, insights",
  },
  {
    value: "custom",
    label: "Custom Schema",
    hint: "Define your own comma-separated JSON keys",
  },
];

const SAMPLE_URLS = [
  { label: "Firecrawl", url: "https://www.firecrawl.dev" },
  { label: "Next.js Docs", url: "https://nextjs.org/docs" },
  { label: "Web Scraping (Wiki)", url: "https://en.wikipedia.org/wiki/Web_scraping" },
];

interface CrawlWorkspaceProps {
  initialCrawls: CrawlRecord[];
  initialProvider: AiProvider;
}

export default function CrawlWorkspace({
  initialCrawls,
  initialProvider,
}: CrawlWorkspaceProps) {
  const [crawls, setCrawls] = useState<CrawlRecord[]>(initialCrawls);
  const [selectedCrawl, setSelectedCrawl] = useState<CrawlRecord | null>(
    initialCrawls[0] ?? null
  );
  const [messages, setMessages] = useState<QaMessage[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("brief");

  const [urlInput, setUrlInput] = useState("");
  const [preset, setPreset] = useState<ExtractionPreset>("startup-research");
  const [customFields, setCustomFields] = useState(
    "productName, targetUsers, pricing, keyFeatures"
  );

  const [isCrawling, setIsCrawling] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [questionInput, setQuestionInput] = useState("");

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function selectCrawl(crawl: CrawlRecord) {
    setSelectedCrawl(crawl);
    setErrorBanner(null);
    setAiNotice(null);
    try {
      const res = await fetch(`/api/crawls/${crawl.id}`);
      if (res.ok) {
        const data = (await res.json()) as {
          crawl: CrawlRecord;
          messages: QaMessage[];
        };
        setSelectedCrawl(data.crawl);
        setMessages(data.messages);
      }
    } catch {
      // Keep already-loaded crawl data if refresh fails
    }
  }

  async function handleCrawlSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim() || isCrawling) return;

    setIsCrawling(true);
    setErrorBanner(null);
    setAiNotice(null);

    try {
      const res = await fetch("/api/crawls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim(),
          preset,
          customFields: preset === "custom" ? customFields : undefined,
        }),
      });

      const data = (await res.json()) as {
        crawl?: CrawlRecord;
        aiError?: string | null;
        error?: string;
      };

      if (!res.ok || !data.crawl) {
        setErrorBanner(data.error || "Failed to crawl URL.");
        return;
      }

      setCrawls((prev) => [data.crawl!, ...prev]);
      setSelectedCrawl(data.crawl);
      setMessages([]);
      setUrlInput("");
      setActiveTab(data.crawl.aiSummary ? "brief" : "markdown");

      if (data.aiError) {
        setAiNotice(data.aiError);
      }
    } catch {
      setErrorBanner("Network error while crawling the URL.");
    } finally {
      setIsCrawling(false);
    }
  }

  async function handleReanalyze() {
    if (!selectedCrawl || isAnalyzing) return;
    setIsAnalyzing(true);
    setErrorBanner(null);
    setAiNotice(null);

    try {
      const res = await fetch(`/api/crawls/${selectedCrawl.id}/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preset,
          customFields: preset === "custom" ? customFields : undefined,
        }),
      });
      const data = (await res.json()) as {
        crawl?: CrawlRecord;
        error?: string;
      };

      if (!res.ok || !data.crawl) {
        setAiNotice(data.error || "AI analysis failed.");
        return;
      }

      setSelectedCrawl(data.crawl);
      setCrawls((prev) =>
        prev.map((c) => (c.id === data.crawl!.id ? data.crawl! : c))
      );
      setActiveTab("brief");
    } catch {
      setAiNotice("Network error during AI analysis.");
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleDeleteCrawl(id: string) {
    try {
      const res = await fetch(`/api/crawls/${id}`, { method: "DELETE" });
      if (!res.ok) return;

      const next = crawls.filter((c) => c.id !== id);
      setCrawls(next);
      if (selectedCrawl?.id === id) {
        const fallback = next[0] ?? null;
        setSelectedCrawl(fallback);
        setMessages([]);
        if (fallback) {
          void selectCrawl(fallback);
        }
      }
    } catch {
      setErrorBanner("Failed to delete crawl record.");
    }
  }

  async function handleAskSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCrawl || !questionInput.trim() || isAsking) return;

    const q = questionInput.trim();
    setIsAsking(true);
    setAiNotice(null);

    try {
      const res = await fetch(`/api/crawls/${selectedCrawl.id}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });

      const data = (await res.json()) as {
        messages?: QaMessage[];
        error?: string;
      };

      if (!res.ok || !data.messages) {
        setAiNotice(data.error || "Failed to get AI answer.");
        return;
      }

      setMessages(data.messages);
      setQuestionInput("");
    } catch {
      setAiNotice("Network error while sending question.");
    } finally {
      setIsAsking(false);
    }
  }

  function copyText(key: string, text: string) {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  function downloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(href);
  }

  const providerBadge =
    initialProvider === "none"
      ? {
          text: "AI Key Missing (.env.local)",
          cls: "border-amber-500/30 bg-amber-500/10 text-amber-300",
        }
      : {
          text: `AI: ${initialProvider.toUpperCase()} Ready`,
          cls: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
        };

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  if (!isClient) {
    return <div suppressHydrationWarning className="min-h-screen bg-zinc-950" />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950 text-zinc-100">
      {/* Top Navbar */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shadow-sm">
              <Flame className="h-4 w-4 text-zinc-950" />
            </div>
            <div>
              <span className="font-semibold tracking-tight text-zinc-100">
                CrawlIQ
              </span>
              <span className="hidden sm:inline-block ml-2 text-xs text-zinc-400 border border-zinc-800 rounded-full px-2 py-0.5">
                Inspired by Firecrawl
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-medium px-2.5 py-1 rounded-full border ${providerBadge.cls}`}
            >
              {providerBadge.text}
            </span>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar: History */}
        <aside className="lg:col-span-3 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Crawl History ({crawls.length})
            </h2>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 divide-y divide-zinc-800/70 max-h-[540px] overflow-y-auto">
            {crawls.length === 0 ? (
              <div className="p-5 text-center text-xs text-zinc-500">
                No pages crawled yet. Enter any public URL to start.
              </div>
            ) : (
              crawls.map((item) => {
                const isActive = selectedCrawl?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => void selectCrawl(item)}
                    className={`group p-3 cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                      isActive
                        ? "bg-zinc-800/80 border-l-2 border-l-orange-500"
                        : "hover:bg-zinc-800/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {item.domain}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 text-[11px] text-zinc-500">
                        <span>{item.wordCount.toLocaleString()} words</span>
                        <span>•</span>
                        <span>{item.preset}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${item.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteCrawl(item.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-zinc-700/70 text-zinc-400 hover:text-red-400 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 flex flex-col gap-5">
          {/* Crawl Form */}
          <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4 sm:p-5">
            <form onSubmit={handleCrawlSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Globe className="h-4 w-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://www.firecrawl.dev or any public article/docs URL..."
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-orange-500"
                  />
                </div>

                <select
                  value={preset}
                  onChange={(e) =>
                    setPreset(e.target.value as ExtractionPreset)
                  }
                  aria-label="Extraction Preset"
                  className="px-3 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-200 focus:outline-none focus:border-orange-500"
                >
                  {PRESET_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  disabled={isCrawling || !urlInput.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950 font-medium text-sm transition cursor-pointer"
                >
                  {isCrawling ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Crawling...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Crawl &amp; Analyze
                    </>
                  )}
                </button>
              </div>

              {preset === "custom" && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="text-xs text-zinc-400 shrink-0">
                    Custom JSON keys:
                  </label>
                  <input
                    type="text"
                    value={customFields}
                    onChange={(e) => setCustomFields(e.target.value)}
                    placeholder="company, pricing, pros, cons"
                    className="flex-1 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-orange-500"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
                <span>
                  {PRESET_OPTIONS.find((p) => p.value === preset)?.hint}
                </span>
                <div className="flex items-center gap-1.5">
                  <span>Try:</span>
                  {SAMPLE_URLS.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      onClick={() => setUrlInput(sample.url)}
                      className="px-2 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-800 text-zinc-300 transition cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            </form>
          </section>

          {/* Error / AI Notice */}
          {errorBanner && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}

          {aiNotice && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{aiNotice}</span>
              </div>
              {selectedCrawl && (
                <button
                  type="button"
                  onClick={() => void handleReanalyze()}
                  disabled={isAnalyzing}
                  className="shrink-0 px-3 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium cursor-pointer"
                >
                  {isAnalyzing ? "Retrying..." : "Retry AI"}
                </button>
              )}
            </div>
          )}

          {/* Active Crawl Result */}
          {!selectedCrawl ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/20 p-12 text-center">
              <Flame className="h-8 w-8 text-orange-500 mx-auto mb-3" />
              <h3 className="text-base font-medium text-zinc-200">
                Turn any webpage into structured AI knowledge
              </h3>
              <p className="text-sm text-zinc-400 max-w-md mx-auto mt-1.5">
                Paste a URL above to extract clean Markdown, generate an AI
                brief &amp; structured JSON, and ask grounded questions about
                the page.
              </p>
            </div>
          ) : (
            <section className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 overflow-hidden flex flex-col">
              {/* Page Header */}
              <div className="p-4 sm:p-5 border-b border-zinc-800/80 flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="text-lg font-semibold text-zinc-100 break-words">
                      {selectedCrawl.title}
                    </h1>
                    <a
                      href={selectedCrawl.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-orange-400 hover:text-orange-300 mt-1 break-all"
                    >
                      {selectedCrawl.url}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleReanalyze()}
                    disabled={isAnalyzing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-600 bg-zinc-800/70 text-xs font-medium text-zinc-200 transition cursor-pointer disabled:opacity-50"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-orange-400" />
                    )}
                    Re-run AI ({preset})
                  </button>
                </div>

                {/* Metrics Bar */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5 text-zinc-500" />
                    {selectedCrawl.wordCount.toLocaleString()} words
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {selectedCrawl.readingTimeMinutes} min read
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-zinc-500" />
                    {selectedCrawl.linksCount} links
                  </span>
                </div>
              </div>

              {/* Tabs */}
              <div className="flex border-b border-zinc-800/80 px-4 gap-1 bg-zinc-950/40 overflow-x-auto">
                {(
                  [
                    { id: "brief", label: "AI Brief", icon: Sparkles },
                    { id: "json", label: "Structured JSON", icon: Braces },
                    { id: "markdown", label: "Clean Markdown", icon: FileText },
                    {
                      id: "qa",
                      label: `Ask the Page (${messages.length})`,
                      icon: MessageSquare,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap cursor-pointer ${
                        active
                          ? "border-orange-500 text-orange-400"
                          : "border-transparent text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div className="p-4 sm:p-5">
                {activeTab === "brief" && (
                  <div className="space-y-5">
                    {selectedCrawl.aiSummary ? (
                      <>
                        <div>
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                            Executive Summary
                          </h3>
                          <p className="text-sm text-zinc-200 leading-relaxed">
                            {selectedCrawl.aiSummary}
                          </p>
                        </div>

                        {selectedCrawl.keyTakeaways.length > 0 && (
                          <div>
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2.5">
                              Key Takeaways
                            </h3>
                            <ul className="space-y-2">
                              {selectedCrawl.keyTakeaways.map((point, idx) => (
                                <li
                                  key={idx}
                                  className="flex items-start gap-2.5 text-sm text-zinc-300"
                                >
                                  <span className="h-5 w-5 rounded-full bg-orange-500/15 text-orange-400 text-xs flex items-center justify-center shrink-0 mt-0.5">
                                    {idx + 1}
                                  </span>
                                  <span>{point}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-sm text-zinc-400 py-6 text-center">
                        <p>
                          AI brief has not been generated for this page yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleReanalyze()}
                          disabled={isAnalyzing}
                          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-500 text-zinc-950 text-xs font-medium cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Generate AI Brief
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "json" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-400">
                        Schema preset:{" "}
                        <strong className="text-zinc-200">
                          {selectedCrawl.preset}
                        </strong>
                      </span>
                      {selectedCrawl.structuredJson && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                "json",
                                JSON.stringify(
                                  selectedCrawl.structuredJson,
                                  null,
                                  2
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                          >
                            {copiedKey === "json" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            Copy JSON
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadFile(
                                `${selectedCrawl.domain}.json`,
                                JSON.stringify(
                                  selectedCrawl.structuredJson,
                                  null,
                                  2
                                ),
                                "application/json"
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            .json
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedCrawl.structuredJson ? (
                      <pre className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-emerald-300 overflow-x-auto max-h-[460px]">
                        {JSON.stringify(selectedCrawl.structuredJson, null, 2)}
                      </pre>
                    ) : (
                      <p className="text-sm text-zinc-400 py-6 text-center">
                        No structured JSON extracted yet. Click &ldquo;Re-run
                        AI&rdquo; once your API key is configured.
                      </p>
                    )}
                  </div>
                )}

                {activeTab === "markdown" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyText("md", selectedCrawl.markdown)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                      >
                        {copiedKey === "md" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Copy Markdown
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadFile(
                            `${selectedCrawl.domain}.md`,
                            selectedCrawl.markdown,
                            "text/markdown"
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .md
                      </button>
                    </div>

                    <pre className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300 whitespace-pre-wrap overflow-y-auto max-h-[460px] leading-relaxed">
                      {selectedCrawl.markdown}
                    </pre>
                  </div>
                )}

                {activeTab === "qa" && (
                  <div className="flex flex-col gap-4">
                    <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                      {messages.length === 0 ? (
                        <div className="text-center py-8 text-xs text-zinc-500">
                          Ask any question grounded in{" "}
                          <span className="text-zinc-300">
                            {selectedCrawl.domain}
                          </span>
                          &apos;s extracted content.
                        </div>
                      ) : (
                        messages.map((msg) => (
                          <div
                            key={msg.id}
                            className={`p-3 rounded-lg text-sm leading-relaxed ${
                              msg.role === "user"
                                ? "bg-orange-500/15 border border-orange-500/20 text-zinc-100 ml-8"
                                : "bg-zinc-950 border border-zinc-800 text-zinc-300 mr-8"
                            }`}
                          >
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                              {msg.role === "user" ? "You" : "CrawlIQ AI"}
                            </div>
                            <div className="whitespace-pre-wrap">
                              {msg.content}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <form
                      onSubmit={handleAskSubmit}
                      className="flex gap-2 pt-2 border-t border-zinc-800/80"
                    >
                      <input
                        type="text"
                        value={questionInput}
                        onChange={(e) => setQuestionInput(e.target.value)}
                        placeholder="Ask about pricing, tech stack, target users, or claims on this page..."
                        className="flex-1 px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-orange-500"
                      />
                      <button
                        type="submit"
                        disabled={isAsking || !questionInput.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 disabled:opacity-50 text-zinc-950 text-sm font-medium cursor-pointer"
                      >
                        {isAsking ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                        Ask
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
