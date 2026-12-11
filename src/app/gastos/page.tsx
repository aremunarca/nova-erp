import { connection } from "next/server";
import { Suspense } from "react";
import { ExpensesModule } from "@/components/expenses-module";

async function ExpensesContent({
  searchParams,
}: {
  searchParams: Promise<{ nuevo?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const now = new Date();
  return (
    <ExpensesModule
      currentMonth={now.getUTCMonth() + 1}
      currentYear={now.getUTCFullYear()}
      openNewByDefault={params.nuevo === "1"}
      todayIso={now.toISOString().slice(0, 10)}
    />
  );
}

export default function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ nuevo?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="financial-page">
          <div className="reports-loading">Cargando gastos...</div>
        </div>
      }
    >
      <ExpensesContent searchParams={searchParams} />
    </Suspense>
  );
}
