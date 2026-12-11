import { connection } from "next/server";
import { Suspense } from "react";
import { ReportsModule } from "@/components/reports-module";

async function ReportsContent() {
  await connection();
  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const today = now.toISOString().slice(0, 10);

  return (
    <ReportsModule
      defaultFrom={`${startOfMonth}T00:00`}
      defaultTo={`${today}T23:59`}
    />
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="reports-page">
          <div className="reports-loading">Cargando reporte...</div>
        </div>
      }
    >
      <ReportsContent />
    </Suspense>
  );
}
