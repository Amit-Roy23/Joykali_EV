import { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { PayrollRun } from "@/models/PayrollRun";
import { PayrollEntry } from "@/models/PayrollEntry";
import {
  authenticateAndAuthorize,
  isValidId,
  jsonResponse,
  errorResponse,
} from "@/lib/apiHelper";
import { getScopeFilter } from "@/lib/rbac";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectToDatabase();
    const auth = await authenticateAndAuthorize(req);
    if (auth.error) return auth.error;

    const { id } = await params;
    if (!isValidId(id)) return errorResponse("Payroll run not found", 404);
    const run = await PayrollRun.findById(id)
      .populate("createdBy", "name employeeCode")
      .populate("approvedBy", "name employeeCode")
      .lean();

    if (!run) return errorResponse("Payroll run not found", 404);

    const scopeFilter = await getScopeFilter(auth.user, "payslips");
    const query: any = { payrollRun: run._id, ...scopeFilter };

    const entries = await PayrollEntry.find(query)
      .populate("employee", "name employeeCode role designation email phone")
      .sort({ "employee.role": 1, "employee.name": 1 })
      .lean();

    // staff set as "not on payroll" (Employees → HR), shown so nobody is missed by mistake
    const { User } = await import("@/models/User");
    const notOnPayroll = await User.find({ status: "ACTIVE", payrollExcluded: true }).select("name employeeCode designation payrollExcludedReason").sort({ name: 1 }).lean();

    return jsonResponse({
      run,
      entries,
      notOnPayroll,
    });
  } catch (error: any) {
    return errorResponse(error.message || "Failed to fetch payroll details", 500);
  }
}

