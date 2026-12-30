import { PostList } from "@/components/dashboard/PostList";

export const metadata = { title: "Scheduled" };

export default function ScheduledPage() {
  return (
    <div>
      <PostList view="scheduled" />
      <div className="mt-10">
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold mb-3">Failed jobs</h2>
        <PostList view="failed" showSearch={false} />
      </div>
    </div>
  );
}
