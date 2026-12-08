import { connection } from "next/server";
import { Suspense } from "react";
import { FinancialSummaryModule } from "@/components/financial-summary-module";

async function FinancialSummaryContent() {
  await connection();
  const now = new Date();

  return (
    <FinancialSummaryModule
      currentMonth={now.getMonth() + 1}
      currentYear={now.getFullYear()}
    />
  );
}

export default function FinancialSummaryPage() {
  return (
    <Suspense
      fallback={
        <div className="financial-page">
          <div aria-label="Cargando resumen financiero" className="financial-chart-loading" role="status" />
        </div>
      }
    >
      <FinancialSummaryContent />
    </Suspense>
  );
}
