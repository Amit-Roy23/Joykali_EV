"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { api, dt, Notice } from "@/components/workflow";
import { EditButton } from "@/components/crud";

/**
 * Portal logins of a dealer / distributor: the Admin (or BH) adds each login with its password,
 * resets a forgotten password and switches a login off. The partner chooses their own password at
 * the first sign-in (unless the box is unticked).
 */
export function PortalLogins({ type, partyId, partyName, phone, canManage }: { type: "dealer" | "distributor"; partyId: string; partyName: string; phone?: string; canManage: boolean }) {
  const base = `/api/${type === "dealer" ? "dealers" : "distributors"}/${partyId}/users`;
  const [list, setList] = useState<any[] | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: phone || "", password: "", confirm: "", mustChangePassword: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const load = useCallback(() => {
    api<any[]>(base).then(setList).catch(() => setList([]));
  }, [base]);
  useEffect(load, [load]);
  const add = async () => {
    setErr(null);
    if (f.password !== f.confirm) return setErr("The two passwords do not match");
    setBusy(true);
    try {
      const r = await api<any>(base, { method: "POST", json: f });
      setOpen(false);
      setOk(`Login created: ${r.email} (${r.employeeCode}). Give them the password you set.`);
      setF({ name: "", email: "", phone: phone || "", password: "", confirm: "", mustChangePassword: true });
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (u: any) => {
    setErr(null);
    try {
      await api(`${base}/${u._id}`, { method: "PUT", json: { status: u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } });
      load();
    } catch (e: any) {
      setOk(null);
      setErr(e.message);
    }
  };
  return (
    <Card className="p-4 sm:p-5" data-portal-logins={type}>
      <div className="mb-2 flex items-center justify-between">
        <p className="font-display text-[15px] font-semibold">Portal logins</p>
        {canManage && (
          <Button size="sm" variant="outline" onClick={() => (setErr(null), setOk(null), setOpen(true))} id={`add-login-${type}`}>
            <UserPlus className="h-3.5 w-3.5" /> Add login
          </Button>
        )}
      </div>
      {ok && <Notice tone="success" className="mb-2">{ok}</Notice>}
      {err && !open && <Notice className="mb-2">{err}</Notice>}
      {!list ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-slate-500">No portal login yet — add one so {partyName} can place orders and see their account.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {list.map((u: any) => (
            <li key={u._id} className="flex flex-wrap items-center justify-between gap-2" data-login={u.email}>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{u.name}</span>
                <span className="block truncate text-xs text-slate-500">
                  {u.email} · <span className="font-mono">{u.employeeCode}</span>
                  {u.lastLoginAt ? ` · last in ${dt(u.lastLoginAt)}` : " · never signed in"}
                </span>
              </span>
              <StatusBadge status={u.status} />
              {canManage && (
                <span className="flex items-center">
                  <EditButton
                    iconOnly
                    title={`Reset password — ${u.name}`}
                    url={`${base}/${u._id}`}
                    initial={{ password: "" }}
                    fields={[{ key: "password", label: "New password", hint: "8+ characters with letters and numbers. They choose their own at the next sign-in." }]}
                    onSaved={() => (setOk(`Password reset for ${u.email}.`), load())}
                  />
                  <Button size="sm" variant="ghost" onClick={() => toggle(u)}>
                    {u.status === "ACTIVE" ? "Switch off" : "Switch on"}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Modal isOpen onClose={() => setOpen(false)} title={`New login for ${partyName}`} maxWidth="md">
          <div className="grid gap-3">
            {[
              ["name", "Person's name", "text"],
              ["email", "Email (used to sign in)", "email"],
              ["phone", "Mobile", "tel"],
              ["password", "Password", "password"],
              ["confirm", "Password again", "password"],
            ].map(([k, l, t]) => (
              <div key={k} className="space-y-1.5">
                <Label>{l}</Label>
                <Input id={`pl-${k}`} type={t} autoComplete={t === "password" ? "new-password" : "off"} value={(f as any)[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
              </div>
            ))}
            <p className="text-xs text-slate-500">At least 8 characters, with letters and numbers.</p>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={f.mustChangePassword} onChange={(e) => setF({ ...f, mustChangePassword: e.target.checked })} /> Ask them to choose their own password at the first sign-in
            </label>
          </div>
          {err && <Notice className="mt-3">{err}</Notice>}
          <div className="modal-actions mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={add} id="pl-save">
              Create login
            </Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
