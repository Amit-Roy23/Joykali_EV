"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, BriefcaseBusiness, Loader2, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button, cn } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { PageHeader, RoleBadge, Skeleton, StatCard } from "@/components/ui/kit";
import { api, dt, Notice } from "@/components/workflow";
import { Field } from "@/components/network";

/** Posts (designations): create new positions any time, each with an access level and its own employee-ID prefix. */
export default function PostsPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [edit, setEdit] = useState<any | null>(null);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<string | null>(null);
  const [handover, setHandover] = useState<{ from: string; to?: string } | null>(null);
  // Arriving back from Add employee: ?handover=<leaver>&to=<new joiner> opens the hand-over.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("handover")) setHandover({ from: sp.get("handover")!, to: sp.get("to") || undefined });
    if (sp.get("post")) setPeople(sp.get("post"));
  }, []);
  const load = useCallback(() => {
    api<any>("/api/posts").then(setD).catch((e) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  const groups = useMemo(() => {
    if (!d) return [];
    const s = q.trim().toLowerCase();
    const list = d.posts.filter((p: any) => !s || p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s));
    const order = [...d.levels.map((l: any) => l.role), "ADMIN"];
    return order.map((role: string) => ({ role, level: d.levels.find((l: any) => l.role === role), posts: list.filter((p: any) => p.accessRole === role) })).filter((g: any) => g.posts.length);
  }, [d, q]);
  if (!d) return err ? <Notice>{err}</Notice> : <Skeleton className="h-64" />;
  const toggle = async (p: any) => {
    setErr(null);
    try {
      await api(`/api/posts/${p._id}`, { method: "PATCH", json: { name: p.name, code: p.code, accessRole: p.accessRole, departmentId: p.department?._id, description: p.description, active: !p.active } });
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  const remove = async (p: any) => {
    if (!confirm(`Delete the post "${p.name}"?`)) return;
    setErr(null);
    try {
      await api(`/api/posts/${p._id}`, { method: "DELETE" });
      setMsg(`"${p.name}" deleted.`);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader
        eyebrow="People"
        title="Posts & designations"
        description="Create a new post whenever the company needs one — Showroom Manager, Regional Manager, Clerk, Personal Assistant … Each post has an access level that decides what its people can see and do, and its own employee-ID prefix."
        actions={
          d.canManage && (
            <Button onClick={() => setEdit({})}>
              <Plus className="h-4 w-4" /> New post
            </Button>
          )
        }
      />
      {err && <Notice>{err}</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Posts" value={d.posts.filter((p: any) => p.active).length} sub={`${d.posts.filter((p: any) => !p.active).length} switched off`} icon={BriefcaseBusiness} tone="brand" />
        <StatCard label="People in posts" value={d.posts.reduce((s: number, p: any) => s + p.holders, 0)} tone="emerald" />
        <StatCard label="Empty posts" value={d.posts.filter((p: any) => p.active && !p.holders).length} sub="no one appointed yet" tone="slate" />
        <StatCard label="Access levels" value={d.levels.length} sub="managed in Roles & Access" tone="sky" />
      </div>
      <Input id="post-q" className="max-w-xs" placeholder="Search post or prefix" value={q} onChange={(e) => setQ(e.target.value)} />
      {groups.map((g: any) => (
        <Card key={g.role} className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
            <RoleBadge role={g.role} />
            <span className="text-xs text-slate-600">{g.level?.means || "Full system administration."}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {g.posts.map((p: any) => (
              <li key={p._id} className={cn("flex flex-wrap items-center gap-2 px-4 py-3 text-sm", !p.active && "opacity-50")}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {p.name} <span className="ml-1 font-mono text-xs text-brand-700">JKE-{p.code}-0001</span>
                    {!p.active && <Badge variant="secondary" className="ml-2">off</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {p.holders} {p.holders === 1 ? "person" : "people"}
                    {p.department?.name ? ` · ${p.department.name}` : ""}
                    {p.description ? ` · ${p.description}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="outline" id={`post-people-${p.code}`} onClick={() => setPeople(p._id)}>
                  <Users className="h-4 w-4" /> People
                </Button>
                {d.canManage && d.levels.find((l: any) => l.role === p.accessRole)?.allowed !== false && p.accessRole !== "ADMIN" && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setEdit(p)} title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <button className="text-xs font-semibold text-slate-600" onClick={() => toggle(p)}>
                      {p.active ? "Switch off" : "Switch on"}
                    </button>
                    {p.holders === 0 && (
                      <Button size="sm" variant="ghost" onClick={() => remove(p)} title="Delete">
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {people && (
        <PostPeople
          id={people}
          canManage={d.canManage}
          onClose={() => setPeople(null)}
          onHandover={(from) => setHandover({ from })}
        />
      )}
      {handover && (
        <HandoverModal
          fromId={handover.from}
          toId={handover.to}
          onClose={() => {
            setHandover(null);
            window.history.replaceState(null, "", "/employees/posts");
          }}
          onDone={(m) => {
            setHandover(null);
            setPeople(null);
            window.history.replaceState(null, "", "/employees/posts");
            setMsg(m);
            load();
          }}
        />
      )}
      {edit && <PostForm p={edit} d={d} onClose={() => setEdit(null)} onSaved={(m) => { setMsg(m); load(); }} />}
    </div>
  );
}

function PostForm({ p, d, onClose, onSaved }: { p: any; d: any; onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState({ name: p.name || "", code: p.code || "", accessRole: p.accessRole || "", departmentId: p.department?._id || "", description: p.description || "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const level = d.levels.find((l: any) => l.role === v.accessRole);
  const suggest = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 4);
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api(p._id ? `/api/posts/${p._id}` : "/api/posts", { method: p._id ? "PATCH" : "POST", json: v });
      onSaved(p._id ? `"${v.name}" updated.` : `Post "${v.name}" created — choose it in Add employee.`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={p._id ? `Edit ${p.name}` : "New post"} description="The access level decides what people in this post can see and do. Fine-tune each access level under Roles & Access." maxWidth="xl">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Post name">
          <Input
            id="pf-name"
            value={v.name}
            placeholder="e.g. Regional Manager"
            onChange={(e) => setV({ ...v, name: e.target.value, code: p._id || (v.code && v.code !== suggest(v.name)) ? v.code : suggest(e.target.value) })}
          />
        </Field>
        <Field label="Employee ID prefix (2–4 letters)">
          <Input id="pf-code" value={v.code} maxLength={4} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} />
        </Field>
        <Field label="Access level" className="sm:col-span-2">
          <select id="pf-role" className="field" value={v.accessRole} disabled={!!p._id && p.holders > 0} onChange={(e) => setV({ ...v, accessRole: e.target.value })}>
            <option value="">Choose what this post can do…</option>
            {d.levels
              .filter((l: any) => l.allowed)
              .map((l: any) => (
                <option key={l.role} value={l.role}>
                  {l.label}
                </option>
              ))}
          </select>
        </Field>
        {level && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 sm:col-span-2">{level.means}{level.needs ? ` Each person is linked to one ${level.needs === "outlet" ? "showroom" : "warehouse"} when appointed.` : ""}</p>}
        {!!p._id && p.holders > 0 && <p className="text-xs text-amber-700 sm:col-span-2">People hold this post, so its access level is locked. Create a new post and move them if their access should change.</p>}
        <Field label="Department (optional)">
          <select id="pf-dept" className="field" value={v.departmentId} onChange={(e) => setV({ ...v, departmentId: e.target.value })}>
            <option value="">—</option>
            {d.departments.map((x: any) => (
              <option key={x._id} value={x._id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description (optional)">
          <Input id="pf-desc" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </Field>
        {v.code && <p className="text-xs text-slate-500 sm:col-span-2">New people in this post get IDs like <b className="font-mono">JKE-{v.code}-0001</b>. Existing IDs never change.</p>}
      </div>
      {err && <Notice className="mt-3">{err}</Notice>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={busy || !v.name || !v.code || !v.accessRole} onClick={save}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {p._id ? "Save" : "Create post"}
        </Button>
      </div>
    </Modal>
  );
}

const kindWord: Record<string, string> = { ZONE: "zone", DISTRICT: "district", AREA: "area" };

/** One post's people: who holds it, who is leaving, who held it before, and past hand-overs. */
function PostPeople({ id, canManage, onClose, onHandover }: { id: string; canManage: boolean; onClose: () => void; onHandover: (from: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<any>(`/api/posts/${id}`).then(setD).catch((e) => setErr(e.message));
  }, [id]);
  const Row = ({ p, tone }: { p: any; tone: "current" | "leaving" | "former" }) => (
    <li className="flex flex-wrap items-center gap-2 py-2.5 text-sm" data-holder={p.employeeCode}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          <Link href={`/employees/${p._id}`} className="hover:text-brand-700">
            {p.name}
          </Link>{" "}
          <span className="font-mono text-xs text-slate-500">{p.employeeCode}</span>
          {tone === "leaving" && <Badge variant="warning" className="ml-2">Leaving{p.leaving?.lwd ? ` · LWD ${dt(p.leaving.lwd)}` : p.exitDate ? ` · ${dt(p.exitDate)}` : ""}</Badge>}
          {tone === "former" && <Badge variant="secondary" className="ml-2">Left{p.exitDate ? ` ${dt(p.exitDate)}` : ""}</Badge>}
          {p.handedOver && <Badge variant="success" className="ml-2">Handed over</Badge>}
        </p>
        <p className="text-xs text-slate-500">
          Joined {dt(p.joiningDate)}
          {p.manager ? ` · reports to ${p.manager}` : ""}
          {p.territories.length ? ` · ${p.territories.join(", ")}` : ""}
        </p>
      </div>
      {canManage && (tone !== "current" ? !p.handedOver || tone === "leaving" : true) && (
        <Button size="sm" variant={tone === "current" ? "ghost" : "outline"} id={`handover-${p.employeeCode}`} onClick={() => onHandover(p._id)}>
          <ArrowRightLeft className="h-4 w-4" /> {tone === "current" ? "Hand over" : "Hand over to successor"}
        </Button>
      )}
    </li>
  );
  return (
    <Modal isOpen onClose={onClose} title={d ? `${d.post.name} — people` : "People"} description="Who holds this post now, who is leaving and who held it before. When someone leaves, hand their work to the person who replaces them." maxWidth="2xl">
      {err && <Notice>{err}</Notice>}
      {!d ? (
        !err && <Skeleton className="h-40" />
      ) : (
        <div className="space-y-4">
          {canManage && d.post.active && (
            <div className="flex flex-wrap gap-2">
              <Link href={`/employees?add=${d.post._id}`}>
                <Button size="sm" id="post-add-person">
                  <UserPlus className="h-4 w-4" /> Add a person to this post
                </Button>
              </Link>
            </div>
          )}
          <section>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">In this post ({d.current.length})</h4>
            {d.current.length ? <ul className="divide-y divide-slate-100">{d.current.map((p: any) => <Row key={p._id} p={p} tone="current" />)}</ul> : <p className="py-2 text-sm text-slate-500">Nobody holds this post right now.</p>}
          </section>
          {d.leaving.length > 0 && (
            <section>
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-700">Leaving ({d.leaving.length})</h4>
              <ul className="divide-y divide-slate-100">{d.leaving.map((p: any) => <Row key={p._id} p={p} tone="leaving" />)}</ul>
            </section>
          )}
          {d.former.length > 0 && (
            <section>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Held before ({d.former.length})</h4>
              <ul className="divide-y divide-slate-100">{d.former.map((p: any) => <Row key={p._id} p={p} tone="former" />)}</ul>
            </section>
          )}
          {d.handovers.length > 0 && (
            <section>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Hand-overs</h4>
              <ul className="divide-y divide-slate-100 text-sm">
                {d.handovers.map((h: any) => (
                  <li key={h._id} className="py-2">
                    <p>
                      <b>{h.fromName}</b> → <b>{h.toName}</b> <span className="text-xs text-slate-500">· {dt(h.at)} by {h.byName}</span>
                    </p>
                    <p className="text-xs text-slate-500">{movedText(h.moved) || "Post only"}{h.note ? ` · ${h.note}` : ""}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

function movedText(m: any) {
  return [
    m.territories?.length && `areas ${m.territories.join(", ")}`,
    m.manager && "manager",
    m.reportees && `${m.reportees} team`,
    m.dealers && `${m.dealers} dealers`,
    m.distributors && `${m.distributors} distributors`,
    m.outlets && `${m.outlets} showroom`,
    m.warehouses && `${m.warehouses} warehouse`,
    m.schemes && `${m.schemes} schemes`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Hand an outgoing person's work to their successor. */
function HandoverModal({ fromId, toId, onClose, onDone }: { fromId: string; toId?: string; onClose: () => void; onDone: (m: string) => void }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [to, setTo] = useState(toId || "");
  const [note, setNote] = useState("");
  const [takeManager, setTakeManager] = useState(true);
  const [confirmActive, setConfirmActive] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<any>(`/api/posts/handover?from=${fromId}`).then(setD).catch((e) => setErr(e.message));
  }, [fromId]);
  const e = d?.employee;
  const stillWorking = e && e.status === "ACTIVE" && !e.leaving && !e.exitDate;
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<any>("/api/posts/handover", { method: "POST", json: { fromId, toId: to, note, takeManager, confirmActive } });
      const who = d.candidates.find((c: any) => c._id === to)?.name || "the successor";
      onDone(`${e.name}'s work handed to ${who}${r.summary.length ? ` — ${r.summary.join(" · ")}` : ""}.${r.warnings.length ? ` Note: ${r.warnings.join(" ")}` : ""}`);
    } catch (x: any) {
      setErr(x.message);
      setBusy(false);
    }
  };
  const list = (label: string, items: any[], fmt: (x: any) => string = (x) => x.name) =>
    items.length > 0 && (
      <li>
        <b>{label}:</b> {items.map(fmt).join(", ")}
      </li>
    );
  return (
    <Modal isOpen onClose={onClose} title={e ? `Hand over ${e.name}'s work` : "Hand over"} description="Everything this person looked after moves to the person who takes over, with dated history." maxWidth="xl">
      {!d ? (
        err ? <Notice>{err}</Notice> : <Skeleton className="h-40" />
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
            <p className="font-semibold">
              {e.name} <span className="font-mono text-xs text-slate-500">{e.employeeCode}</span> · {e.designation}
              {e.status !== "ACTIVE" ? <Badge variant="secondary" className="ml-2">Left</Badge> : e.leaving || e.exitDate ? <Badge variant="warning" className="ml-2">Leaving</Badge> : null}
            </p>
            <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600" id="ho-holds">
              {d.manager && <li><b>Reports to:</b> {d.manager.name}</li>}
              {list("Areas", d.territories, (t) => `${t.name} (${kindWord[t.kind] || t.kind})${t.open ? "" : t.takenBy ? ` — now with ${t.takenBy}` : " — closed"}`)}
              {list("Team", d.reportees)}
              {list("Dealers", d.dealers)}
              {list("Distributors", d.distributors)}
              {list("Showroom", d.outlets)}
              {list("Warehouse", d.warehouses)}
              {list("Incentive schemes", d.schemes)}
              {!d.territories.length && !d.reportees.length && !d.dealers.length && !d.distributors.length && !d.outlets.length && !d.warehouses.length && !d.schemes.length && <li>No areas, team or dealers on record — only the post changes hands.</li>}
            </ul>
            {d.cashAccounts.length > 0 && (
              <p className="mt-2 text-xs font-semibold text-amber-700">
                Holds cash box {d.cashAccounts.map((c: any) => c.name).join(", ")} — the cash is handed over separately under{" "}
                <Link href="/accounts/handover" className="underline">
                  Accounts › Cash Handover
                </Link>{" "}
                so it is counted and accepted.
              </p>
            )}
          </div>
          <Field label="Who takes over">
            <select id="ho-to" className="field" value={to} onChange={(x) => setTo(x.target.value)}>
              <option value="">Choose the successor…</option>
              {d.candidates.map((c: any) => (
                <option key={c._id} value={c._id}>
                  {c.name} · {c.employeeCode} · {c.designation}
                  {c.samePost ? "" : " (other post)"}
                  {c.areas ? ` · has ${c.areas} area(s)` : ""}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-xs text-slate-500">
            New joiner not added yet?{" "}
            <Link id="ho-add-new" href={`/employees?addFor=${fromId}`} className="font-semibold text-brand-700">
              Add the new person first
            </Link>{" "}
            — you come straight back here with them chosen.
          </p>
          {d.manager && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" id="ho-manager" checked={takeManager} onChange={(x) => setTakeManager(x.target.checked)} /> The successor reports to {d.manager.name}, like {e.name} did
            </label>
          )}
          <Field label="Note (optional)">
            <Input id="ho-note" value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. resigned, LWD 30 Nov" />
          </Field>
          {stillWorking && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <input type="checkbox" id="ho-confirm" className="mt-1" checked={confirmActive} onChange={(x) => setConfirmActive(x.target.checked)} />
              {e.name} is still working and has not resigned. Tick to move their work anyway (for a transfer or a change of job).
            </label>
          )}
          {err && <Notice>{err}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button id="ho-save" disabled={busy || !to || (stillWorking && !confirmActive)} onClick={submit}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Hand over
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
