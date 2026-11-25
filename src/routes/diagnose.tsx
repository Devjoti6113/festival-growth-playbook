import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel } from "@/components/app/bits";

export const Route = createFileRoute("/diagnose")({
  head: () => ({
    meta: [
      { title: "Diagnose · CampusFest Growth Center" },
      { name: "description", content: "Diagnose for the CampusFest attendee growth campaign." },
      { property: "og:title", content: "Diagnose · CampusFest Growth Center" },
      { property: "og:description", content: "Diagnose for the CampusFest attendee growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="In progress" title="Diagnose" />
      <Panel><p className="text-sm text-muted-foreground">This page is not built yet. Its numbers and calculations already exist and can be checked through the Growth Analyst.</p></Panel>
    </div>
  );
}
