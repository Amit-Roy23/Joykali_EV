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
