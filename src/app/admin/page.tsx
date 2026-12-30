import { requireAdmin } from "@/lib/auth";
import { AdminClient } from "@/components/admin/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const auth = await requireAdmin();
  return <AdminClient adminUserId={auth.user.id} />;
}
