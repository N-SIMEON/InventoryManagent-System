"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getToken, isTokenExpired } from "./session";

// For pages only guests should see, like login and signup.
// A signed-in user is sent to the dashboard. Returns true while it is still checking.
export function useGuestOnly() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const check = () => {
      if (getToken() && !isTokenExpired()) router.replace("/dashboard");
      else setChecking(false);
    };
    check();
    // Runs when the user signs in from another tab
    window.addEventListener("storage", check);
    return () => window.removeEventListener("storage", check);
  }, [router]);

  return checking;
}