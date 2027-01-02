"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

// Search text that can start from the web address, like /products?q=rice
export function useUrlSearch() {
  const fromUrl = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(fromUrl);
  useEffect(() => { setQ(fromUrl); }, [fromUrl]);
  return [q, setQ] as const;
}