"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FilePlus2, Pencil, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Skeleton } from "@/components/ui/kit";
import { api, Notice } from "@/components/workflow";
import { DocScope, DocTypeForm } from "@/components/docTypes";

const TABS: Array<{ scope: DocScope; label: string; where: string }> = [
  { scope: "COMPANY", label: "Company papers", where: "Company Documents" },
  { scope: "PARTNER", label: "Dealer / distributor papers", where: "the KYC box on each dealer and distributor" },
  { scope: "EMPLOYEE", label: "Employee papers", where: "each employee's Documents (and Add employee)" },
];

/** Every document type in one place: the built-in ones and those added later. */
export default function DocumentTypesPage() {
  const [scope, setScope] = useState<DocScope>("COMPANY");
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("scope");
    if (s && TABS.some((t) => t.scope === s)) setScope(s as DocScope);
  }, []);
  const load = useCallback(() => {
    setD(null);
    api<any>(`/api/doc-types?scope=${scope}`).then(setD).catch((e) => setErr(e.message));
  }, [scope]);
  useEffect(load, [load]);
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
  const tab = TABS.find((t) => t.scope === scope)!;
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="Documents"
        title="Document types"
        description="The papers the system asks for. Add a new type any time a new paper has to be kept — it then appears in the upload list."
        actions={
          d?.canManage && (
            <Button id="dt-new" onClick={() => setForm({})}>
              <FilePlus2 className="h-4 w-4" /> New document type
            </Button>
          )
        }
      />
      <div className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.scope}
            id={`dt-tab-${t.scope}`}
            onClick={() => (setScope(t.scope), setMsg(null), setErr(null))}
            className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", scope === t.scope ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-600")}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">Uploaded from {tab.where}.</p>
      {msg && <Notice tone="success">{msg}</Notice>}
      {err && <Notice>{err}</Notice>}
      {!d ? (
        <Skeleton className="h-64" />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-slate-100 text-sm" id="dt-list">
            {d.types.map((t: any) => (
              <li key={t.code} data-code={t.code} className={cn("flex flex-wrap items-center gap-2 px-5 py-3", !t.active && "opacity-50")}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {t.label}
                    {t.builtin ? <Badge variant="secondary" className="ml-2">built-in</Badge> : <Badge variant="info" className="ml-2">added</Badge>}
                    {t.required && <Badge variant="warning" className="ml-1">checklist</Badge>}
                    {!t.active && <Badge className="ml-1">off</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {[t.hasNumber && "number", t.hasExpiry && "valid-till date", scope !== "PARTNER" && (t.multiple ? "several copies" : "one current copy")].filter(Boolean).join(" · ") || "file only"}
                    {!t.builtin && ` · ${t.used || 0} uploaded`}
                  </p>
                </div>
                {d.canManage && !t.builtin && (
                  <>
                    <Button size="sm" variant="ghost" title="Edit" onClick={() => setForm(t)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <button className="text-xs font-semibold text-slate-600" onClick={() => act(() => api(`/api/doc-types/${t._id}`, { method: "PATCH", json: { active: !t.active } }), `"${t.label}" switched ${t.active ? "off" : "on"}`)}>
                      {t.active ? "Switch off" : "Switch on"}
                    </button>
                    {!t.used && (
                      <Button size="sm" variant="ghost" title="Delete" onClick={() => confirm(`Delete "${t.label}"?`) && act(() => api(`/api/doc-types/${t._id}`, { method: "DELETE" }), `"${t.label}" deleted`)}>
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {form && (
        <DocTypeForm
          scope={scope}
          edit={form._id ? form : undefined}
          onClose={() => setForm(null)}
          onSaved={(t) => {
            setForm(null);
            setMsg(form._id ? `"${t.label}" saved.` : `"${t.label}" added — it is now in the upload list.`);
            load();
          }}
        />
      )}
    </div>
  );
}
