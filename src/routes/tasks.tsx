import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel } from "@/components/app/bits";

export const Route = createFileRoute("/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks · CampusFest Growth Center" },
      { name: "description", content: "Tasks for the CampusFest attendee growth campaign." },
      { property: "og:title", content: "Tasks · CampusFest Growth Center" },
      { property: "og:description", content: "Tasks for the CampusFest attendee growth campaign." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="In progress" title="Tasks" />
      <Panel><p className="text-sm text-muted-foreground">This page is not built yet. Its numbers and calculations already exist and can be checked through the Growth Analyst.</p></Panel>
    </div>
  );
}
