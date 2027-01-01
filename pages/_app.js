// pages/_app.js
import "../styles/globals.css";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";

import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";

// Global providers your pages rely on
import { AnswersProvider } from "@/lib/answers";

// Sidebar (shown only when logged in)
import Sidebar from "@/components/Sidebar";

// Light theme as default (requires next-themes)
import { ThemeProvider } from "next-themes";

export default function MyApp({ Component, pageProps }) {
  const router = useRouter();
  const [user, setUser] = useState(undefined); // undefined = loading

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  // Redirect signed-in users from "/" -> "/feed"
  useEffect(() => {
    if (user === undefined) return;
    if (user && router.pathname === "/") router.replace("/feed");
  }, [user, router]);

  // Avoid flicker during initial auth check. Public pages (e.g. share cards)
  // opt out so they render on the server for link-preview crawlers.
  if (user === undefined && !Component.skipAuthGate) return null;

  const showSidebar = !!user;

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <AnswersProvider>
        <div className="min-h-screen w-full flex">
          {showSidebar ? (
            <div className="hidden md:block">
              <Sidebar accountLabel={user.email || user.displayName} />
            </div>
          ) : null}
          <main className="flex-1">
            <Component {...pageProps} />
          </main>
        </div>
      </AnswersProvider>
    </ThemeProvider>
  );
}
