"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, FileMinus, FilePlus, HandCoins, X } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { useSession } from "@/components/layout/session";
import { api, dt, Notice, rupees, rupeesShort } from "@/components/workflow";
import { CancelEntry } from "@/components/supplierAccounts";
import { GiveAdvanceForm, StaffNoteForm } from "@/components/staffMoney";

/** Team advances, loans, expense claims and staff credit / debit notes. Managers check claims; BH + MP sign advances and claims in Approvals. */
export default function HrMoneyPage() {
  const { user, can } = useSession();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<"claims" | "advances" | "notes">("claims");
  const [notes, setNotes] = useState<any>(null);
  const [form, setForm] = useState<"" | "advance" | "CREDIT" | "DEBIT">("");
  const [cancel, setCancel] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    api<any>("/api/hr/advances").then(setD).catch((e) => setErr(e.message));
    api<any>("/api/hr/staff-notes").then(setNotes).catch(() => {});
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "notes" || t === "advances") setTab(t);
  }, []);
  const done = (m: string) => {
    setMsg(m);
    load();
  };
  if (!d) return err ? <Notice>{err}</Notice> : <Skeleton className="h-64" />;
  const canNote = !!notes?.canManage;
  const pendingNotes = (notes?.notes || []).filter((n: any) => n.status === "PENDING");
  const others = (x: any) => String(x.employee) !== String(user?.userId);
  const toCheck = d.claims.filter((c: any) => c.status === "SUBMITTED" && others(c));
  const active = d.advances.filter((a: any) => a.status === "ACTIVE");
  const verify = async (id: string, decision: "VERIFIED" | "REJECTED") => {
    setErr(null);
    try {
      await api(`/api/hr/claims/${id}`, { method: "POST", json: { decision, reason: reason[id] } });
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="People"
        title="Advances, claims & staff notes"
        description="Claims: the reporting manager or HR checks the bill, then the Business Head and the Managing Partner approve; approved amounts are paid with the next salary. Advances and loans need both approvals and are recovered from salary automatically. Staff credit / debit notes are added to / deducted from the next salary."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {d.canGive && (
              <Button variant="outline" id="open-give-advance" onClick={() => setForm("advance")}>
                <HandCoins className="h-4 w-4" /> Give advance / loan
              </Button>
            )}
            {canNote && (
              <>
                <Button variant="outline" id="open-staff-cn" onClick={() => setForm("CREDIT")}>
                  <FilePlus className="h-4 w-4" /> Credit note
                </Button>
                <Button variant="outline" id="open-staff-dn" onClick={() => setForm("DEBIT")}>
                  <FileMinus className="h-4 w-4" /> Debit note
                </Button>
              </>
            )}
            {can("approvals.sign") && (
              <Link href="/approvals" className="text-sm font-semibold text-brand-700">
                Open approvals →
              </Link>
            )}
          </div>
        }
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Claims to check" value={toCheck.length} tone="amber" />
        <StatCard label="With BH / MP" value={d.claims.filter((c: any) => c.status === "VERIFIED").length} tone="sky" />
        <StatCard label="Approved, unpaid" value={rupeesShort(d.claims.filter((c: any) => c.status === "APPROVED").reduce((s: number, c: any) => s + c.amount, 0))} sub="goes into next payroll" tone="emerald" />
        <StatCard label="Loans outstanding" value={rupeesShort(active.reduce((s: number, a: any) => s + a.balance, 0))} sub={`${active.length} active`} tone="brand" />
      </div>
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
        {(["claims", "advances", "notes"] as const).map((t) => (
          <button key={t} id={`money-tab-${t}`} onClick={() => setTab(t)} className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold", tab === t ? "bg-ink-900 text-white" : "text-slate-600")}>
            {t === "claims" ? "Expense claims" : t === "advances" ? "Advances & loans" : `Staff credit / debit notes${pendingNotes.length ? ` (${pendingNotes.length})` : ""}`}
          </button>
        ))}
      </div>
      {tab === "notes" ? (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Staff credit / debit notes</CardTitle>
            <CardDescription>Credit notes are added to the salary, debit notes deducted, in the payroll of the month shown. They are booked when that payroll is locked; until then a note can be cancelled.</CardDescription>
          </CardHeader>
          <ul className="divide-y divide-slate-100 border-t border-slate-100" id="staff-notes">
            {(notes?.notes || []).map((n: any) => (
              <li key={n._id} className={cn("flex flex-wrap items-center gap-2 px-4 py-3 text-sm", n.status === "CANCELLED" && "text-slate-400")}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    <span className={cn("mr-1 rounded-md px-1.5 py-0.5 text-[11px]", n.kind === "CREDIT" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")}>{n.kind === "CREDIT" ? "Credit note" : "Debit note"}</span>
                    {n.employeeName} · {rupees(n.amount)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {n.code} · {dt(n.date)} · {n.reason}
                    {n.narration ? ` · ${n.narration}` : ""} · {n.kind === "CREDIT" ? "paid with" : "deducted from"} the {n.startPeriod} salary
                    {n.balance > 0 && n.balance < n.amount ? ` · ${rupees(n.balance)} still to settle` : ""}
                    {n.byName ? ` · by ${n.byName}` : ""}
                    {n.cancelReason ? ` · cancelled: ${n.cancelReason}` : ""}
                  </p>
                </div>
                <StatusBadge status={n.status === "SETTLED" ? "PAID" : n.status} label={n.status === "PENDING" ? "NEXT PAYROLL" : n.status === "SETTLED" ? "SETTLED" : undefined} />
                {canNote && n.status === "PENDING" && !(n.applied || []).length && (
                  <Button size="sm" variant="ghost" onClick={() => setCancel(n)}>
                    Cancel
                  </Button>
                )}
              </li>
            ))}
            {(notes?.notes || []).length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No staff notes yet.</li>}
          </ul>
        </Card>
      ) : tab === "claims" ? (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100">
            {d.claims.map((c: any) => (
              <li key={c._id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {c.employeeName} · {rupees(c.amount)} · {c.category.toLowerCase().replace("_", " ")}
                    {c.kmTravelled ? ` · ${c.kmTravelled} km` : ""}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {c.code} · {c.date} · {c.description}
                    {c.verifiedByName ? ` · checked by ${c.verifiedByName}` : ""}
                    {c.rejectReason ? ` · ${c.rejectReason}` : ""}
                  </p>
                </div>
                {c.bill && (
                  <a className="text-xs font-semibold text-brand-700" href={`/api/files/${c.bill}`} target="_blank" rel="noreferrer">
                    Bill
                  </a>
                )}
                <StatusBadge status={c.status === "VERIFIED" ? "UNDER_REVIEW" : c.status} label={c.status === "VERIFIED" ? "WITH BH / MP" : undefined} />
                {c.status === "SUBMITTED" && others(c) && (
                  <span className="flex w-full items-center gap-2 sm:w-auto">
                    <Input id={`cr-${c._id}`} className="h-9 sm:w-40" placeholder="Reason to reject" value={reason[c._id] || ""} onChange={(e) => setReason({ ...reason, [c._id]: e.target.value })} />
                    <Button size="sm" variant="outline" onClick={() => verify(c._id, "REJECTED")}>
                      <X className="h-4 w-4" />
                    </Button>
                    <Button size="sm" onClick={() => verify(c._id, "VERIFIED")}>
                      <Check className="h-4 w-4" /> Checked
                    </Button>
                  </span>
                )}
              </li>
            ))}
            {d.claims.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No claims.</li>}
          </ul>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Advances & loans</CardTitle>
            <CardDescription>Instalments are deducted in payroll and booked when the payroll is locked.</CardDescription>
          </CardHeader>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {d.advances.map((a: any) => (
              <li key={a._id} className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {a.employeeName} · {a.kind === "LOAN" ? "Loan" : "Advance"} {rupees(a.amount)}
                    {a.kind === "LOAN" ? ` · ${rupees(a.emi)} × ${a.tenureMonths}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {a.code} · balance {rupees(a.balance)}
                    {a.startPeriod ? ` · recovering from ${a.startPeriod}` : ""} · {a.recoveries.length} instalment(s) recovered · {a.reason}
                    {a.enteredByName ? ` · entered by ${a.enteredByName}` : ""}
                  </p>
                </div>
                <StatusBadge status={a.status} />
              </li>
            ))}
            {d.advances.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">None.</li>}
          </ul>
        </Card>
      )}
      <GiveAdvanceForm open={form === "advance"} onClose={() => setForm("")} onSaved={(m) => (setTab("advances"), done(m))} me={user?.userId} />
      <StaffNoteForm kind="CREDIT" open={form === "CREDIT"} onClose={() => setForm("")} onSaved={(m) => (setTab("notes"), done(m))} reasons={notes?.reasons?.credit || []} me={user?.userId} />
      <StaffNoteForm kind="DEBIT" open={form === "DEBIT"} onClose={() => setForm("")} onSaved={(m) => (setTab("notes"), done(m))} reasons={notes?.reasons?.debit || []} me={user?.userId} />
      <CancelEntry
        open={!!cancel}
        title={cancel ? `Cancel ${cancel.kind === "CREDIT" ? "credit" : "debit"} note ${cancel.code}` : ""}
        onClose={() => setCancel(null)}
        onConfirm={async (reason) => {
          await api("/api/hr/staff-notes", { method: "PATCH", json: { id: cancel._id, reason } });
          done(`${cancel.code} cancelled`);
        }}
      />
    </div>
  );
}
