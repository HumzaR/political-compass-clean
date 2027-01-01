"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { signOutUser } from "../../lib/signOut";

export default function SignOutButton({ className = "" }: { className?: string }) {
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");

  const handleClick = async () => {
    setStatus("busy");
    try {
      await signOutUser();
      // A full page load also clears the previous account from memory.
      window.location.assign("/");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={status === "busy"}
      className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 ${className}`}
    >
      <LogOut className="h-4 w-4 shrink-0" />
      <span>{status === "failed" ? "Couldn't sign out. Try again" : "Sign out"}</span>
    </button>
  );
}
