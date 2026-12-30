import { PostList } from "@/components/dashboard/PostList";

export const metadata = { title: "Drafts" };

export default function DraftsPage() {
  return <PostList view="drafts" />;
}
