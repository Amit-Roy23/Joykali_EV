"use client";

import React, { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Input, Label } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";

/**
 * Delete button for any master record. Asks first; the server refuses when the record is still used
 * (sales, purchases, payslips …) and says where — then "Mark inactive" is offered when the caller can do that.
 */
export function DeleteButton({
  kind,
  id,
  name,
  onDeleted,
  onDeactivate,
  size = "sm",
  label = "Delete",
  iconOnly = false,
}: {
  kind: string;
  id: string;
  name: string;
  onDeleted: () => void;
  /** Offered when the record is in use. */
  onDeactivate?: () => Promise<void> | void;
  size?: "sm" | "default";
  label?: string;
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [inUse, setInUse] = useState(false);
  const close = () => {
    setOpen(false);
    setErr(null);
    setInUse(false);
  };
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/records/${kind}/${id}`, { method: "DELETE" });
      close();
      onDeleted();
    } catch (e: any) {
      setErr(e.message);
      setInUse(/cannot be deleted|used in/i.test(e.message));
    } finally {
      setBusy(false);
    }
  };
  const deactivate = async () => {
    if (!onDeactivate) return;
    setBusy(true);
    try {
      await onDeactivate();
      close();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        size={size}
        variant="ghost"
        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        data-delete={`${kind}:${name}`}
        title={`Delete ${name}`}
      >
        <Trash2 className="h-3.5 w-3.5" />
        {!iconOnly && label}
      </Button>
      <Modal isOpen={open} onClose={close} title={`Delete ${name}?`}>
        <p className="text-sm text-slate-600">
          This removes it for good. It is allowed only while nothing uses it yet — anything that already has sales, purchases, payslips or other records is kept, and can be marked inactive
          instead.
        </p>
        {err && (
          <Notice className="mt-3" tone={inUse ? "warning" : "error"}>
            {err}
          </Notice>
        )}
        <div className="modal-actions mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          {inUse && onDeactivate ? (
            <Button onClick={deactivate} disabled={busy} id="crud-deactivate">
              Mark inactive
            </Button>
          ) : (
            <Button className="bg-rose-600 hover:bg-rose-700" onClick={go} disabled={busy || inUse} id="crud-confirm-delete">
              Delete
            </Button>
          )}
        </div>
      </Modal>
    </>
  );
}

/** Edit a dealer / distributor's details and status; delete only if it never traded. */
export function PartyEditButton({ type, party, onSaved, onDeleted }: { type: "dealer" | "distributor"; party: any; onSaved: () => void; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = () => {
    setF({ name: party.name || "", ownerName: party.ownerName || "", phone: party.phone || "", email: party.email || "", address: party.address || "", city: party.city || "", pincode: party.pincode || "", gstin: party.gstin || "", status: party.status || "ACTIVE" });
    setErr(null);
    setOpen(true);
  };
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body: any = { ...f };
      if (type === "distributor") delete body.gstin; // a distributor's GSTIN is fixed at registration
      await api(`/api/${type === "dealer" ? "dealers" : "distributors"}/${party._id}`, { method: "PUT", json: body });
      setOpen(false);
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const statuses = type === "dealer" ? ["ACTIVE", "PENDING", "INACTIVE"] : ["ACTIVE", "ON_HOLD", "PENDING", "INACTIVE"];
  return (
    <>
      <Button size="sm" variant="outline" onClick={start} id={`edit-${type}`}>
        <Pencil className="h-3.5 w-3.5" /> Edit
      </Button>
      {open && f && (
        <Modal isOpen onClose={() => setOpen(false)} title={`Edit ${party.name}`} maxWidth="2xl">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["name", "Business name"],
              ["ownerName", "Owner"],
              ["phone", "Phone"],
              ["email", "Email"],
              ["address", "Address"],
              ["city", "City"],
              ["pincode", "PIN code"],
              ...(type === "dealer" ? [["gstin", "GSTIN"]] : []),
            ].map(([k, l]) => (
              <div key={k} className="space-y-1.5">
                <Label>{l}</Label>
                <Input id={`party-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: k === "gstin" ? e.target.value.toUpperCase() : e.target.value })} />
              </div>
            ))}
            <div className="space-y-1.5">
              <Label>Status</Label>
              <select id="party-status" className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s === "ON_HOLD" ? "On hold" : s.charAt(0) + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
              {f.status === "INACTIVE" && <p className="text-xs text-amber-700">Inactive also blocks their portal logins.</p>}
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">Credit limit and credit days change only through an approved credit request.</p>
          {err && <Notice className="mt-3">{err}</Notice>}
          <div className="modal-actions mt-4 flex flex-wrap justify-end gap-2">
            <span className="mr-auto">
              <DeleteButton
                kind={type}
                id={party._id}
                name={party.name}
                onDeleted={() => (setOpen(false), onDeleted())}
                onDeactivate={async () => {
                  await api(`/api/${type === "dealer" ? "dealers" : "distributors"}/${party._id}`, { method: "PUT", json: { status: "INACTIVE" } });
                  setOpen(false);
                  onSaved();
                }}
              />
            </span>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy} id="party-save">
              Save
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

export interface EditField {
  key: string;
  label: string;
  type?: "text" | "date" | "number" | "select" | "checkbox";
  options?: Array<[string, string]>;
  hint?: string;
  upper?: boolean;
}

/** A small "Edit" form: any fields, saved with PUT/PATCH to `url`; optional delete inside. */
export function EditButton({
  title,
  fields,
  initial,
  url,
  method = "PUT",
  onSaved,
  del,
  note,
  label = "Edit",
  iconOnly = false,
  id,
}: {
  title: string;
  fields: EditField[];
  initial: Record<string, any>;
  url: string;
  method?: "PUT" | "PATCH";
  onSaved: () => void;
  del?: { kind: string; id: string; name: string; onDeleted: () => void; onDeactivate?: () => Promise<void> | void };
  note?: string;
  label?: string;
  iconOnly?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Record<string, any>>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(url, { method, json: f });
      setOpen(false);
      onSaved();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        size="sm"
        variant={iconOnly ? "ghost" : "outline"}
        id={id}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setF(initial);
          setErr(null);
          setOpen(true);
        }}
      >
        <Pencil className="h-3.5 w-3.5" />
        {!iconOnly && label}
      </Button>
      {open && (
        <Modal isOpen onClose={() => setOpen(false)} title={title}>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((fl) => (
              <div key={fl.key} className={fl.type === "checkbox" ? "flex items-center gap-2 sm:col-span-2" : "space-y-1.5"}>
                {fl.type === "checkbox" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" id={`edit-${fl.key}`} checked={!!f[fl.key]} onChange={(e) => setF({ ...f, [fl.key]: e.target.checked })} /> {fl.label}
                  </label>
                ) : (
                  <>
                    <Label>{fl.label}</Label>
                    {fl.type === "select" ? (
                      <select id={`edit-${fl.key}`} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" value={f[fl.key] ?? ""} onChange={(e) => setF({ ...f, [fl.key]: e.target.value })}>
                        {(fl.options || []).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input id={`edit-${fl.key}`} type={fl.type || "text"} value={f[fl.key] ?? ""} onChange={(e) => setF({ ...f, [fl.key]: fl.upper ? e.target.value.toUpperCase() : e.target.value })} />
                    )}
                  </>
                )}
                {fl.hint && <p className="text-xs text-slate-500">{fl.hint}</p>}
              </div>
            ))}
          </div>
          {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
          {err && <Notice className="mt-3">{err}</Notice>}
          <div className="modal-actions mt-4 flex flex-wrap justify-end gap-2">
            {del && (
              <span className="mr-auto">
                <DeleteButton {...del} onDeleted={() => (setOpen(false), del.onDeleted())} />
              </span>
            )}
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={busy} id="edit-save">
              Save
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Remove a wrongly entered document after giving a reason (DELETE url with { reason }). */
export function RemoveWithReason({ url, name, onDone, help, label = "Remove entry" }: { url: string; name: string; onDone: () => void; help: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(url, { method: "DELETE", json: { reason } });
      setOpen(false);
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => (setErr(null), setReason(""), setOpen(true))} id="remove-entry">
        <Trash2 className="h-3.5 w-3.5" /> {label}
      </Button>
      {open && (
        <Modal isOpen onClose={() => setOpen(false)} title={`${label}: ${name}`}>
          <p className="text-sm text-slate-600">{help}</p>
          <div className="mt-3 space-y-1.5">
            <Label>Reason</Label>
            <Input id="remove-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice by mistake" />
          </div>
          {err && <Notice className="mt-3">{err}</Notice>}
          <div className="modal-actions mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button className="bg-rose-600 hover:bg-rose-700" disabled={busy || reason.trim().length < 5} onClick={go} id="remove-go">
              {label}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
