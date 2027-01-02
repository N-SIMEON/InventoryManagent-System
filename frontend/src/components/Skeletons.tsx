// Grey shapes that look like the real page. Shown while the page is loading.

export function PageSkeleton() {
  return (
    <div className="max-w-5xl mx-auto" role="status" aria-label="Loading">
      <div className="skeleton mb-3" style={{ width: 180, height: 12 }} />
      <div className="skeleton mb-6" style={{ width: 240, height: 28 }} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card p-4"><div className="skeleton" style={{ height: 40 }} /></div>)}
      </div>
      <div className="card p-4 space-y-4">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 18 }} />)}
      </div>
    </div>
  );
}

// The whole screen: sidebar, top bar and page
export function AppSkeleton() {
  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "var(--bg)" }}>
      <div className="hidden md:block w-60 shrink-0 border-r p-5 space-y-5" style={{ background: "var(--surface)" }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton" style={{ height: 18, width: i % 2 ? "60%" : "80%" }} />)}
      </div>
      <div className="flex-1">
        <div className="h-14 border-b" style={{ background: "var(--surface)" }} />
        <div className="px-4 md:px-8 py-6"><PageSkeleton /></div>
      </div>
    </div>
  );
}