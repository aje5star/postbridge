import { PostList } from "@/components/dashboard/PostList";

export const metadata = { title: "Published" };

export default function PublishedPage() {
  return <PostList view="published" />;
}
