import { connection } from "next/server";
import { Suspense } from "react";
import { StatisticsModule } from "@/components/statistics-module";

async function StatisticsContent() {
  await connection();
  const now = new Date();
  const initialFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const initialTo = now.toISOString().slice(0, 10);

  return <StatisticsModule initialFrom={initialFrom} initialTo={initialTo} />;
}

export default function StatisticsPage() {
  return (
    <Suspense
      fallback={
        <div className="statistics-page">
          <div aria-label="Cargando estadísticas" className="statistics-loading" role="status">
            <span />
            <span />
            <span />
          </div>
        </div>
      }
    >
      <StatisticsContent />
    </Suspense>
  );
}
