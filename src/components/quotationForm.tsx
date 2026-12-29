"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/kit";
import { api, Notice, rupees } from "@/components/workflow";
import { quoteTotals } from "@/lib/quotation";
import { STATE_NAMES } from "@/lib/gstDocs";

type Kind = "MODEL" | "ITEM" | "CUSTOM";
interface LineDraft {
  kind: Kind;
  modelId: string;
  itemId: string;
  description: string;
  spec: string;
  hsn: string;
  unit: string;
  qty: string;
  rate: string;
  discount: string;
  gstRate: string;
  nonGst: boolean;
}
const blankLine = (kind: Kind = "MODEL"): LineDraft => ({ kind, modelId: "", itemId: "", description: "", spec: "", hsn: "", unit: "NOS", qty: "1", rate: "", discount: "", gstRate: "18", nonGst: false });
const r2 = (p?: number | null) => (p ? String(Math.round(p) / 100) : "");
const num = (v: string) => (v === "" || isNaN(Number(v)) ? 0 : Number(v));

/** List price of a model / item for the chosen price list (rupees). */
function listRate(m: any, priceList: string) {
  if (!m) return 0;
  const p = priceList === "DISTRIBUTOR" ? m.distributorPrice || m.dealerPrice || m.sellingPrice : priceList === "DEALER" ? m.dealerPrice || m.sellingPrice : m.sellingPrice;
  return (p || 0) / 100;
}

/** "Dealer" / "Distributor" picked as someone not in the system yet (a prospect). */
const NEW = "NEW";

/** New quotation, or edit of a draft (`initial` = the saved quote). */
export function QuotationForm({ initial }: { initial?: any }) {
  const router = useRouter();
  const [o, setO] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [party, setParty] = useState({ kind: "CUSTOMER", refId: "", name: "", contactPerson: "", phone: "", email: "", address: "", gstin: "", stateCode: "" });
  const [priceList, setPriceList] = useState("RETAIL");
  const [date, setDate] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([blankLine()]);
  const [extras, setExtras] = useState<Array<{ label: string; amount: string }>>([]);
  const [subject, setSubject] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");

  useEffect(() => {
    api<any>("/api/quotations/options")
      .then((r) => {
        setO(r);
        if (initial) {
          const p = initial.party;
          setParty({ kind: p.kind, refId: p.ref ? String(p.ref) : p.kind === "DEALER" || p.kind === "DISTRIBUTOR" ? NEW : "", name: p.name || "", contactPerson: p.contactPerson || "", phone: p.phone || "", email: p.email || "", address: p.address || "", gstin: p.gstin || "", stateCode: p.stateCode || r.stateCode });
          setPriceList(initial.priceList || "RETAIL");
          setDate(initial.date);
          setValidUntil(initial.validUntil);
          setLines(
            initial.lines.map((l: any) => ({
              kind: l.kind,
              modelId: l.model ? String(l.model) : "",
              itemId: l.item ? String(l.item) : "",
              description: l.description,
              spec: l.spec || "",
              hsn: l.hsn || "",
              unit: l.unit || "NOS",
              qty: String(l.qty),
              rate: r2(l.rate),
              discount: r2(l.discount),
              gstRate: String(l.gstRate),
              nonGst: !!l.nonGst,
            }))
          );
          setExtras((initial.extras || []).map((e: any) => ({ label: e.label, amount: r2(e.amount) })));
          setSubject(initial.subject || "");
          setNotes(initial.notes || "");
          setTerms((initial.terms || []).join("\n"));
        } else {
          setParty((p) => ({ ...p, stateCode: r.stateCode }));
          setDate(r.today);
          setValidUntil(new Date(Date.parse(`${r.today}T00:00:00Z`) + r.validDays * 86400000).toISOString().slice(0, 10));
          setTerms(r.terms.join("\n"));
        }
      })
      .catch((e) => setErr(e.message));
  }, [initial]);

  const isNewPartner = (party.kind === "DEALER" || party.kind === "DISTRIBUTOR") && party.refId === NEW;
  const partner = party.kind === "DEALER" ? o?.dealers.find((d: any) => d._id === party.refId) : party.kind === "DISTRIBUTOR" ? o?.distributors.find((d: any) => d._id === party.refId) : null;
  const buyerState = (party.kind === "DEALER" || party.kind === "DISTRIBUTOR") && !isNewPartner ? partner?.stateCode || (partner?.gstin || "").slice(0, 2) : /^\d{2}/.test(party.gstin) ? party.gstin.slice(0, 2) : party.stateCode;

  const setLine = (i: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const pickModel = (i: number, id: string) => {
    const m = o.models.find((x: any) => x._id === id);
    setLine(i, { modelId: id, rate: m ? String(listRate(m, priceList)) : "", gstRate: String(m?.gstRate ?? 5), hsn: m?.hsnCode || "", unit: "NOS", nonGst: false });
  };
  const pickItem = (i: number, id: string) => {
    const it = o.items.find((x: any) => x._id === id);
    setLine(i, { itemId: id, rate: it ? String(listRate(it, priceList)) : "", gstRate: String(it?.nonGst ? 0 : it?.gstRate ?? 18), hsn: it?.hsnCode || "", unit: it?.unit || "PCS", nonGst: !!it?.nonGst });
  };
  const changePriceList = (pl: string) => {
    setPriceList(pl);
    // re-price lines still at a list rate
    setLines((ls) =>
      ls.map((l) => {
        const m = l.kind === "MODEL" ? o?.models.find((x: any) => x._id === l.modelId) : l.kind === "ITEM" ? o?.items.find((x: any) => x._id === l.itemId) : null;
        return m ? { ...l, rate: String(listRate(m, pl)) } : l;
      })
    );
  };
  const changeKind = (kind: string) => {
    setParty((p) => ({ ...p, kind, refId: "" }));
    changePriceList(kind === "DEALER" ? "DEALER" : kind === "DISTRIBUTOR" ? "DISTRIBUTOR" : "RETAIL");
  };

  const totals = useMemo(() => {
    try {
      const ls = lines.map((l) => ({ qty: num(l.qty) || 0, rate: Math.round(num(l.rate) * 100), discount: Math.round(num(l.discount) * 100), gstRate: l.nonGst ? 0 : num(l.gstRate), nonGst: l.nonGst }));
      if (ls.some((l) => l.qty <= 0)) return null;
      return quoteTotals(ls, extras.filter((e) => e.label.trim() && num(e.amount) > 0).map((e) => ({ label: e.label, amount: Math.round(num(e.amount) * 100) })), o?.stateCode || "19", buyerState || o?.stateCode || "19");
    } catch {
      return null;
    }
  }, [lines, extras, buyerState, o]);

  const save = async () => {
    setErr(null);
    setBusy(true);
    try {
      const body = {
        date,
        validUntil,
        priceList,
        // a new dealer / distributor (not in the system yet) is sent as typed, with no record id
        party: { ...party, refId: party.refId === NEW ? "" : party.refId },
        lines: lines.map((l) => ({ kind: l.kind, modelId: l.modelId || undefined, itemId: l.itemId || undefined, description: l.description, spec: l.spec || undefined, hsn: l.hsn, unit: l.unit, qty: num(l.qty), rateRupees: num(l.rate), discountRupees: num(l.discount), gstRate: num(l.gstRate), nonGst: l.nonGst })),
        extras: extras.filter((e) => e.label.trim() || e.amount).map((e) => ({ label: e.label, amountRupees: num(e.amount) })),
        subject,
        notes,
        terms: terms.split("\n"),
      };
      const q = initial ? await api<any>(`/api/quotations/${initial._id}`, { method: "PUT", json: body }) : await api<any>("/api/quotations", { method: "POST", json: body });
      router.push(`/sales/quotations/${q._id}?saved=1`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };

  if (!o) return err ? <Notice>{err}</Notice> : <Skeleton className="h-96" />;
  const isPartner = party.kind === "DEALER" || party.kind === "DISTRIBUTOR";
  const partnerList = party.kind === "DEALER" ? o.dealers : o.distributors;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Quotation for</CardTitle>
          <CardDescription>A price offer only — it moves no stock and no money. Record the sale or order once the customer agrees.</CardDescription>
        </CardHeader>
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>To</Label>
            <select id="q-kind" className="field" value={party.kind} onChange={(e) => changeKind(e.target.value)}>
              <option value="CUSTOMER">Customer (retail)</option>
              <option value="DEALER">Dealer (ours, or a new one)</option>
              <option value="DISTRIBUTOR">Distributor (ours, or a new one)</option>
              <option value="BUSINESS">Other business (fleet, company, institution)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label>Price list</Label>
            <select id="q-pricelist" className="field" value={priceList} onChange={(e) => changePriceList(e.target.value)}>
              <option value="RETAIL">Retail (ex-showroom / MRP)</option>
              <option value="DEALER">Dealer price</option>
              <option value="DISTRIBUTOR">Distributor price</option>
            </select>
          </div>
          {isPartner ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>{party.kind === "DEALER" ? "Dealer" : "Distributor"}</Label>
              <select id="q-partner" className="field" value={party.refId} onChange={(e) => setParty({ ...party, refId: e.target.value })}>
                <option value="">Choose…</option>
                <option value={NEW}>➕ New {party.kind === "DEALER" ? "dealer" : "distributor"} — not in the system yet</option>
                {partnerList.map((d: any) => (
                  <option key={d._id} value={d._id}>
                    {d.name} · {d.dealerCode || d.distributorCode} · {d.city}
                  </option>
                ))}
              </select>
              {partner && (
                <p className="text-xs text-slate-500">
                  {partner.ownerName} · {partner.phone} · GSTIN {partner.gstin || "—"} · {STATE_NAMES[buyerState] || buyerState}
                </p>
              )}
              {isNewPartner && (
                <p className="text-xs text-slate-500" id="q-new-partner-note">
                  Type their details below. No {party.kind === "DEALER" ? "dealer" : "distributor"} record is made — once they join (or to give the quote to another one), open the quotation and use “Move to {party.kind === "DEALER" ? "dealer" : "distributor"}”.
                </p>
              )}
            </div>
          ) : null}
          {(!isPartner || isNewPartner) && (
            <>
              <div className="space-y-1.5">
                <Label>{party.kind === "CUSTOMER" ? "Customer name" : isPartner ? "Firm / shop name" : "Business name"}</Label>
                <Input id="q-name" value={party.name} onChange={(e) => setParty({ ...party, name: e.target.value })} placeholder={party.kind === "CUSTOMER" ? "e.g. Anupam Ghosh" : isPartner ? "e.g. Maa Tara Motors" : "e.g. Green Fleet Pvt Ltd"} />
              </div>
              {(party.kind === "BUSINESS" || isPartner) && (
                <div className="space-y-1.5">
                  <Label>Contact person</Label>
                  <Input id="q-contact" value={party.contactPerson} onChange={(e) => setParty({ ...party, contactPerson: e.target.value })} placeholder="optional" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Phone {party.kind === "CUSTOMER" || isPartner ? "" : "(optional)"}</Label>
                <Input id="q-phone" inputMode="numeric" maxLength={10} value={party.phone} onChange={(e) => setParty({ ...party, phone: e.target.value.replace(/\D/g, "") })} placeholder="10-digit mobile" />
              </div>
              <div className="space-y-1.5">
                <Label>Email (optional)</Label>
                <Input id="q-email" type="email" value={party.email} onChange={(e) => setParty({ ...party, email: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Address (optional)</Label>
                <Input id="q-address" value={party.address} onChange={(e) => setParty({ ...party, address: e.target.value })} placeholder="Town, PIN" />
              </div>
              <div className="space-y-1.5">
                <Label>GSTIN (optional)</Label>
                <Input id="q-gstin" maxLength={15} value={party.gstin} onChange={(e) => setParty({ ...party, gstin: e.target.value.toUpperCase() })} placeholder={isPartner ? "if they have one" : "for a business buyer"} />
              </div>
              <div className="space-y-1.5">
                <Label>State (place of supply)</Label>
                <select id="q-state" className="field" disabled={/^\d{2}/.test(party.gstin)} value={buyerState} onChange={(e) => setParty({ ...party, stateCode: e.target.value })}>
                  {Object.entries(STATE_NAMES).map(([c, n]) => (
                    <option key={c} value={c}>
                      {n} ({c})
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label>Quotation date</Label>
            <Input id="q-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Valid until</Label>
            <Input id="q-valid" type="date" value={validUntil} min={date} onChange={(e) => setValidUntil(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Subject (optional)</Label>
            <Input id="q-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Quotation for 5 e-rickshaws" />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What is quoted</CardTitle>
          <CardDescription>Rates are before GST. HSN and GST come from the model / item master; type your own for an “other” line.</CardDescription>
        </CardHeader>
        <div className="space-y-3 px-5 pb-5">
          {lines.map((l, i) => {
            const t = totals?.rows[i];
            const m = l.kind === "MODEL" ? o.models.find((x: any) => x._id === l.modelId) : l.kind === "ITEM" ? o.items.find((x: any) => x._id === l.itemId) : null;
            const list = m ? listRate(m, priceList) : 0;
            return (
              <div key={i} className="rounded-xl border border-slate-200 p-3" data-line={i}>
                <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                  <select aria-label="Line type" className="field" value={l.kind} onChange={(e) => setLine(i, { ...blankLine(e.target.value as Kind) })}>
                    <option value="MODEL">Vehicle</option>
                    <option value="ITEM">Part / accessory</option>
                    <option value="CUSTOM">Other (service, fitting …)</option>
                  </select>
                  {l.kind === "MODEL" ? (
                    <select aria-label="Vehicle model" className="field" value={l.modelId} onChange={(e) => pickModel(i, e.target.value)}>
                      <option value="">Choose the model…</option>
                      {o.models.map((x: any) => (
                        <option key={x._id} value={x._id}>
                          {x.name} {x.variant}
                        </option>
                      ))}
                    </select>
                  ) : l.kind === "ITEM" ? (
                    <select aria-label="Part or accessory" className="field" value={l.itemId} onChange={(e) => pickItem(i, e.target.value)}>
                      <option value="">Choose the item…</option>
                      {o.items.map((x: any) => (
                        <option key={x._id} value={x._id}>
                          {x.name} · {x.code}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input aria-label="Description" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="e.g. Fitting & delivery charges" />
                  )}
                  <Button variant="ghost" size="sm" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <div>
                    <Label className="text-[11px]">Qty</Label>
                    <Input aria-label="Quantity" inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/[^\d.]/g, "") })} />
                  </div>
                  <div>
                    <Label className="text-[11px]">Rate ₹ (before GST)</Label>
                    <Input aria-label="Rate" inputMode="decimal" value={l.rate} onChange={(e) => setLine(i, { rate: e.target.value.replace(/[^\d.]/g, "") })} />
                    {m && list > 0 && num(l.rate) !== list && <p className="text-[10px] text-amber-700">List ₹{list.toLocaleString("en-IN")}</p>}
                  </div>
                  <div>
                    <Label className="text-[11px]">Discount ₹ (line)</Label>
                    <Input aria-label="Discount" inputMode="decimal" value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value.replace(/[^\d.]/g, "") })} placeholder="0" />
                  </div>
                  <div>
                    <Label className="text-[11px]">GST %</Label>
                    {l.kind === "CUSTOM" ? (
                      <select aria-label="GST rate" className="field" value={l.nonGst ? "NIL" : l.gstRate} onChange={(e) => setLine(i, e.target.value === "NIL" ? { nonGst: true, gstRate: "0" } : { nonGst: false, gstRate: e.target.value })}>
                        {["0", "5", "12", "18", "28"].map((g) => (
                          <option key={g} value={g}>
                            {g}%
                          </option>
                        ))}
                        <option value="NIL">Non-GST</option>
                      </select>
                    ) : (
                      <p className="field flex items-center bg-slate-50 text-slate-600">{l.nonGst ? "Non-GST" : `${l.gstRate}%`}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <Label className="text-[11px]">Line total</Label>
                    <p className="pt-2 font-semibold tabular">{t ? rupees(t.taxable + t.tax) : "—"}</p>
                  </div>
                </div>
                {l.kind === "CUSTOM" && (
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Input aria-label="HSN / SAC" value={l.hsn} onChange={(e) => setLine(i, { hsn: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder="HSN / SAC" />
                    <Input aria-label="Unit" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value.toUpperCase().slice(0, 6) })} placeholder="Unit" />
                  </div>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button id="q-add-model" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blankLine("MODEL")])}>
              <Plus className="h-4 w-4" /> Vehicle
            </Button>
            <Button id="q-add-item" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blankLine("ITEM")])}>
              <Plus className="h-4 w-4" /> Part / accessory
            </Button>
            <Button id="q-add-custom" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blankLine("CUSTOM")])}>
              <Plus className="h-4 w-4" /> Other line
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Other charges (no GST)</CardTitle>
          <CardDescription>Registration, insurance and similar charges collected at actuals.</CardDescription>
        </CardHeader>
        <div className="space-y-2 px-5 pb-5">
          {extras.map((e, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_8rem_auto] gap-2">
              <Input aria-label="Charge" value={e.label} onChange={(ev) => setExtras((x) => x.map((y, k) => (k === i ? { ...y, label: ev.target.value } : y)))} placeholder="e.g. Registration" />
              <Input aria-label="Amount" inputMode="decimal" value={e.amount} onChange={(ev) => setExtras((x) => x.map((y, k) => (k === i ? { ...y, amount: ev.target.value.replace(/[^\d.]/g, "") } : y)))} placeholder="₹" />
              <Button variant="ghost" size="sm" aria-label="Remove charge" onClick={() => setExtras((x) => x.filter((_, k) => k !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {["Registration", "Insurance", "Accessories fitting"].filter((lbl) => !extras.some((e) => e.label === lbl)).map((lbl) => (
              <Button key={lbl} variant="outline" size="sm" onClick={() => setExtras((x) => [...x, { label: lbl, amount: "" }])}>
                <Plus className="h-4 w-4" /> {lbl}
              </Button>
            ))}
            <Button variant="outline" size="sm" onClick={() => setExtras((x) => [...x, { label: "", amount: "" }])}>
              <Plus className="h-4 w-4" /> Other charge
            </Button>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notes & terms</CardTitle>
        </CardHeader>
        <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Note to the customer (optional)</Label>
            <textarea id="q-notes" className="field h-28 py-2" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Free first 3 services. Colour as per availability." />
          </div>
          <div className="space-y-1.5">
            <Label>Terms (one per line)</Label>
            <textarea id="q-terms" className="field h-28 py-2 text-xs" value={terms} onChange={(e) => setTerms(e.target.value)} />
          </div>
        </div>
      </Card>

      <Card className="p-5">
        {totals ? (
          <dl className="ml-auto max-w-sm space-y-1 text-sm" id="q-totals">
            <div className="flex justify-between">
              <dt>Value before GST</dt>
              <dd className="tabular">{rupees(totals.taxable)}</dd>
            </div>
            {totals.interState ? (
              <div className="flex justify-between">
                <dt>IGST</dt>
                <dd className="tabular">{rupees(totals.igst)}</dd>
              </div>
            ) : (
              <>
                <div className="flex justify-between">
                  <dt>CGST</dt>
                  <dd className="tabular">{rupees(totals.cgst)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>SGST</dt>
                  <dd className="tabular">{rupees(totals.sgst)}</dd>
                </div>
              </>
            )}
            {totals.extras.map((e) => (
              <div key={e.label} className="flex justify-between">
                <dt>{e.label}</dt>
                <dd className="tabular">{rupees(e.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold">
              <dt>Quoted total</dt>
              <dd className="tabular" id="q-total">{rupees(totals.total)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-right text-sm text-slate-500">Fill quantity and rate to see the total.</p>
        )}
        {err && <Notice className="mt-3">{err}</Notice>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => router.back()}>
            Cancel
          </Button>
          <Button id="q-save" disabled={busy} onClick={save}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {initial ? "Save changes" : "Save quotation"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
