import { handle } from "@/lib/route";
import { payslipCandidates } from "@/services/payrollService";

/** ?year=&month= — everyone on the payroll, ticked unless left out of that month's run. */
export const GET = handle(async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const year = Number(sp.get("year"));
  const month = Number(sp.get("month"));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    const e: any = new Error("Choose the month");
    e.status = 400;
    throw e;
  }
  return payslipCandidates(year, month);
}, "payroll.view");
