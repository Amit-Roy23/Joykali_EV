"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, Clock, FileUp, FolderLock, History, Loader2, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { PageHeader, Skeleton, StatCard } from "@/components/ui/kit";
import { api, dt, Notice } from "@/components/workflow";
import { ACCEPT, shrinkImage } from "@/components/employeeDocs";
import { DocTypeForm, DocTypeOptions, NEW_TYPE } from "@/components/docTypes";
import Link from "next/link";

const NUMBER_HINT: Record<string, string> = { PAN: "ABCDE1234F", GST: "19ABCDE1234F1Z5", UDYAM: "UDYAM-WB-10-0012345" };
const NEEDS_NUMBER = ["PAN", "GST", "UDYAM"];

/** The company's own papers: trade licence, PAN, GST, Udyam and the rest — ready whenever someone asks. */
export default function CompanyDocumentsPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [up, setUp] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const load = useCallback(() => {
    api<any>("/api/company-documents").then(setD).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  if (!d) return err ? <Notice>{err}</Notice> : <Skeleton className="h-64" />;
  const label = (t: string) => d.types.find((x: any) => x.type === t)?.label || t;
  const remove = async (x: any) => {
    if (!confirm(`Delete this ${label(x.docType).toLowerCase()}? ${x.status === "CURRENT" ? "The copy before it (if any) becomes current again." : ""}`)) return;
    setErr(null);
    try {
      const r = await api<any>(`/api/company-documents/${x._id}`, { method: "DELETE" });
      setMsg(`Deleted.${r.restored ? " The previous copy is current again." : ""}`);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  const missing = d.key.filter((k: any) => k.status === "MISSING").length;
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="Company"
        title="Company Documents"
        description="Trade licence, PAN, GST, Udyam and every other company paper in one place — download and share them the moment the bank, PF / ESI office or a tax officer asks."
        actions={
          d.canManage && (
            <>
              <Link href="/settings/document-types?scope=COMPANY">
                <Button variant="outline" id="cd-types">
                  Document types
                </Button>
              </Link>
              <Button id="cd-upload" onClick={() => setUp("")}>
                <FileUp className="h-4 w-4" /> Upload
              </Button>
            </>
          )
        }
      />
      {msg && <Notice tone="success">{msg}</Notice>}
      {err && <Notice>{err}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Documents on file" value={d.current.length} icon={FolderLock} tone="brand" />
        <StatCard label="Key papers missing" value={missing} sub="trade licence, PAN, GST, Udyam" tone={missing ? "rose" : "emerald"} />
        <StatCard label="Expired / expiring" value={d.expiring} sub="within 30 days" tone={d.expiring ? "amber" : "slate"} />
        <StatCard label="Older copies" value={d.history.length} sub="kept as history" tone="slate" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" id="cd-key">
        {d.key.map((k: any) => {
          const Icon = k.status === "OK" ? CheckCircle2 : k.status === "MISSING" ? CircleAlert : Clock;
          const tone = k.status === "OK" ? "text-emerald-600" : k.status === "MISSING" ? "text-rose-600" : "text-amber-600";
          return (
            <button
              key={k.docType}
              data-key={k.docType}
              data-status={k.status}
              disabled={!d.canManage}
              onClick={() => setUp(k.docType)}
              className={cn("flex items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-left text-sm", k.status === "MISSING" ? "border-rose-200" : "border-slate-200", d.canManage && "hover:border-brand-300")}
            >
              <Icon className={cn("h-5 w-5 shrink-0", tone)} />
              <span>
                <span className="block font-semibold">{k.label}</span>
                <span className={cn("text-[11px]", tone)}>{k.status === "OK" ? "on file" : k.status === "MISSING" ? (d.canManage ? "missing — tap to upload" : "missing") : k.status === "EXPIRED" ? "expired — upload the renewed one" : "expires soon"}</span>
              </span>
            </button>
          );
        })}
      </div>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-slate-100 text-sm" id="cd-list">
          {d.current.length === 0 && <li className="px-5 py-6 text-center text-slate-500">No company documents yet.</li>}
          {d.current.map((x: any) => (
            <li key={x._id} className="flex flex-wrap items-center gap-2 px-5 py-3" data-row={x.docType}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {x.docType === "OTHER" || (x.title && d.types.find((y: any) => y.type === x.docType)?.multi) ? x.title || label(x.docType) : label(x.docType)}
                  {x.expiry.state === "EXPIRED" && <Badge variant="destructive" className="ml-2">expired {dt(x.validTill)}</Badge>}
                  {x.expiry.state === "EXPIRING" && <Badge variant="warning" className="ml-2">expires in {x.expiry.days} day{x.expiry.days === 1 ? "" : "s"}</Badge>}
                </p>
                <p className="text-xs text-slate-500">
                  {x.number ? <span className="font-mono">{x.number}</span> : "—"}
                  {x.issuedOn ? ` · issued ${dt(x.issuedOn)}` : ""}
                  {x.validTill ? ` · valid till ${dt(x.validTill)}` : ""}
                  {` · uploaded ${dt(x.createdAt)} by ${x.uploadedByName}`}
                  {x.note ? ` · ${x.note}` : ""}
                </p>
              </div>
              <a className="text-xs font-semibold text-brand-700" href={`/api/files/${x.file}`} target="_blank" rel="noreferrer">
                View
              </a>
              <a className="text-xs font-semibold text-slate-600" href={`/api/files/${x.file}`} download={x.fileName || "document"}>
                Download
              </a>
              {d.canManage && (
                <>
                  <Button size="sm" variant="outline" onClick={() => setUp(x.docType)}>
                    Replace
                  </Button>
                  <Button size="sm" variant="ghost" title="Delete" onClick={() => remove(x)}>
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
        {d.history.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-2">
            <button className="flex items-center gap-1 text-xs font-semibold text-slate-600" onClick={() => setShowHistory(!showHistory)}>
              <History className="h-3.5 w-3.5" /> {showHistory ? "Hide" : "Show"} {d.history.length} older cop{d.history.length === 1 ? "y" : "ies"}
            </button>
            {showHistory && (
              <ul className="mt-1 divide-y divide-slate-100 text-xs text-slate-500">
                {d.history.map((x: any) => (
                  <li key={x._id} className="flex items-center gap-2 py-1.5">
                    <span className="flex-1">
                      {label(x.docType)} {x.number ? `· ${x.number}` : ""} · replaced {dt(x.replacedAt)}
                    </span>
                    <a className="font-semibold text-brand-700" href={`/api/files/${x.file}`} target="_blank" rel="noreferrer">
                      View
                    </a>
                    {d.canManage && (
                      <button title="Delete" onClick={() => remove(x)}>
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>
      {up !== null && (
        <UploadCompanyDoc
          d={d}
          type={up}
          onClose={() => setUp(null)}
          onDone={(m) => {
            setUp(null);
            setErr(null);
            setMsg(m);
            load();
          }}
        />
      )}
    </div>
  );
}

function UploadCompanyDoc({ d, type, onClose, onDone }: { d: any; type: string; onClose: () => void; onDone: (m: string) => void }) {
  const [v, setV] = useState({ docType: type || "TRADE_LICENCE", title: "", number: "", issuedOn: "", validTill: "", note: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [types, setTypes] = useState<any[]>(d.types);
  const [adding, setAdding] = useState(false);
  const t = types.find((x: any) => x.type === v.docType);
  const needNumber = NEEDS_NUMBER.includes(v.docType) || (t && !t.builtin && t.hasNumber);
  const needExpiry = t && !t.builtin && t.hasExpiry;
  const existing = !t?.multi && d.current.find((x: any) => x.docType === v.docType);
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      Object.entries(v).forEach(([k, val]) => fd.set(k, val));
      fd.set("file", await shrinkImage(file!));
      const r = await fetch("/api/company-documents", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error(j.error || "Upload failed");
      onDone(`${t.label} uploaded${j.data.replaced ? " — the older copy is kept under history" : ""}.${j.data.warnings.length ? " " + j.data.warnings.join(" ") : ""}`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={existing ? `Replace ${t.label}` : "Upload a company document"} description="PDF, JPG or PNG up to 4 MB." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Document</Label>
          <select id="cd-type" className="field" value={v.docType} onChange={(e) => (e.target.value === NEW_TYPE ? setAdding(true) : setV({ ...v, docType: e.target.value, number: "" }))}>
            <DocTypeOptions types={types} canAdd={d.canManage} />
          </select>
        </div>
        {(v.docType === "OTHER" || t?.multi) && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{v.docType === "OTHER" ? "What is it?" : "Name (e.g. which policy / OEM)"}</Label>
            <Input id="cd-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label>{v.docType === "GST" ? "GSTIN" : v.docType === "PAN" ? "PAN" : v.docType === "UDYAM" ? "Udyam number" : "Number / registration no."}{needNumber ? "" : " (optional)"}</Label>
          <Input id="cd-number" className="font-mono" placeholder={NUMBER_HINT[v.docType] || ""} value={v.number} onChange={(e) => setV({ ...v, number: e.target.value.toUpperCase() })} />
        </div>
        <div className="space-y-1.5">
          <Label>File</Label>
          <Input id="cd-file" type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </div>
        <div className="space-y-1.5">
          <Label>Issued on (optional)</Label>
          <Input id="cd-issued" type="date" value={v.issuedOn} onChange={(e) => setV({ ...v, issuedOn: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>{needExpiry ? "Valid till" : "Valid till (if it expires)"}</Label>
          <Input id="cd-valid" type="date" value={v.validTill} onChange={(e) => setV({ ...v, validTill: e.target.value })} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Note (optional)</Label>
          <Input id="cd-note" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="e.g. renewed for FY 2026-27" />
        </div>
      </div>
      {existing && <p className="mt-3 text-xs text-slate-500">The current copy (uploaded {dt(existing.createdAt)}) moves to history.</p>}
      {adding && (
        <DocTypeForm
          scope="COMPANY"
          onClose={() => setAdding(false)}
          onSaved={(nt) => {
            setAdding(false);
            setTypes([...types.filter((x) => x.type !== "OTHER"), { type: nt.code, label: nt.label, multi: nt.multiple, hasNumber: nt.hasNumber, hasExpiry: nt.hasExpiry, required: nt.required, builtin: false, active: true }, ...types.filter((x) => x.type === "OTHER")]);
            setV({ ...v, docType: nt.code, number: "" });
          }}
        />
      )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="cd-save" disabled={busy || !file || (needNumber && !v.number) || (needExpiry && !v.validTill) || (v.docType === "OTHER" && v.title.trim().length < 2)} onClick={submit}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Upload
        </Button>
      </div>
    </Modal>
  );
}
