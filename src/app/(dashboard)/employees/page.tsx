"use client";
import { useSession } from "@/components/layout/session";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Users, PlusCircle, Search, GitBranch, Eye, Shield } from "lucide-react";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { Notice } from "@/components/workflow";
import { Avatar, EmptyState, PageHeader, RoleBadge, Skeleton, ROLE_SOLID, ROLE_SHORT } from "@/components/ui/kit";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Modal } from "@/components/ui/modal";
import { ACCEPT, EMP_DOC_LABEL, PAN_OK, uploadEmployeeDoc } from "@/components/employeeDocs";
import { aadhaarValid } from "@/lib/docRules";
import { FileWarning } from "lucide-react";

const JOIN_DOCS = ["PHOTO", "AADHAAR", "PAN", "APPOINTMENT_LETTER"] as const;

export default function EmployeesListPage() {
  const { can } = useSession();
  const [employees, setEmployees] = useState<any[]>([]);
  const [managers, setManagers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New Employee Form State
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: "FEC",
    postId: "",
    outletId: "",
    warehouseId: "",
    reportsTo: "",
    designation: "Field Sales Executive",
    joiningDate: new Date().toISOString().split("T")[0],
    password: "",
    confirmPassword: "",
    mustChangePassword: true,
    salary: {
      basic: 18000,
      hra: 6000,
      conveyance: 3000,
      otherAllowances: 1000,
      fixedDeductions: {
        pf: true,
        esi: false,
        professionalTax: true,
      },
      bankDetails: {
        accountNo: "",
        ifsc: "",
        bankName: "",
      },
      pan: "",
    },
  });
  const [submitting, setSubmitting] = useState(false);
  // Joining papers chosen in the form; uploaded right after the employee is created.
  const [joinDocs, setJoinDocs] = useState<Record<string, File | null>>({});
  const [aadhaarNo, setAadhaarNo] = useState("");
  const [gaps, setGaps] = useState<any>(null);
  const [showGaps, setShowGaps] = useState(false);
  useEffect(() => {
    if (!can("employee.manage") && !can("hr.manage")) return;
    fetch("/api/hr/documents/gaps")
      .then((r) => r.json())
      .then((r) => r.success && setGaps(r.data))
      .catch(() => {});
  }, []);
  const [postData, setPostData] = useState<any>(null);
  useEffect(() => {
    fetch("/api/posts")
      .then((r) => r.json())
      .then((r) => r.success && setPostData(r.data))
      .catch(() => {});
  }, []);
  // ?add=<postId>: open Add employee with that post chosen.
  // ?addFor=<leaverId>: the new joiner replaces someone — same post and manager, then back to the hand-over.
  const [replaces, setReplaces] = useState<any>(null);
  useEffect(() => {
    if (!postData) return;
    const sp = new URLSearchParams(window.location.search);
    const pick = (postId: string, extra: any = {}) => {
      const p = postData.posts.find((x: any) => x._id === postId && x.active);
      if (!p) return;
      setForm((f) => ({ ...f, postId: p._id, role: p.accessRole, designation: p.name, outletId: "", warehouseId: "", ...extra }));
      setFormError(null);
      setIsModalOpen(true);
    };
    if (sp.get("add")) pick(sp.get("add")!);
    else if (sp.get("addFor")) {
      fetch(`/api/employees/${sp.get("addFor")}`)
        .then((r) => r.json())
        .then((r) => {
          const u = r.success && r.data?.user;
          if (!u) return;
          setReplaces(u);
          pick(String(u.post?._id || u.post || ""), {
            reportsTo: String(u.reportsTo?._id || ""),
            outletId: String(u.outlet?._id || ""),
            warehouseId: String(u.warehouse?._id || ""),
          });
        })
        .catch(() => {});
    }
  }, [postData]);
  const chosenPost = postData?.posts.find((p: any) => p._id === form.postId);

  const fetchEmployees = () => {
    setLoading(true);
    const postFilter = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("post") || "" : "";
    fetch(`/api/employees?limit=100&search=${encodeURIComponent(search)}&role=${role}${postFilter ? `&post=${postFilter}` : ""}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setEmployees(res.data);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchEmployees();
    fetch("/api/employees?limit=100")
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setManagers(res.data);
      });
  }, [role]);

  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.password !== form.confirmPassword) {
      setFormError("The two passwords do not match");
      return;
    }
    if (joinDocs.AADHAAR && !aadhaarValid(aadhaarNo)) {
      setFormError("Enter a valid 12-digit Aadhaar number for the Aadhaar card (or remove the file)");
      return;
    }
    if (joinDocs.PAN && !PAN_OK(form.salary.pan)) {
      setFormError("Enter the PAN (ABCDE1234F) — it is saved with the PAN card");
      return;
    }
    setSubmitting(true);
    try {
      const { confirmPassword, ...body } = form;
      void confirmPassword;
      const res = await fetch("/api/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.error || "Failed to add the employee");
        setSubmitting(false);
        return;
      }
      // Joining papers: uploaded one by one; a failure does not undo the new employee.
      const failed: string[] = [];
      let uploaded = 0;
      for (const t of JOIN_DOCS) {
        const f = joinDocs[t];
        if (!f) continue;
        try {
          await uploadEmployeeDoc(data.data._id, t, f, t === "AADHAAR" ? aadhaarNo : t === "PAN" ? form.salary.pan : "");
          uploaded++;
        } catch (x: any) {
          failed.push(`${EMP_DOC_LABEL[t]}: ${x.message}`);
        }
      }
      const docNote = failed.length ? ` Not uploaded — ${failed.join("; ")}. Upload from their profile → HR tab.` : uploaded ? ` ${uploaded} document${uploaded > 1 ? "s" : ""} uploaded.` : " No documents yet — upload them from their profile → HR tab.";
      setJoinDocs({});
      setAadhaarNo("");
      setIsModalOpen(false);
      setSubmitting(false);
      if (replaces && data.data?._id) {
        if (failed.length) alert(docNote.trim());
        // straight back to the hand-over with the new joiner chosen
        window.location.href = `/employees/posts?handover=${replaces._id}&to=${data.data._id}`;
        return;
      }
      setCreated(
        `${form.name} added. Login: ${form.email} with the password you set${form.mustChangePassword ? " — they will be asked to choose their own at the first sign-in" : ""}.${docNote}`
      );
      setForm((f) => ({ ...f, name: "", email: "", phone: "", password: "", confirmPassword: "" }));
      fetchEmployees();
    } catch (err: any) {
      setFormError(err.message);
      setSubmitting(false);
    }
  };

  const ROLES = [
    { id: "", label: "Everyone" },
    { id: "FEC", label: "FSE" },
    { id: "ASM", label: "ASM" },
    { id: "BUSINESS_HEAD", label: "BH" },
    { id: "MANAGING_PARTNER", label: "MP" },
    { id: "ADMIN", label: "Admin" },
    { id: "HR_MANAGER", label: "HR" },
    { id: "ACCOUNTANT", label: "Accounts" },
    { id: "STORE_MANAGER", label: "Store" },
    { id: "OUTLET", label: "Showroom" },
    { id: "STAFF", label: "Staff" },
  ];

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="People"
        title="Employees"
        description={`${employees.length} people · codes, roles, reporting lines and salary structures`}
        actions={
          <>
            {gaps && gaps.rows.length > 0 && (
              <Button size="sm" variant="outline" id="doc-gaps" onClick={() => setShowGaps(true)}>
                <FileWarning className="h-4 w-4 text-amber-600" /> Documents due ({gaps.rows.length})
              </Button>
            )}
            <Link href="/employees/tree">
              <Button size="sm" variant="outline">
                <GitBranch className="h-4 w-4" /> Org chart
              </Button>
            </Link>
            {can("employee.manage") && (
              <Button size="sm" onClick={() => (setFormError(null), setCreated(null), setIsModalOpen(true))}>
                <PlusCircle className="h-4 w-4" /> Add employee
              </Button>
            )}
          </>
        }
      />

      {created && (
        <Notice tone="success" className="mb-4">
          {created}
        </Notice>
      )}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            fetchEmployees();
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code or email — press Enter" className="pl-9" />
        </form>
        <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {ROLES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRole(r.id)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                role === r.id ? cn(ROLE_SOLID[r.id] || ROLE_SOLID[""], "shadow-sm") : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : employees.length === 0 ? (
        <Card>
          <EmptyState icon={Users} title="No employees match" />
        </Card>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {employees.map((emp) => (
              <li key={emp._id}>
                <Link href={`/employees/${emp._id}`} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-card active:bg-slate-50">
                  <Avatar name={emp.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{emp.name}</p>
                    <p className="truncate font-mono text-[11px] text-slate-500">{emp.employeeCode}</p>
                    {emp.reportsTo && <p className="truncate text-[11px] text-slate-500">Reports to {emp.reportsTo.name}</p>}
                    {emp.territories?.length > 0 && <p className="truncate text-[11px] text-brand-700">📍 {emp.territories.map((t: any) => t.name).join(", ")}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <RoleBadge role={emp.role} short />
                    {emp.status !== "ACTIVE" && <StatusBadge status={emp.status} />}
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <Card className="hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Reports to</TableHead>
                  <TableHead>Area</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((emp) => (
                  <TableRow key={emp._id} className="cursor-pointer" onClick={() => (window.location.href = `/employees/${emp._id}`)}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar name={emp.name} size="sm" />
                        <div className="min-w-0">
                          <Link href={`/employees/${emp._id}`} className="font-semibold text-slate-900 hover:text-brand-700">
                            {emp.name}
                          </Link>
                          <p className="truncate text-[11px] text-slate-500">{emp.designation}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold text-brand-700">{emp.employeeCode}</TableCell>
                    <TableCell>
                      <RoleBadge role={emp.role} />
                    </TableCell>
                    <TableCell className="text-slate-700">{emp.reportsTo?.name || <span className="text-slate-400">—</span>}</TableCell>
                    <TableCell className="max-w-[200px] text-xs text-slate-600">
                      {emp.territories?.length ? (
                        emp.territories.map((t: any) => t.name).join(", ")
                      ) : ["ASM", "FEC"].includes(emp.role) ? (
                        <span className="text-amber-600">Not assigned</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <p className="text-xs text-slate-700">{emp.email}</p>
                      <p className="text-[11px] text-slate-500">{emp.phone}</p>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={emp.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </>
      )}

      {showGaps && gaps && (
        <Modal isOpen onClose={() => setShowGaps(false)} title="Employee documents due" description={`${gaps.complete} of ${gaps.total} active employees have photo, Aadhaar, PAN and appointment letter on file and verified.`} maxWidth="2xl">
          <ul className="divide-y divide-slate-100 text-sm" id="gaps-list">
            {gaps.rows.map((r: any) => (
              <li key={r._id} className="flex flex-wrap items-center gap-2 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {r.name} <span className="font-mono text-xs text-slate-500">{r.employeeCode}</span>
                  </p>
                  <p className="text-xs">
                    {r.missing.length > 0 && <span className="text-rose-600">Missing: {r.missing.join(", ")}</span>}
                    {r.missing.length > 0 && r.pending.length > 0 && " · "}
                    {r.pending.length > 0 && <span className="text-amber-700">Waiting for HR: {r.pending.join(", ")}</span>}
                  </p>
                </div>
                <Link href={`/employees/${r._id}#emp-docs`} className="text-xs font-semibold text-brand-700">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={replaces ? `New joiner replacing ${replaces.name}` : "Onboard New Employee"}
        description={replaces ? `Same post and manager as ${replaces.name}. After saving you go straight to the hand-over of their areas, team and dealers.` : "Creates employee account, code, reporting manager, and salary structure"}
        maxWidth="2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Full Name *</Label>
              <Input
                required
                placeholder="e.g. Ramesh Kumar"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Email (Username) *</Label>
              <Input
                type="email"
                required
                placeholder="ramesh@joykali.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label>Phone (10 Digits) *</Label>
              <Input
                required
                placeholder="9876543210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Post *</Label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-sm focus:ring-2 focus:ring-brand-500 font-semibold"
                value={form.postId}
                onChange={(e) => {
                  const p = postData?.posts.find((x: any) => x._id === e.target.value);
                  setForm({ ...form, postId: e.target.value, role: p?.accessRole || form.role, designation: p?.name || form.designation, outletId: "", warehouseId: "" });
                }}
              >
                <option value="">Choose…</option>
                {(postData?.posts || [])
                  .filter((p: any) => p.active && postData.levels.some((l: any) => l.role === p.accessRole && l.allowed))
                  .map((p: any) => (
                    <option key={p._id} value={p._id}>
                      {p.name} (JKE-{p.code}-…)
                    </option>
                  ))}
              </select>
              <Link href="/employees/posts" className="mt-1 inline-block text-[11px] font-semibold text-brand-700">
                + New post
              </Link>
            </div>
            <div>
              <Label>Designation *</Label>
              <Input
                required
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>

          {chosenPost && (
            <p className="-mt-1 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <b>Access:</b> {postData.levels.find((l: any) => l.role === chosenPost.accessRole)?.means}
            </p>
          )}
          {form.role === "OUTLET" && chosenPost && (
            <div>
              <Label>Showroom *</Label>
              <select className="mt-1 w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-sm" value={form.outletId} onChange={(e) => setForm({ ...form, outletId: e.target.value })}>
                <option value="">Choose the showroom…</option>
                {postData.outlets.map((o: any) => (
                  <option key={o._id} value={o._id}>
                    {o.name}, {o.city}
                  </option>
                ))}
              </select>
            </div>
          )}
          {form.role === "STORE_MANAGER" && chosenPost && (
            <div>
              <Label>Warehouse *</Label>
              <select className="mt-1 w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-sm" value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}>
                <option value="">Choose the warehouse…</option>
                {postData.warehouses.map((w: any) => (
                  <option key={w._id} value={w._id}>
                    {w.name}, {w.city}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Reports To (Manager)</Label>
              <select
                className="mt-1 w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-sm focus:ring-2 focus:ring-brand-500"
                value={form.reportsTo}
                onChange={(e) => setForm({ ...form, reportsTo: e.target.value })}
              >
                <option value="">-- No Direct Manager --</option>
                {managers.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name} ({m.employeeCode}) • {m.designation || ROLE_SHORT[m.role] || m.role}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Joining Date *</Label>
              <Input
                type="date"
                required
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className="mt-1"
              />
            </div>
          </div>

          {/* Login */}
          <div className="space-y-3 rounded-lg border border-brand-100 bg-brand-50/50 p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-900">Login</p>
            <p className="text-xs text-slate-600">They sign in with the email above and this password.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label>Password *</Label>
                <Input id="emp-password" type="password" autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Password again *</Label>
                <Input id="emp-password2" type="password" autoComplete="new-password" required value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="mt-1" />
              </div>
            </div>
            <p className={`text-xs ${form.password && (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) ? "text-rose-600" : "text-slate-500"}`}>At least 8 characters, with letters and numbers.</p>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={form.mustChangePassword} onChange={(e) => setForm({ ...form, mustChangePassword: e.target.checked })} /> Ask them to choose their own password at the first sign-in
            </label>
          </div>

          {/* Salary Structure Section */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Monthly Salary Structure (₹)
            </p>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <Label>Basic Pay (₹)</Label>
                <Input
                  type="number"
                  value={form.salary.basic}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: { ...form.salary, basic: Number(e.target.value) },
                    })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>HRA (₹)</Label>
                <Input
                  type="number"
                  value={form.salary.hra}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: { ...form.salary, hra: Number(e.target.value) },
                    })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Conveyance (₹)</Label>
                <Input
                  type="number"
                  value={form.salary.conveyance}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: { ...form.salary, conveyance: Number(e.target.value) },
                    })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Other (₹)</Label>
                <Input
                  type="number"
                  value={form.salary.otherAllowances}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: { ...form.salary, otherAllowances: Number(e.target.value) },
                    })
                  }
                  className="mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>PAN *</Label>
                <Input
                  required
                  placeholder="ABCDE1234F"
                  value={form.salary.pan}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: { ...form.salary, pan: e.target.value.toUpperCase() },
                    })
                  }
                  className="mt-1 font-mono uppercase"
                />
              </div>
              <div>
                <Label>Bank A/C Number</Label>
                <Input
                  value={form.salary.bankDetails.accountNo}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: {
                        ...form.salary,
                        bankDetails: {
                          ...form.salary.bankDetails,
                          accountNo: e.target.value,
                        },
                      },
                    })
                  }
                  className="mt-1"
                />
              </div>
              <div>
                <Label>IFSC Code</Label>
                <Input
                  value={form.salary.bankDetails.ifsc}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: {
                        ...form.salary,
                        bankDetails: {
                          ...form.salary.bankDetails,
                          ifsc: e.target.value.toUpperCase(),
                        },
                      },
                    })
                  }
                  className="mt-1 font-mono uppercase"
                  placeholder="SBIN0001234"
                  required
                />
              </div>
              <div>
                <Label>Bank Name</Label>
                <Input
                  value={form.salary.bankDetails.bankName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      salary: {
                        ...form.salary,
                        bankDetails: { ...form.salary.bankDetails, bankName: e.target.value },
                      },
                    })
                  }
                  className="mt-1"
                  placeholder="State Bank of India"
                  required
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3" id="join-docs">
            <p className="text-sm font-semibold">Joining documents</p>
            <p className="mb-3 text-xs text-slate-500">Kept for PF, ESI and audits. PDF, JPG or PNG up to 4 MB (phone photos are made smaller). You can also add them later from the profile.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {JOIN_DOCS.map((t) => (
                <div key={t}>
                  <Label>{EMP_DOC_LABEL[t]}</Label>
                  <Input id={`jd-${t}`} type="file" accept={t === "PHOTO" ? "image/*" : ACCEPT} className="mt-1" onChange={(e) => setJoinDocs({ ...joinDocs, [t]: e.target.files?.[0] || null })} />
                  {t === "AADHAAR" && (
                    <Input
                      id="jd-aadhaar-no"
                      className="mt-1.5 font-mono"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="Aadhaar number (12 digits)"
                      value={aadhaarNo}
                      onChange={(e) => setAadhaarNo(e.target.value.replace(/\D/g, ""))}
                    />
                  )}
                  {t === "AADHAAR" && aadhaarNo.length === 12 && !aadhaarValid(aadhaarNo) && <p className="mt-1 text-[11px] text-rose-600">This Aadhaar number is not valid — check the digits</p>}
                  {t === "PAN" && <p className="mt-1 text-[11px] text-slate-500">PAN number: {form.salary.pan || "enter it under Salary above"}</p>}
                </div>
              ))}
            </div>
          </div>

          {formError && <Notice>{formError}</Notice>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-brand-600 hover:bg-brand-500 text-white"
            >
              {submitting ? "Onboarding..." : "Onboard Employee"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

