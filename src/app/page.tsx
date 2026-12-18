import { detectAiProvider } from "@/lib/ai";
import { listCrawls } from "@/lib/db";
import CrawlWorkspace from "@/components/CrawlWorkspace";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialCrawls = listCrawls(30);
  const initialProvider = detectAiProvider();

  return (
    <CrawlWorkspace
      initialCrawls={initialCrawls}
      initialProvider={initialProvider}
    />
  );
}
