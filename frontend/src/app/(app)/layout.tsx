"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { AppSkeleton } from "@/components/Skeletons";
import { getToken, isTokenExpired } from "@/lib/session";

export default function AppGroupLayout({ children }: any) {
  const router = useRouter();
  const [ready, setReady] = useState(false); // true = we checked, and the user is logged in

  useEffect(() => {
    if (!getToken() || isTokenExpired()) router.replace("/login");
    else setReady(true);
  }, [router]);

  // If someone logs in or out in another tab, refresh this tab too
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === "token") window.location.reload(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

    if (!ready) return <AppSkeleton />;
  return <AppShell>{children}</AppShell>;
}