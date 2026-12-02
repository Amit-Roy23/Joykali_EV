"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Banknote, Landmark, Loader2, Pencil, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { api, dt, Notice, rupees } from "@/components/workflow";

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

/** Opening balance of each cash and bank account: what was in the cash box / bank on the start date. */
export default function OpeningBalancesPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const load = useCallback(() => {
    api<any>("/api/accounts/opening").then(setD).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  if (err && !d) return <Notice>{err}</Notice>;
  if (!d) return <Skeleton className="h-64" />;
  const active = d.accounts.filter((a: any) => a.status !== "CLOSED");
  const sum = (k: string) => active.filter((a: any) => a.kind === k).reduce((s: number, a: any) => s + a.openingBalance, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Accounts"
        title="Opening Balances"
        description="The cash in hand and the bank balance on the day you start using the software. The cash book and bank book start from these figures."
        actions={
          d.canManage && (
            <Link href="/accounts/books">
              <Button variant="outline" size="sm">
                <Plus className="h-4 w-4" /> Add a bank / cash account
              </Button>
            </Link>
          )
        }
      />
      {msg && (
        <Notice tone="success" className="mb-4">
          {msg}
        </Notice>
      )}
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <StatCard label="Opening cash" value={rupees(sum("CASH"))} icon={Banknote} />
        <StatCard label="Opening bank" value={rupees(sum("BANK"))} icon={Landmark} />
      </div>
      <div className="grid gap-3">
        {d.accounts.map((a: any) => (
          <Card key={a._id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-semibold">
                {a.kind === "CASH" ? <Banknote className="h-4 w-4 text-emerald-600" /> : <Landmark className="h-4 w-4 text-brand-600" />}
                {a.name}
                {a.isDefault && <Badge variant="info">Default</Badge>}
                {a.status === "CLOSED" && <Badge>Closed</Badge>}
              </p>
              <p className="text-xs text-slate-500">
                {a.kind === "BANK" ? `${a.bankName || "Bank"}${a.accountNo ? ` · A/C ${a.accountNo}` : ""} · ` : ""}
                {a.entries} entr{a.entries === 1 ? "y" : "ies"}
                {a.firstEntry ? ` from ${dt(a.firstEntry)}` : ""} · balance today <b>{rupees(a.balance)}</b>
              </p>
              {a.entriesBefore > 0 && <p className="mt-1 text-xs font-semibold text-amber-700">{a.entriesBefore} entr{a.entriesBefore === 1 ? "y is" : "ies are"} dated before the opening date and left out of the book — move the opening date back.</p>}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Opening on {dt(a.openingDate)}</p>
                <p className="font-display text-xl font-bold tabular">{rupees(a.openingBalance)}</p>
              </div>
              {d.canManage && (
                <Button size="sm" variant="outline" id={`ob-edit-${a.kind}-${a.isDefault ? "default" : a._id}`} onClick={() => setEdit(a)}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
      {edit && (
        <EditOpening
          a={edit}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            setEdit(null);
            setMsg(m);
            load();
          }}
        />
      )}
    </div>
  );
}

function EditOpening({ a, onClose, onSaved }: { a: any; onClose: () => void; onSaved: (m: string) => void }) {
  const [amount, setAmount] = useState(String(a.openingBalance / 100));
  const [date, setDate] = useState(a.openingDate);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/accounts/opening", { method: "PATCH", json: { id: a._id, openingRupees: amount, openingDate: date, note } });
      onSaved(`${a.name}: opening balance ₹${Number(amount).toLocaleString("en-IN")} on ${date}`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={`Opening balance — ${a.name}`} description={a.kind === "CASH" ? "Cash counted in the box on the start date." : "Balance on the bank statement at the end of the day before the start date (negative for an overdraft)."}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Opening balance ₹</Label>
            <Input id="ob-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(a.kind === "CASH" ? /[^\d.]/g : /[^\d.-]/g, ""))} />
          </div>
          <div className="space-y-1.5">
            <Label>As on (start date)</Label>
            <Input id="ob-date" type="date" value={date} max={a.firstEntry && a.firstEntry < today() ? a.firstEntry : today()} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        {a.firstEntry && <p className="text-xs text-slate-500">The first entry in this account is on {dt(a.firstEntry)}, so the start date must be on or before it.</p>}
        <div className="space-y-1.5">
          <Label>Note</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. as per bank statement / cash counted by cashier" />
        </div>
        {err && <Notice>{err}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button id="ob-save" disabled={busy || amount === "" || !date} onClick={save}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
