"use client";

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";

export type DocScope = "COMPANY" | "PARTNER" | "EMPLOYEE";
export const NEW_TYPE = "__new";
const WHO: Record<DocScope, string> = { COMPANY: "the company", PARTNER: "every dealer / distributor", EMPLOYEE: "every employee" };

/** <option>s for a document select: active types, then "+ Add a new document type…" when allowed. */
export function DocTypeOptions({ types, canAdd }: { types: Array<{ type: string; label: string; active?: boolean }>; canAdd?: boolean }) {
  return (
    <>
      {types
        .filter((t) => t.active !== false)
        .map((t) => (
          <option key={t.type} value={t.type}>
            {t.label}
          </option>
        ))}
      {canAdd && <option value={NEW_TYPE}>+ Add a new document type…</option>}
    </>
  );
}

/** Create (or edit) a document type, so any paper can be filed later under its own name. */
export function DocTypeForm({ scope, edit, onClose, onSaved }: { scope: DocScope; edit?: any; onClose: () => void; onSaved: (t: any) => void }) {
  const [v, setV] = useState({
    name: edit?.label || "",
    hasNumber: edit?.hasNumber ?? true,
    hasExpiry: edit?.hasExpiry ?? false,
    multiple: edit?.multiple ?? false,
    required: edit?.required ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const t = edit?._id ? await api<any>(`/api/doc-types/${edit._id}`, { method: "PATCH", json: v }) : await api<any>("/api/doc-types", { method: "POST", json: { scope, ...v } });
      onSaved(t);
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  const box = (k: "hasNumber" | "hasExpiry" | "multiple" | "required", text: string, id: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" id={id} className="mt-1" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
      <span>{text}</span>
    </label>
  );
  return (
    <Modal isOpen onClose={onClose} title={edit ? `Edit "${edit.label}"` : "New document type"} description="Add any paper that is not in the list. It can then be uploaded like the others.">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label>Document name</Label>
          <Input id="dt-name" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder={scope === "COMPANY" ? "e.g. Fire NOC" : scope === "PARTNER" ? "e.g. Shop rent agreement" : "e.g. Driving licence"} />
        </div>
        {box("hasNumber", "Ask for the document number (licence / registration no.)", "dt-number")}
        {scope !== "EMPLOYEE" && box("hasExpiry", "It expires — ask for the valid-till date (the dashboard warns before it runs out)", "dt-expiry")}
        {scope !== "PARTNER" && box("multiple", "Several copies can be current at once (otherwise a new upload replaces the old one)", "dt-multiple")}
        {box("required", `Every one should have it — show it on the checklist for ${WHO[scope]}`, "dt-required")}
        {edit?.used > 0 && <p className="text-xs text-slate-500">{edit.used} paper(s) are filed under this type; renaming keeps them under it.</p>}
        {err && <Notice>{err}</Notice>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button id="dt-save" disabled={busy || v.name.trim().length < 3} onClick={save}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {edit ? "Save" : "Add type"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export type PaperStatus = "OK" | "VERIFIED" | "PENDING" | "REJECTED" | "EXPIRED" | "EXPIRING" | "MISSING" | "NONE";
export interface PaperTile {
  code: string;
  label: string;
  required?: boolean;
  status: PaperStatus;
  count?: number;
}

const TILE: Record<PaperStatus, { text: string; tone: string; box: string }> = {
  OK: { text: "on file", tone: "text-emerald-700", box: "border-slate-200 bg-white" },
  VERIFIED: { text: "verified", tone: "text-emerald-700", box: "border-slate-200 bg-white" },
  PENDING: { text: "uploaded — waiting to be checked", tone: "text-amber-700", box: "border-amber-200 bg-white" },
  REJECTED: { text: "rejected — upload again", tone: "text-rose-700", box: "border-rose-200 bg-rose-50/50" },
  EXPIRED: { text: "expired — upload the renewed one", tone: "text-rose-700", box: "border-rose-200 bg-rose-50/50" },
  EXPIRING: { text: "expires soon", tone: "text-amber-700", box: "border-amber-200 bg-white" },
  MISSING: { text: "missing — tap to upload", tone: "text-rose-700", box: "border-rose-200 bg-rose-50/50" },
  NONE: { text: "not uploaded — tap to upload", tone: "text-slate-500", box: "border-dashed border-slate-300 bg-slate-50/60" },
};

/**
 * Every document type of a section as a tile (required ones first): what is on file, what is missing,
 * and a tap to upload any of them. Types added under Settings → Document types appear here at once.
 */
export function PaperTiles({ items, onPick, disabled, id }: { items: PaperTile[]; onPick: (code: string) => void; disabled?: boolean; id?: string }) {
  const sorted = [...items].sort((a, b) => Number(!!b.required) - Number(!!a.required));
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" id={id}>
      {sorted.map((p) => {
        const s = TILE[p.status];
        const missingText = disabled && (p.status === "MISSING" || p.status === "NONE") ? (p.status === "MISSING" ? "missing" : "not uploaded") : s.text;
        return (
          <button
            key={p.code}
            type="button"
            data-key={p.code}
            data-doc={p.code}
            data-status={p.status}
            disabled={disabled}
            onClick={() => onPick(p.code)}
            className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition ${s.box} ${disabled ? "" : "hover:border-brand-300"}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold leading-snug">
                {p.label}
                {p.required && <span className="ml-1.5 rounded bg-slate-100 px-1 py-px align-middle text-[9px] font-bold uppercase text-slate-500">required</span>}
              </span>
              <span className={`text-[11px] ${s.tone}`}>
                {missingText}
                {p.count && p.count > 1 ? ` · ${p.count} copies` : ""}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
