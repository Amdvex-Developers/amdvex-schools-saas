export default function TenantPortalLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-7 w-64 rounded-lg bg-secondary" />
        <div className="h-4 w-96 max-w-full rounded-md bg-secondary/70" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((card) => (
          <div
            key={card}
            className="h-28 rounded-xl border border-border bg-card"
          />
        ))}
      </div>
      <div className="h-80 rounded-xl border border-border bg-card" />
    </div>
  );
}

