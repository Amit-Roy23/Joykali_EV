import { handle } from "@/lib/route";
import { setPayslipList, skipPayrollEmployee } from "@/services/payrollService";

export const maxDuration = 60;

/** { employeeId, reason } leaves the employee out of this month's run; { employeeId, include: true } brings them back. */
export const POST = handle(async ({ req, user, params }) => {
  const b = await req.json();
  try {
    return await skipPayrollEmployee(params.id, String(b.employeeId || ""), user, { include: !!b.include, reason: b.reason });
  } catch (e: any) {
    if (typeof e?.status !== "number") e.status = 400;
    throw e;
  }
}, "payroll.adjust", "Failed to update the payroll run");

/** { skip: [{ employeeId, reason }] } — the whole no-payslip list for this run; the run is rebuilt. */
export const PUT = handle(async ({ req, user, params }) => {
  const b = await req.json();
  if (!Array.isArray(b.skip)) {
    const e: any = new Error("Send the list of people who get no payslip");
    e.status = 400;
    throw e;
  }
  return setPayslipList(params.id, user, b.skip.map((x: any) => ({ employeeId: String(x.employeeId || ""), reason: String(x.reason || "") })));
}, "payroll.adjust", "Failed to update the payroll run");
