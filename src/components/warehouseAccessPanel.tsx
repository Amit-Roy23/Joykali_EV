"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Warehouse as WarehouseIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { api, Notice } from "@/components/workflow";

/** Roles whose warehouse access the Admin can limit from the employee page. */
export const WAREHOUSE_ACCESS_ROLES = ["ASM"];

/** "Warehouse access" card: which warehouses' stock this person sees and sells from. Admin edits it. */
export function WarehouseAccessPanel({ employeeId, role, name }: { employeeId: string; role: string; name: string }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    api<any>(`/api/employees/${employeeId}/warehouses`).then(setD).catch((e) => setErr(e.message));
  }, [employeeId]);
  useEffect(() => {
    if (WAREHOUSE_ACCESS_ROLES.includes(role)) load();
  }, [load, role]);
  if (!WAREHOUSE_ACCESS_ROLES.includes(role)) return null;
  if (err) return <Notice>{err}</Notice>;
  if (!d) return null;

  const names = d.warehouses.filter((w: any) => d.access.includes(String(w._id)));
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/employees/${employeeId}/warehouses`, { method: "PUT", json: { warehouseIds: [...pick] } });
      setOpen(false);
      setMsg("Warehouse access saved");
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id="warehouse-access">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-sm">
          <WarehouseIcon className="h-4 w-4 text-brand-600" /> Warehouse access
        </CardTitle>
        {d.canEdit && (
          <Button
            id="warehouse-access-edit"
            size="sm"
            variant="outline"
            onClick={() => {
              setPick(new Set(d.access));
              setOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" /> Change
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {msg && <Notice tone="success">{msg}</Notice>}
        {names.length ? (
          <div className="flex flex-wrap gap-1.5" id="warehouse-access-list">
            {names.map((w: any) => (
              <Badge key={w._id} variant="secondary">
                {w.name}
              </Badge>
            ))}
          </div>
        ) : (
          <p className="text-slate-600" id="warehouse-access-list">
            All warehouses
          </p>
        )}
        <p className="text-xs text-slate-500">Stock is shown, and vehicles can be sold, only from these warehouses. Dealer and showroom stock is not affected.</p>
      </CardContent>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={`Warehouse access — ${name}`} description="Tick the warehouses this person may see. Leave all unticked for every warehouse.">
        <div className="space-y-2">
          {d.warehouses.map((w: any) => (
            <label key={w._id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <input
                type="checkbox"
                data-warehouse={w.code}
                checked={pick.has(String(w._id))}
                onChange={(e) => {
                  const n = new Set(pick);
                  if (e.target.checked) n.add(String(w._id));
                  else n.delete(String(w._id));
                  setPick(n);
                }}
              />
              <span className="font-medium">{w.name}</span>
              <span className="text-xs text-slate-500">
                {w.code}
                {w.city ? ` · ${w.city}` : ""}
                {w.isMain ? " · main" : ""}
              </span>
            </label>
          ))}
          {err && <Notice>{err}</Notice>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button id="warehouse-access-save" disabled={busy} onClick={save}>
              Save
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
