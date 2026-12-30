import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { RegisterForm } from "./RegisterForm";

export const metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const auth = await getAuth();
  const sp = await searchParams;
  if (auth) redirect("/dashboard");
  return <RegisterForm defaultPlan={sp.plan} />;
}
