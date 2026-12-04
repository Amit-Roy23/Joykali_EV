"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BadgeCheck, CheckCircle2, CircleAlert, Clock, FileUp, History, Loader2, Trash2 } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, dt, Notice } from "@/components/workflow";
import { DocTypeForm, DocTypeOptions, NEW_TYPE } from "@/components/docTypes";

export const EMP_DOC_LABEL: Record<string, string> = {
  PHOTO: "Photo",
  AADHAAR: "Aadhaar card",
  PAN: "PAN card",
  APPOINTMENT_LETTER: "Appointment letter",
  OFFER_LETTER: "Offer letter",
  EDUCATION: "Education certificate",
  EXPERIENCE: "Experience / relieving letter",
  BANK_PROOF: "Bank passbook / cancelled cheque",
  POLICE_VERIFICATION: "Police verification",
  OTHER: "Other document",
};
export const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";
export const maskAadhaar = (n?: string) => (n && /^\d{12}$/.test(n) ? `XXXX XXXX ${n.slice(8)}` : n || "");
export const PAN_OK = (v: string) => /^[A-Z]{5}\d{4}[A-Z]$/.test(v);
export const AADHAAR_SHAPE = (v: string) => /^[2-9]\d{11}$/.test(v);

/** Phone photos of papers are often 5–10 MB: shrink images before upload (PDFs are sent as they are). */
export async function shrinkImage(file: File, maxSide = 2000): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < 900 * 1024) return file;
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** Uploads one paper; returns the server reply (warnings included) or throws with its message. */
export async function uploadEmployeeDoc(employeeId: string, docType: string, file: File, number = "", title = "") {
  const fd = new FormData();
  fd.set("docType", docType);
  fd.set("number", number);
  fd.set("title", title);
  fd.set("file", await shrinkImage(file, docType === "PHOTO" ? 900 : 2000));
  const r = await fetch(`/api/hr/documents/${employeeId}`, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error(j.error || `Upload failed (${r.status})`);
  return j.data;
}

const STATUS = {
  MISSING: { icon: CircleAlert, tone: "text-rose-600", text: "missing" },
  PENDING: { icon: Clock, tone: "text-amber-600", text: "waiting for HR" },
  VERIFIED: { icon: CheckCircle2, tone: "text-emerald-600", text: "verified" },
} as const;

/** Checklist + list + upload for one employee's papers (HR view, and the employee's own page). */
export function EmployeeDocuments({ employeeId, self = false }: { employeeId: string; self?: boolean }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [up, setUp] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const load = useCallback(() => {
    api<any>(`/api/hr/documents/${employeeId}`).then(setD).catch((e) => setErr(e.message));
  }, [employeeId]);
  useEffect(load, [load]);
  // opened from "Documents due": bring the card into view once it has loaded
  useEffect(() => {
    if (d && window.location.hash === "#emp-docs") document.getElementById("emp-docs")?.scrollIntoView({ block: "start" });
  }, [d]);
  const act = async (fn: () => Promise<any>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  if (!d) return err ? <Notice>{err}</Notice> : null;
  const missing = d.checklist.filter((c: any) => c.status === "MISSING").length;
  const label = (code: string) => d.types?.find((t: any) => t.type === code)?.label || EMP_DOC_LABEL[code] || code;
  return (
    <Card className="lg:col-span-2" id="emp-docs">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>{self ? "My documents" : "Documents & joining papers"}</CardTitle>
          <CardDescription>
            {missing ? <span className="text-rose-700">{missing} of {d.checklist.length} required papers missing</span> : <span className="text-emerald-700">All {d.checklist.length} required papers on file</span>}
            {" · "}kept for PF, ESI and audits; verified by HR
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" id="doc-upload-other" onClick={() => setUp("OTHER_PICK")}>
          <FileUp className="h-4 w-4" /> Upload
        </Button>
      </CardHeader>
      <div className="grid gap-2 px-5 pb-3 sm:grid-cols-2 lg:grid-cols-4">
        {d.checklist.map((c: any) => {
          const S = STATUS[c.status as keyof typeof STATUS];
          return (
            <button
              key={c.docType}
              data-doc={c.docType}
              data-status={c.status}
              onClick={() => setUp(c.docType)}
              className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition hover:border-brand-300", c.status === "MISSING" ? "border-rose-200 bg-rose-50/50" : "border-slate-200 bg-white")}
            >
              <S.icon className={cn("h-4 w-4 shrink-0", S.tone)} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{c.label}</span>
                <span className={cn("text-[11px]", S.tone)}>{c.status === "MISSING" ? "missing — tap to upload" : S.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      {msg && <Notice tone="success" className="mx-5 mb-3">{msg}</Notice>}
      {err && <Notice className="mx-5 mb-3">{err}</Notice>}
      <ul className="divide-y divide-slate-100 border-t border-slate-100 text-sm">
        {d.docs.length === 0 && <li className="px-5 py-3 text-slate-500">Nothing uploaded yet.</li>}
        {d.docs.map((x: any) => (
          <DocRow key={x._id} x={x} label={label(x.docType)} canVerify={d.canVerify} self={self} act={act} />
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
                    {label(x.docType)} {x.number ? `· ${x.docType === "AADHAAR" ? maskAadhaar(x.number) : x.number}` : ""} · replaced {dt(x.replacedAt)}
                  </span>
                  {x.file && (
                    <a className="font-semibold text-brand-700" href={`/api/files/${x.file}`} target="_blank" rel="noreferrer">
                      View
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {up && (
        <UploadDoc
          employeeId={employeeId}
          types={d.types}
          canAddType={d.canAddType}
          docType={up === "OTHER_PICK" ? "" : up}
          existing={d.docs.find((x: any) => x.docType === up)}
          onClose={() => setUp(null)}
          onDone={(m) => {
            setUp(null);
            setErr(null);
            setMsg(m);
            load();
          }}
        />
      )}
    </Card>
  );
}

function DocRow({ x, label, canVerify, self, act }: { x: any; label: string; canVerify: boolean; self: boolean; act: (fn: () => Promise<any>, ok: string) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-2 px-5 py-2.5" data-row={x.docType}>
      <span className="min-w-0 flex-1">
        <span className="font-semibold">{x.docType === "OTHER" && x.title ? x.title : label}</span>
        <span className="text-xs text-slate-500">
          {x.number ? ` · ${x.docType === "AADHAAR" ? maskAadhaar(x.number) : x.number}` : ""} · {dt(x.createdAt)}
          {x.uploadedByName ? ` by ${x.uploadedByName}` : ""}
        </span>
      </span>
      {x.file && (
        <a className="text-xs font-semibold text-brand-700" href={`/api/files/${x.file}`} target="_blank" rel="noreferrer">
          View
        </a>
      )}
      {x.verified ? (
        <span className="text-xs font-semibold text-emerald-700">verified by {x.verifiedByName}</span>
      ) : canVerify ? (
        <Button size="sm" variant="outline" onClick={() => act(() => api(`/api/hr/documents/verify/${x._id}`, { method: "POST" }), `${label} verified`)}>
          <BadgeCheck className="h-4 w-4" /> Verify
        </Button>
      ) : (
        <span className="text-xs text-amber-700">waiting for HR</span>
      )}
      {!x.verified && (
        <Button
          size="sm"
          variant="ghost"
          title="Delete this upload"
          onClick={() => confirm(`Delete this ${label.toLowerCase()}${self ? "" : " upload"}?`) && act(() => api(`/api/hr/documents/remove/${x._id}`, { method: "DELETE" }), "Deleted")}
        >
          <Trash2 className="h-4 w-4 text-rose-500" />
        </Button>
      )}
    </li>
  );
}

function UploadDoc({ employeeId, types: initialTypes, canAddType, docType, existing, onClose, onDone }: { employeeId: string; types?: any[]; canAddType?: boolean; docType: string; existing?: any; onClose: () => void; onDone: (m: string) => void }) {
  const [type, setType] = useState(docType || "AADHAAR");
  const [types, setTypes] = useState<any[]>(initialTypes || Object.entries(EMP_DOC_LABEL).map(([k, v]) => ({ type: k, label: v, builtin: true, active: true })));
  const [adding, setAdding] = useState(false);
  const info = types.find((t) => t.type === type);
  const tLabel = info?.label || EMP_DOC_LABEL[type] || type;
  const customNumber = !!info && !info.builtin && info.hasNumber;
  const [number, setNumber] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const needsNumber = type === "AADHAAR" || type === "PAN" || customNumber;
  const numberBad = type === "PAN" ? number.length > 0 && !PAN_OK(number) : type === "AADHAAR" ? number.length > 0 && !AADHAAR_SHAPE(number) : false;
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await uploadEmployeeDoc(employeeId, type, file!, number, title);
      onDone(`${tLabel} uploaded${r.replaced ? " — the older copy is kept under history" : ""}.${r.warnings?.length ? " " + r.warnings.join(" ") : ""}`);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={existing ? `Replace ${tLabel}` : `Upload ${docType ? tLabel : "a document"}`} description="PDF, JPG or PNG up to 4 MB — a phone photo is fine, it is made smaller before upload.">
      <div className="grid gap-3 sm:grid-cols-2">
        {!docType && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Document</Label>
            <select id="ud-type" className="field" value={type} onChange={(e) => (e.target.value === NEW_TYPE ? setAdding(true) : (setType(e.target.value), setNumber("")))}>
              <DocTypeOptions types={types} canAdd={canAddType} />
            </select>
          </div>
        )}
        {type === "OTHER" && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label>What is it?</Label>
            <Input id="ud-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Driving licence" />
          </div>
        )}
        {type !== "PHOTO" && (
          <div className="space-y-1.5">
            <Label>{type === "AADHAAR" ? "Aadhaar number" : type === "PAN" ? "PAN" : customNumber ? `${tLabel} number` : "Number (optional)"}</Label>
            <Input
              id="ud-number"
              inputMode={type === "AADHAAR" ? "numeric" : undefined}
              maxLength={type === "AADHAAR" ? 12 : type === "PAN" ? 10 : 40}
              value={number}
              onChange={(e) => setNumber(type === "AADHAAR" ? e.target.value.replace(/\D/g, "") : e.target.value.toUpperCase())}
              placeholder={type === "AADHAAR" ? "12 digits" : type === "PAN" ? "ABCDE1234F" : ""}
            />
            {numberBad && <p className="text-[11px] text-rose-600">{type === "PAN" ? "PAN looks like ABCDE1234F" : "12 digits, not starting with 0 or 1"}</p>}
          </div>
        )}
        <div className={cn("space-y-1.5", type === "PHOTO" && "sm:col-span-2")}>
          <Label>File</Label>
          <Input id="ud-file" type="file" accept={type === "PHOTO" ? "image/*" : ACCEPT} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </div>
      </div>
      {existing && !info?.multiple && <p className="mt-3 text-xs text-slate-500">The current copy (uploaded {dt(existing.createdAt)}) moves to history.</p>}
      {adding && (
        <DocTypeForm
          scope="EMPLOYEE"
          onClose={() => setAdding(false)}
          onSaved={(nt) => {
            setAdding(false);
            setTypes([...types.filter((x) => x.type !== "OTHER"), { type: nt.code, label: nt.label, hasNumber: nt.hasNumber, multiple: nt.multiple, required: nt.required, builtin: false, active: true }, ...types.filter((x) => x.type === "OTHER")]);
            setType(nt.code);
            setNumber("");
          }}
        />
      )}
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button id="ud-save" disabled={busy || !file || numberBad || (needsNumber && !number) || (type === "OTHER" && title.trim().length < 2)} onClick={submit}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Upload
        </Button>
      </div>
    </Modal>
  );
}
