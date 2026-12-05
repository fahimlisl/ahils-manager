import { configured } from "@/lib/auth";
import { Login } from "@/components/login";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  return <Login ready={configured()} expired={(await searchParams).expired === "1"} />;
}
