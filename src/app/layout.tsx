import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "GGC Member-Member",
  description: "Live scoring & betting for the GGC Member-Member tournament.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let isAdmin = false;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", user.id)
      .single();
    isAdmin = !!profile?.is_admin;
  }

  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold">
              <span className="inline-block h-3 w-3 rounded-full bg-fairway-600" />
              GGC Member-Member
            </Link>
            <nav className="flex items-center gap-3 text-sm">
              <Link className="hover:text-fairway-700" href="/events">Events</Link>
              {user && (
                <Link className="hover:text-fairway-700" href="/my-bets">My bets</Link>
              )}
              {isAdmin && (
                <Link className="hover:text-fairway-700" href="/admin">Admin</Link>
              )}
              {user ? (
                <form action="/auth/signout" method="post">
                  <button className="text-zinc-600 hover:text-zinc-900" type="submit">
                    Sign out
                  </button>
                </form>
              ) : (
                <Link className="btn btn-primary" href="/login">Sign in</Link>
              )}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
