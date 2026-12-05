import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { gate } from "@/lib/auth";
import { cloudReady } from "@/lib/photos";
import { WorkspaceShell } from "@/components/workspace-shell";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export default async function WorkspacePage() {
  const jar = await cookies();
  const allowed = await gate(jar).catch(() => null);
  if (allowed === null)
    return (
      <main className="content">
        <h1 className="text-2xl font-bold">Workspace temporarily unavailable</h1>
        <p className="my-3">The workspace could not connect securely. Please try again.</p>
        <Link className="link-button" href="/workspace">
          Try again
        </Link>
      </main>
    );
  if (!allowed) redirect("/login");
  return <WorkspaceShell photosEnabled={cloudReady()} />;
}
