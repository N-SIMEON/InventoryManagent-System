"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { search, type SearchResult } from "@/lib/procurement";
import { Icon } from "./ui";

export default function SearchBox() {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [active, setActive] = useState(0); // the highlighted result
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const text = q.trim();

  // Wait until the user stops typing for 300 ms, then search (this is called "debounce")
  useEffect(() => {
    if (text.length < 2) { setResults([]); setLoading(false); setError(""); return; }
    let cancelled = false; // true = the user typed something newer, so ignore this answer
    setLoading(true); setError("");
    const timer = setTimeout(() => {
      search(text)
        .then((r) => { if (!cancelled) { setResults(r); setActive(0); } })
        .catch((e) => { if (!cancelled) { setResults([]); setError(e.message); } })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [text]);

  // Close the list when the user clicks somewhere else
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, []);

  const go = (r: SearchResult) => { setOpen(false); setQ(""); router.push(r.link); };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    if (results.length === 0 || loading) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % results.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + results.length) % results.length); }
    if (e.key === "Enter") go(results[active]);
  };

  return (
    <div className="relative flex-1 max-w-md" ref={boxRef}>
      <span className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-faint)" }}><Icon.search /></span>
      <input
        aria-label="Search everything" placeholder="Search products, customers, orders…" className="input pl-9"
        value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
      />
      {open && text.length >= 2 && (
        <div className="absolute left-0 right-0 top-full mt-2 card p-1.5 z-50 max-h-96 overflow-y-auto" style={{ boxShadow: "0 8px 24px rgba(16,24,40,.14)" }}>
          {loading ? <p className="px-3 py-2 text-sm" style={{ color: "var(--text-muted)" }}>Searching…</p>
            : error ? <p className="px-3 py-2 text-sm" style={{ color: "var(--red)" }}>{error}</p>
            : results.length === 0 ? <p className="px-3 py-2 text-sm" style={{ color: "var(--text-muted)" }}>Nothing found for “{text}”.</p>
            : results.map((r, i) => (
              <button key={r.kind + r.id} onClick={() => go(r)} onMouseEnter={() => setActive(i)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-md text-left text-sm"
                style={{ background: i === active ? "var(--surface-2)" : "transparent" }}>
                <span className="min-w-0">
                  <span className="block font-medium truncate">{r.title}</span>
                  <span className="block text-xs truncate" style={{ color: "var(--text-muted)" }}>{r.detail}</span>
                </span>
                <span className="text-xs shrink-0" style={{ color: "var(--text-faint)" }}>{r.kind}</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}