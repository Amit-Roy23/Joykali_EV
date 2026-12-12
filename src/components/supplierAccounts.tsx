"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";
import { Field } from "@/components/network";
import { today } from "@/components/payments";

const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const BANK_MODES: Array<[string, string]> = [
  ["NEFT", "NEFT"],
  ["RTGS", "RTGS"],
  ["IMPS", "IMPS"],
  ["UPI", "UPI"],
  ["CHEQUE", "Cheque"],
];
const money = (s: string) => s.replace(/[^\d.]/g, "");

/** Suppliers for pickers (active first). */
function useSuppliers(enabled: boolean) {
  const [list, setList] = useState<any[]>([]);
  useEffect(() => {
    if (!enabled) return;
    api<any>("/api/suppliers")
      .then((d) => setList((Array.isArray(d) ? d : d?.suppliers || []).filter((s: any) => s.isActive !== false)))
      .catch(() => {});
  }, [enabled]);
  return list;
}

/** A supplier's unpaid bills (to set a payment / credit note against one). */
function useUnpaid(supplierId: string) {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    setD(null);
    if (!supplierId) return;
    api<any>(`/api/suppliers/${supplierId}/statement`).then(setD).catch(() => {});
  }, [supplierId]);
  return d;
}

function SupplierPick({ value, onChange, list }: { value: string; onChange: (v: string) => void; list: any[] }) {
  return (
    <select id="sp-supplier" className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose supplier…</option>
      {list.map((s) => (
        <option key={s._id} value={s._id}>
          {s.name}
          {s.city ? ` · ${s.city}` : ""}
        </option>
      ))}
    </select>
  );
}

function BillPick({ id, value, onChange, unpaid, label = "Set against" }: { id: string; value: string; onChange: (v: string) => void; unpaid: any[]; label?: string }) {
  return (
    <Field label={label} className="sm:col-span-2">
      <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Oldest unpaid bills first</option>
        {unpaid.map((b) => (
          <option key={b._id} value={b._id}>
            {b.purchaseCode} · inv {b.invoiceNumber} · {b.invoiceDate} · due {rs(b.due)}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Pay a supplier: from a cash / bank account; set against the oldest bills or a chosen bill; extra stays as advance. */
export function SupplierPaymentForm({ open, onClose, onSaved, supplier }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; supplier?: { id: string; name: string } }) {
  const suppliers = useSuppliers(open && !supplier);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sid = supplier?.id || v.supplierId || "";
  const st = useUnpaid(open ? sid : "");
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ supplierId: supplier?.id || "", amount: "", accountId: "", mode: "NEFT", utr: "", date: today(), purchaseId: "", narration: "" });
    api<any>("/api/accounts/meta").then((m) => setAccounts((m.accounts || []).filter((a: any) => a.status !== "CLOSED"))).catch(() => {});
  }, [open, supplier]);
  useEffect(() => {
    if (accounts.length && !accounts.some((a) => a._id === v.accountId)) setV((x: any) => ({ ...x, accountId: (accounts.find((a) => a.kind === "BANK" && a.isDefault) || accounts[0])._id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts]);
  const acct = accounts.find((a) => a._id === v.accountId);
  const isCash = acct?.kind === "CASH";
  const due = st?.totals?.balance ?? null;
  const amt = Math.round(Number(v.amount || 0) * 100);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/supplier-payments", { method: "POST", json: { supplierId: sid, amountRupees: v.amount, date: v.date, accountId: v.accountId, mode: isCash ? "CASH" : v.mode, utr: isCash ? "" : v.utr, purchaseId: v.purchaseId || null, narration: v.narration } });
      onSaved(`Payment ${r.entry.code} recorded${r.advance > 0 ? ` — ${rs(r.advance)} kept as advance with the supplier` : ""}`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title={supplier ? `Pay ${supplier.name}` : "Pay a supplier"} description="Set against the oldest unpaid bills first (or the bill you choose). Anything extra stays as an advance and is used on the next bill." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        {!supplier && (
          <Field label="Supplier" className="sm:col-span-2">
            <SupplierPick value={v.supplierId || ""} onChange={(x) => setV({ ...v, supplierId: x, purchaseId: "" })} list={suppliers} />
          </Field>
        )}
        {st && (
          <p className="text-xs text-slate-600 sm:col-span-2" id="sp-due">
            Owed now: <b>{rs(Math.max(0, st.totals.balance))}</b>
            {st.totals.balance < 0 ? ` · advance with supplier ${rs(-st.totals.balance)}` : ""} · {st.unpaid.length} unpaid bill(s)
          </p>
        )}
        <Field label="Amount paid (₹)">
          <Input id="sp-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        <Field label="Date paid">
          <Input id="sp-date" type="date" max={today()} value={v.date || ""} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field label="Paid from">
          <select id="sp-acc" className="field" value={v.accountId || ""} onChange={(e) => setV({ ...v, accountId: e.target.value })}>
            {accounts.map((a) => (
              <option key={a._id} value={a._id}>
                {a.name} ({a.kind === "CASH" ? "cash" : "bank"})
              </option>
            ))}
          </select>
        </Field>
        {!isCash ? (
          <Field label="Mode">
            <select id="sp-mode" className="field" value={v.mode || "NEFT"} onChange={(e) => setV({ ...v, mode: e.target.value })}>
              {BANK_MODES.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div />
        )}
        {!isCash && (
          <Field label={v.mode === "CHEQUE" ? "Cheque number" : "UTR / transaction ref."} className="sm:col-span-2">
            <Input id="sp-utr" value={v.utr || ""} onChange={(e) => setV({ ...v, utr: e.target.value.toUpperCase().replace(/\s/g, "") })} />
          </Field>
        )}
        {st && st.unpaid.length > 0 && <BillPick id="sp-bill" value={v.purchaseId || ""} onChange={(x) => setV({ ...v, purchaseId: x })} unpaid={st.unpaid} />}
        <Field label="Narration (optional)" className="sm:col-span-2">
          <Input id="sp-nar" value={v.narration || ""} onChange={(e) => setV({ ...v, narration: e.target.value })} />
        </Field>
      </div>
      {due != null && amt > Math.max(0, due) && amt > 0 && <Notice tone="warning" className="mt-3">{rs(amt - Math.max(0, due))} more than is owed — it will stay as an advance with the supplier.</Notice>}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="sp-save" disabled={busy || !sid || !Number(v.amount)} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Record payment
        </Button>
      </div>
    </Modal>
  );
}

/** A credit note received from a supplier: reduces what we owe. */
export function SupplierCreditNoteForm({ open, onClose, onSaved, supplier, reasons }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; supplier?: { id: string; name: string }; reasons: string[] }) {
  const suppliers = useSuppliers(open && !supplier);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sid = supplier?.id || v.supplierId || "";
  const st = useUnpaid(open ? sid : "");
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ supplierId: supplier?.id || "", supplierRef: "", amount: "", gst: "", reason: reasons[0] || "", date: today(), purchaseId: "", narration: "" });
  }, [open, supplier, reasons]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/credit-notes", { method: "POST", json: { side: "supplier", supplierId: sid, supplierRef: v.supplierRef, amountRupees: v.amount, gstRupees: v.gst, reason: v.reason, date: v.date, purchaseId: v.purchaseId || null, narration: v.narration } });
      onSaved(`Credit note ${r.entry.code} recorded${r.unused > 0 ? ` — ${rs(r.unused)} will be used on the next bill` : ""}`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title={supplier ? `Credit note from ${supplier.name}` : "Credit note received from a supplier"} description="Enter the supplier's credit note. It reduces what we owe them — set against the bill it is for, or the oldest bill." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        {!supplier && (
          <Field label="Supplier" className="sm:col-span-2">
            <SupplierPick value={v.supplierId || ""} onChange={(x) => setV({ ...v, supplierId: x, purchaseId: "" })} list={suppliers} />
          </Field>
        )}
        <Field label="Supplier's credit note no.">
          <Input id="scn-ref" value={v.supplierRef || ""} onChange={(e) => setV({ ...v, supplierRef: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Date on the credit note">
          <Input id="scn-date" type="date" max={today()} value={v.date || ""} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field label="Total amount with GST (₹)">
          <Input id="scn-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        <Field label="GST in it (₹, optional)">
          <Input id="scn-gst" inputMode="decimal" value={v.gst || ""} onChange={(e) => setV({ ...v, gst: money(e.target.value) })} />
        </Field>
        <Field label="Reason" className="sm:col-span-2">
          <select id="scn-reason" className="field" value={v.reason || ""} onChange={(e) => setV({ ...v, reason: e.target.value })}>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        {st && st.unpaid.length > 0 && <BillPick id="scn-bill" value={v.purchaseId || ""} onChange={(x) => setV({ ...v, purchaseId: x })} unpaid={st.unpaid} label="For bill" />}
        <Field label={v.reason === "Other" ? "What is it for?" : "Details (optional)"} className="sm:col-span-2">
          <Input id="scn-nar" value={v.narration || ""} onChange={(e) => setV({ ...v, narration: e.target.value })} placeholder="e.g. 2 controllers faulty in JKP-…" />
        </Field>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="scn-save" disabled={busy || !sid || !Number(v.amount) || !v.supplierRef} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save credit note
        </Button>
      </div>
    </Modal>
  );
}

/** A credit note given to a dealer / distributor: they owe that much less. */
export function PartnerCreditNoteForm({ open, onClose, onSaved, party, reasons }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; party?: { type: "DEALER" | "DISTRIBUTOR"; id: string; name: string }; reasons: string[] }) {
  const [parties, setParties] = useState<Array<{ type: string; id: string; name: string }>>([]);
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ party: party ? `${party.type}:${party.id}` : "", amount: "", gst: "", reason: reasons[0] || "", date: today(), against: "", narration: "" });
    if (!party) api<any>("/api/payments/parties").then(setParties).catch(() => {});
  }, [open, party, reasons]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const [type, id] = String(v.party || "").split(":");
      if (!type || !id) throw new Error("Choose the dealer or distributor");
      const r = await api<any>("/api/credit-notes", { method: "POST", json: { side: "partner", partyType: type, partyId: id, amountRupees: v.amount, gstRupees: v.gst, reason: v.reason, date: v.date, against: v.against, narration: v.narration } });
      onSaved(`Credit note ${r.reference} given`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title={party ? `Credit note to ${party.name}` : "Give a credit note"} description="For a defect, rate difference, scheme or goods returned. The partner's account is credited at once and they are told." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        {!party && (
          <Field label="To" className="sm:col-span-2">
            <select id="pcn-party" className="field" value={v.party || ""} onChange={(e) => setV({ ...v, party: e.target.value })}>
              <option value="">Choose dealer / distributor…</option>
              {parties.map((p) => (
                <option key={`${p.type}:${p.id}`} value={`${p.type}:${p.id}`}>
                  {p.name} ({p.type === "DEALER" ? "dealer" : "distributor"})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Total amount with GST (₹)">
          <Input id="pcn-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        <Field label="GST in it (₹, optional)">
          <Input id="pcn-gst" inputMode="decimal" value={v.gst || ""} onChange={(e) => setV({ ...v, gst: money(e.target.value) })} />
        </Field>
        <Field label="Reason">
          <select id="pcn-reason" className="field" value={v.reason || ""} onChange={(e) => setV({ ...v, reason: e.target.value })}>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <Input id="pcn-date" type="date" max={today()} value={v.date || ""} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field label="Against invoice (optional)" className="sm:col-span-2">
          <Input id="pcn-against" value={v.against || ""} onChange={(e) => setV({ ...v, against: e.target.value.toUpperCase() })} placeholder="e.g. JKI/2026-27/0012" />
        </Field>
        <Field label={v.reason === "Other" ? "What is it for?" : "Details (optional)"} className="sm:col-span-2">
          <Input id="pcn-nar" value={v.narration || ""} onChange={(e) => setV({ ...v, narration: e.target.value })} />
        </Field>
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="pcn-save" disabled={busy || !v.party || !Number(v.amount)} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Give credit note
        </Button>
      </div>
    </Modal>
  );
}

/** What was owed to a supplier before the software. */
export function SupplierOpeningForm({ open, onClose, onSaved, supplier, current }: { open: boolean; onClose: () => void; onSaved: (msg: string) => void; supplier: { id: string; name: string }; current?: any }) {
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setV({ amount: current ? String(current.amount / 100) : "", date: current?.date || today(), note: current?.narration || "" });
  }, [open, current]);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/suppliers/${supplier.id}/opening`, { method: "PUT", json: { amountRupees: v.amount || 0, date: v.date, note: v.note } });
      onSaved("Opening balance saved");
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title={`Opening balance — ${supplier.name}`} description="What was owed to this supplier on the day you started using the software (bills not entered here). Enter 0 to remove it.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount owed (₹)">
          <Input id="sob-amt" inputMode="decimal" value={v.amount || ""} onChange={(e) => setV({ ...v, amount: money(e.target.value) })} />
        </Field>
        <Field label="As on">
          <Input id="sob-date" type="date" max={today()} value={v.date || ""} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field label="Note (optional)" className="sm:col-span-2">
          <Input id="sob-note" value={v.note || ""} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="e.g. as per supplier statement 31 Mar" />
        </Field>
      </div>
      {current?.settled > 0 && <Notice tone="info" className="mt-3">{rs(current.settled)} of it is already paid.</Notice>}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="sob-save" disabled={busy} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
        </Button>
      </div>
    </Modal>
  );
}

/** Ask for a reason, then cancel (payment / credit note). */
export function CancelEntry({ open, title, onClose, onConfirm }: { open: boolean; title: string; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setReason("");
      setErr(null);
    }
  }, [open]);
  return (
    <Modal isOpen={open} onClose={onClose} title={title} description="Only for an entry made by mistake. It stays in the history as cancelled.">
      <Field label="Why is it being cancelled?">
        <Input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Keep it
        </Button>
        <Button
          id="cancel-confirm"
          variant="destructive"
          disabled={busy || reason.trim().length < 3}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await onConfirm(reason.trim());
              onClose();
            } catch (e: any) {
              setErr(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Cancel entry
        </Button>
      </div>
    </Modal>
  );
}
