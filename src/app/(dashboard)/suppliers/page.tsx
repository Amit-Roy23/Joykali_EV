"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, PlusCircle, Store } from "lucide-react";
import { useSession } from "@/components/layout/session";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Modal } from "@/components/ui/modal";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/kit";
import { api, Notice } from "@/components/workflow";
import { DeleteButton } from "@/components/crud";
import Link from "next/link";

const EMPTY = { name: "", gstin: "", contactPerson: "", phone: "", email: "", address: "", city: "Kolkata", state: "West Bengal" };

/** Vehicle makers and parts suppliers: add, edit, switch off, delete (only if never used). */
export default function SuppliersPage() {
  const { can } = useSession();
  const [list, setList] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [edit, setEdit] = useState<null | { id?: string; form: typeof EMPTY }>(null);
  const load = useCallback(() => {
    api<any[]>("/api/suppliers?all=1").then(setList).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  const manage = can("purchase.manage");
  const setActive = async (s: any, isActive: boolean) => {
    await api(`/api/suppliers/${s._id}`, { method: "PUT", json: { ...s, isActive } });
    load();
  };
  const shown = (list || []).filter((s) => showInactive || s.isActive !== false);
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="Purchases"
        title="Suppliers"
        description="Vehicle makers, battery and parts suppliers. A supplier that already has purchases cannot be deleted — mark it inactive instead."
        actions={
          manage && (
            <Button onClick={() => setEdit({ form: { ...EMPTY } })} id="add-supplier">
              <PlusCircle className="h-4 w-4" /> Add supplier
            </Button>
          )
        }
      />
      {err && <Notice>{err}</Notice>}
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive suppliers
      </label>
      {!list ? (
        <Skeleton className="h-48" />
      ) : shown.length === 0 ? (
        <Card>
          <EmptyState icon={Store} title="No suppliers yet" description='Add the vehicle maker you buy from with "Add supplier".' />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead>GSTIN</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Place</TableHead>
                  <TableHead>Status</TableHead>
                  {manage && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((s) => (
                  <TableRow key={s._id} data-supplier={s.name}>
                    <TableCell className="font-semibold">
                      {can("accounts.view") ? (
                        <Link href={`/suppliers/${s._id}`} className="text-brand-700 hover:underline">
                          {s.name}
                        </Link>
                      ) : (
                        s.name
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.gstin || "—"}</TableCell>
                    <TableCell className="text-xs">
                      {s.contactPerson}
                      <span className="block text-slate-500">
                        {s.phone}
                        {s.email ? ` · ${s.email}` : ""}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">{[s.city, s.state].filter(Boolean).join(", ")}</TableCell>
                    <TableCell>
                      <Badge variant={s.isActive === false ? "secondary" : "success"}>{s.isActive === false ? "Inactive" : "Active"}</Badge>
                    </TableCell>
                    {manage && (
                      <TableCell className="whitespace-nowrap text-right">
                        <Button size="sm" variant="ghost" onClick={() => setEdit({ id: s._id, form: { ...EMPTY, ...s } })} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setActive(s, s.isActive === false)}>
                          {s.isActive === false ? "Activate" : "Deactivate"}
                        </Button>
                        <DeleteButton kind="supplier" id={s._id} name={s.name} onDeleted={load} onDeactivate={() => setActive(s, false)} iconOnly />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      {edit && <SupplierForm {...edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), load())} />}
    </div>
  );
}

function SupplierForm({ id, form: initial, onClose, onSaved }: { id?: string; form: typeof EMPTY; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(id ? `/api/suppliers/${id}` : "/api/suppliers", { method: id ? "PUT" : "POST", json: f });
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const field = (k: keyof typeof EMPTY, label: string, extra: any = {}) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input id={`sup-${k}`} value={(f as any)[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} />
    </div>
  );
  return (
    <Modal isOpen onClose={onClose} title={id ? `Edit ${initial.name}` : "Add supplier"}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {field("name", "Company name *")}
          {field("gstin", "GSTIN", { className: "font-mono uppercase" })}
          {field("contactPerson", "Contact person")}
          {field("phone", "Phone *")}
          {field("email", "Email", { type: "email" })}
          {field("city", "City")}
          {field("state", "State")}
          {field("address", "Address")}
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="modal-actions flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} id="sup-save">
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
