import mongoose from "mongoose";
import { JWTPayload, UserRole } from "@/types";
import { User } from "@/models/User";
import { Post } from "@/models/Post";
import { PostHandover } from "@/models/PostHandover";
import { ReportingHistory } from "@/models/ReportingHistory";
import { Territory } from "@/models/Territory";
import { TerritoryAssignment } from "@/models/TerritoryAssignment";
import { Dealer } from "@/models/Dealer";
import { Distributor } from "@/models/Distributor";
import { Outlet } from "@/models/Outlet";
import { Warehouse } from "@/models/Warehouse";
import { IncentiveScheme } from "@/models/IncentiveScheme";
import { MoneyAccount } from "@/models/Accounts";
import { Resignation } from "@/models/Hr";
import { canManageRole } from "@/lib/rbac";
import { withTransaction } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { assignTerritories, clearTerritories, KIND_FOR_ROLE } from "./territoryAssignService";
import { notifyUsers } from "./notificationService";
import { ensurePosts, PostError } from "./postService";

/**
 * Who holds a post, and handing a post's work from an outgoing person to the one who replaces
 * them. When an FSE resigns and a new FSE joins, the new FSE takes over in one step: the
 * areas, the manager, the people reporting, the dealers and distributors, the showroom /
 * warehouse they ran and the incentive schemes they were on. Each move keeps its own history
 * (territory spells, reporting history) and one hand-over record is kept on the post.
 */

const OPEN_RESIGNATION = ["SUBMITTED", "ACCEPTED", "SETTLEMENT_PENDING"];
const oid = (v: any) => new mongoose.Types.ObjectId(String(v));
const sid = (v: any) => String(v?._id ?? v);

/** Leaving = resignation open / last working day set, but still active today. */
async function leavingMap(ids: any[]) {
  const res = await Resignation.find({ employee: { $in: ids }, status: { $in: [...OPEN_RESIGNATION, "SETTLED"] } })
    .select("employee status acceptedLwd requestedLwd")
    .sort({ createdAt: -1 })
    .lean();
  const m = new Map<string, any>();
  for (const r of res) if (!m.has(String(r.employee))) m.set(String(r.employee), r);
  return m;
}

/** The territories a person covered: today's, or for someone who has left, those closed when they left. */
async function lastTerritories(emp: any): Promise<string[]> {
  if (emp.status === "ACTIVE") return (emp.territories || []).map(String);
  const last = await TerritoryAssignment.findOne({ employee: emp._id, to: { $ne: null } }).sort({ to: -1 }).select("to").lean();
  if (!last?.to) return [];
  const spells = await TerritoryAssignment.find({ employee: emp._id, to: { $gte: new Date(new Date(last.to).getTime() - 5 * 60000) } }).select("territory").lean();
  return [...new Set(spells.map((s) => String(s.territory)))];
}

/** Everything a person is responsible for that a successor would take over. */
export async function responsibilities(empId: string) {
  if (!mongoose.isValidObjectId(empId)) throw new PostError("Employee not found", 404);
  const emp: any = await User.findById(empId).select("name employeeCode role status territories reportsTo post exitDate designation").populate("reportsTo", "name employeeCode").lean();
  if (!emp) throw new PostError("Employee not found", 404);
  const tids = await lastTerritories(emp);
  const [terrs, reportees, dealers, distributors, outlets, warehouses, schemes, cash] = await Promise.all([
    Territory.find({ _id: { $in: tids } }).select("name kind parent isActive").lean(),
    User.find({ reportsTo: emp._id, status: "ACTIVE" }).select("name employeeCode designation").lean(),
    Dealer.find({ $or: [{ assignedASM: emp._id }, { assignedFSE: emp._id }], status: { $ne: "INACTIVE" } }).select("name").lean(),
    Distributor.find({ assignedASM: emp._id }).select("name").lean(),
    Outlet.find({ manager: emp._id }).select("name").lean(),
    Warehouse.find({ manager: emp._id }).select("name").lean(),
    IncentiveScheme.find({ applicableEmployees: emp._id, status: { $in: ["DRAFT", "ACTIVE"] } }).select("name status").lean(),
    MoneyAccount.find({ status: "ACTIVE", $or: [{ custodian: emp._id }, { regularCustodian: emp._id }] }).select("name").lean(),
  ]);
  // A territory given to someone else after this person left is no longer theirs to pass on.
  const takenBy = new Map<string, string>();
  if (emp.status !== "ACTIVE" && tids.length && KIND_FOR_ROLE[emp.role] && emp.role !== "FEC") {
    for (const h of await User.find({ _id: { $ne: emp._id }, role: emp.role, status: "ACTIVE", territories: { $in: tids } }).select("name territories").lean()) {
      for (const t of h.territories || []) if (tids.includes(String(t))) takenBy.set(String(t), h.name);
    }
  }
  const leaving = (await leavingMap([emp._id])).get(String(emp._id));
  return {
    employee: { _id: emp._id, name: emp.name, employeeCode: emp.employeeCode, role: emp.role, status: emp.status, designation: emp.designation, exitDate: emp.exitDate, leaving: leaving ? { status: leaving.status, lwd: leaving.acceptedLwd || leaving.requestedLwd } : null },
    manager: emp.reportsTo || null,
    territories: terrs.map((t: any) => ({ _id: t._id, name: t.name, kind: t.kind, open: t.isActive !== false && !takenBy.has(String(t._id)), takenBy: takenBy.get(String(t._id)) || null })),
    reportees,
    dealers,
    distributors,
    outlets,
    warehouses,
    schemes,
    cashAccounts: cash,
  };
}

/** One post with its people: who holds it now, who is leaving and who held it before, plus past hand-overs. */
export async function postHolders(postId: string) {
  await ensurePosts();
  if (!mongoose.isValidObjectId(postId)) throw new PostError("Post not found", 404);
  const post = await Post.findById(postId).lean();
  if (!post) throw new PostError("Post not found", 404);
  const people = await User.find({ post: post._id }).select("name employeeCode email phone status joiningDate exitDate reportsTo territories").populate("reportsTo", "name").populate("territories", "name kind").sort({ status: 1, joiningDate: 1 }).lean();
  const leaving = await leavingMap(people.map((p) => p._id));
  const handovers = await PostHandover.find({ $or: [{ post: post._id }, { from: { $in: people.map((p) => p._id) } }] }).sort({ at: -1 }).limit(50).lean();
  const handedFrom = new Set(handovers.map((h) => String(h.from)));
  const row = (p: any) => {
    const r = leaving.get(String(p._id));
    return {
      _id: p._id,
      name: p.name,
      employeeCode: p.employeeCode,
      email: p.email,
      phone: p.phone,
      status: p.status,
      joiningDate: p.joiningDate,
      exitDate: p.exitDate,
      manager: p.reportsTo?.name || null,
      territories: (p.territories || []).map((t: any) => t.name),
      leaving: r && p.status === "ACTIVE" ? { status: r.status, lwd: r.acceptedLwd || r.requestedLwd } : null,
      handedOver: handedFrom.has(String(p._id)),
    };
  };
  const rows = people.map(row);
  return {
    post,
    current: rows.filter((r) => r.status === "ACTIVE" && !r.leaving && !r.exitDate),
    leaving: rows.filter((r) => r.status === "ACTIVE" && (r.leaving || r.exitDate)),
    former: rows.filter((r) => r.status !== "ACTIVE"),
    handovers,
  };
}

/** People who could take over from `fromId`: active, same access level, not the same person. */
export async function successorCandidates(fromId: string) {
  const from = await User.findById(fromId).select("role post").lean();
  if (!from) throw new PostError("Employee not found", 404);
  const list = await User.find({ _id: { $ne: from._id }, role: from.role, status: "ACTIVE", exitDate: null }).select("name employeeCode designation post joiningDate territories").sort({ joiningDate: -1 }).limit(200).lean();
  return list.map((u: any) => ({ _id: u._id, name: u.name, employeeCode: u.employeeCode, designation: u.designation, samePost: sid(u.post) === sid(from.post), joiningDate: u.joiningDate, areas: (u.territories || []).length }));
}

export interface HandoverInput {
  fromId: string;
  toId: string;
  note?: string;
  /** Default true: the new person reports to the outgoing person's manager. */
  takeManager?: boolean;
  /** Needed to strip work from someone who is still working and has not resigned. */
  confirmActive?: boolean;
}

export async function handOver(user: JWTPayload, input: HandoverInput) {
  const { fromId, toId } = input;
  if (!mongoose.isValidObjectId(fromId) || !mongoose.isValidObjectId(toId)) throw new PostError("Choose who is leaving and who takes over");
  if (String(fromId) === String(toId)) throw new PostError("Choose a different person to take over");
  const [from, to]: any[] = await Promise.all([User.findById(fromId).lean(), User.findById(toId).lean()]);
  if (!from || !to) throw new PostError("Employee not found", 404);
  if (!canManageRole(user.role, from.role as UserRole) || !canManageRole(user.role, to.role as UserRole)) throw new PostError("You cannot hand over work at or above your own level", 403);
  if (to.status !== "ACTIVE" || to.exitDate) throw new PostError(`${to.name} is not an active employee`);
  if (from.role !== to.role) {
    throw new PostError(`${to.name} has a different access level (${to.designation || to.role}) from ${from.name} (${from.designation || from.role}). Move them to the same kind of post first.`);
  }
  const leaving = (await leavingMap([from._id])).get(String(from._id));
  const isLeaving = from.status !== "ACTIVE" || !!from.exitDate || !!leaving;
  if (!isLeaving && !input.confirmActive) {
    throw Object.assign(new PostError(`${from.name} is still working and has not resigned. Hand over anyway? Their areas, team and dealers will move to ${to.name}.`, 409), { code: "ACTIVE_HOLDER" });
  }

  const before = await responsibilities(String(from._id));
  const warnings: string[] = [];
  const reason = `Handed over from ${from.name} (${from.employeeCode})${input.note ? ` — ${input.note}` : ""}`;
  let manager = false;

  // 1. Manager first: an FSE's areas must sit inside their ASM's districts.
  const takeManager = input.takeManager !== false;
  if (takeManager && from.reportsTo && sid(from.reportsTo) !== sid(to.reportsTo) && sid(from.reportsTo) !== sid(to._id)) {
    const mgr = await User.findById(from.reportsTo).select("status").lean();
    if (mgr?.status === "ACTIVE") {
      await withTransaction(async (session) => {
        await ReportingHistory.create([{ employee: to._id, previousManager: to.reportsTo || null, newManager: from.reportsTo, changedBy: oid(user.userId), changedAt: new Date(), reason }], { session });
        await User.updateOne({ _id: to._id }, { $set: { reportsTo: from.reportsTo } }, { session });
      });
      manager = true;
    } else warnings.push(`${from.name}'s manager is no longer active — choose ${to.name}'s manager on their profile.`);
  }

  // 2. Territories (dated spells). Validated by the usual area rules.
  const moving = before.territories.filter((t: any) => t.open).map((t: any) => String(t._id));
  for (const t of before.territories.filter((x: any) => !x.open)) warnings.push(`${t.name} was not moved — ${t.takenBy ? `${t.takenBy} covers it now` : "it is closed"}.`);
  let movedTerritories: string[] = [];
  if (moving.length && KIND_FOR_ROLE[to.role]) {
    const mine = ((await User.findById(to._id).select("territories").lean())?.territories || []).map(String);
    let ids = [...new Set([...mine, ...moving])];
    if (to.role === "FEC") {
      // a whole district covers its areas: keep the district, drop the areas inside it
      const docs = await Territory.find({ _id: { $in: ids } }).select("kind parent").lean();
      const districts = new Set(docs.filter((d) => d.kind === "DISTRICT").map((d) => String(d._id)));
      ids = ids.filter((x) => {
        const d = docs.find((y) => String(y._id) === x);
        return !(d?.kind === "AREA" && districts.has(String(d.parent)));
      });
    }
    // An active outgoing person's spells close first, so a shared district is not refused.
    if (from.status === "ACTIVE") await clearTerritories(from._id, user.name, `Handed over to ${to.name}`);
    try {
      const r = await assignTerritories(user, String(to._id), { territoryIds: ids, note: reason, takeOver: true });
      warnings.push(...r.warnings);
      movedTerritories = before.territories.filter((t: any) => t.open && ids.includes(String(t._id))).map((t: any) => t.name);
    } catch (e: any) {
      if (from.status === "ACTIVE") {
        // put the outgoing person's areas back as they were
        await assignTerritories(user, String(from._id), { territoryIds: moving, note: "Hand-over failed — restored", takeOver: true }).catch(() => {});
      }
      throw new PostError(`Areas could not be moved: ${e.message}`, e.status || 400);
    }
  }

  // 3. Team, dealers, distributors, showroom / warehouse, schemes — one transaction.
  const counts = await withTransaction(async (session) => {
    const reportees = await User.find({ reportsTo: from._id, status: "ACTIVE", _id: { $ne: to._id } }).select("_id").session(session ?? null).lean();
    if (reportees.length) {
      await ReportingHistory.insertMany(
        reportees.map((r) => ({ employee: r._id, previousManager: from._id, newManager: to._id, changedBy: oid(user.userId), changedAt: new Date(), reason })),
        { session }
      );
      await User.updateMany({ _id: { $in: reportees.map((r) => r._id) } }, { $set: { reportsTo: to._id } }, { session });
    }
    const dealers = await Dealer.updateMany({ assignedASM: from._id }, { $set: { assignedASM: to._id } }, { session });
    // an FSE's dealers go to the successor FSE (they would otherwise be seen by nobody in the field)
    const fseDealers = await Dealer.updateMany({ assignedFSE: from._id }, { $set: { assignedFSE: to._id } }, { session });
    const distributors = await Distributor.updateMany({ assignedASM: from._id }, { $set: { assignedASM: to._id } }, { session });
    const outlets = await Outlet.updateMany({ manager: from._id }, { $set: { manager: to._id } }, { session });
    const warehouses = await Warehouse.updateMany({ manager: from._id }, { $set: { manager: to._id } }, { session });
    // The outgoing person stays on the scheme for the period they worked; the new one is added.
    const schemes = await IncentiveScheme.updateMany({ applicableEmployees: from._id, status: { $in: ["DRAFT", "ACTIVE"] } }, { $addToSet: { applicableEmployees: to._id } }, { session });
    // A showroom / warehouse login works from one place: give the successor the same one if they have none.
    const set: any = {};
    if (from.outlet && !to.outlet) set.outlet = from.outlet;
    if (from.warehouse && !to.warehouse) set.warehouse = from.warehouse;
    if (Object.keys(set).length) await User.updateOne({ _id: to._id }, { $set: set }, { session });
    return {
      reportees: reportees.length,
      dealers: dealers.modifiedCount + fseDealers.modifiedCount,
      distributors: distributors.modifiedCount,
      outlets: outlets.modifiedCount,
      warehouses: warehouses.modifiedCount,
      schemes: schemes.modifiedCount,
    };
  });
  if (from.outlet && to.outlet && sid(from.outlet) !== sid(to.outlet)) warnings.push(`${to.name} works at a different showroom from ${from.name} — change it on their profile if they take over that showroom.`);
  if (from.warehouse && to.warehouse && sid(from.warehouse) !== sid(to.warehouse)) warnings.push(`${to.name} runs a different warehouse from ${from.name} — change it on their profile if needed.`);
  // Cash is never moved on paper: it has to be counted and accepted.
  if (before.cashAccounts.length) warnings.push(`${from.name} holds cash box ${before.cashAccounts.map((c: any) => c.name).join(", ")} — hand it over under Accounts › Cash Handover so the cash is counted and accepted.`);

  const post = from.post ? await Post.findById(from.post).select("name").lean() : null;
  const record = await PostHandover.create({
    post: from.post || to.post || null,
    postName: post?.name || from.designation || from.role,
    from: from._id,
    fromName: from.name,
    fromCode: from.employeeCode,
    to: to._id,
    toName: to.name,
    toCode: to.employeeCode,
    moved: { territories: movedTerritories, manager, ...counts },
    warnings,
    note: input.note?.trim() || "",
    byName: user.name,
    at: new Date(),
  });
  await logAudit({ user, action: "UPDATE", resource: "EMPLOYEE", resourceId: String(to._id), before: { holder: from.name, code: from.employeeCode }, after: { handover: String(record._id), to: to.name, moved: record.moved } });

  const parts = [
    movedTerritories.length && `areas: ${movedTerritories.join(", ")}`,
    counts.reportees && `${counts.reportees} team member(s)`,
    counts.dealers && `${counts.dealers} dealer(s)`,
    counts.distributors && `${counts.distributors} distributor(s)`,
    counts.outlets && `${counts.outlets} showroom(s)`,
    counts.warehouses && `${counts.warehouses} warehouse(s)`,
    counts.schemes && `${counts.schemes} incentive scheme(s)`,
  ].filter(Boolean) as string[];
  await notifyUsers([to._id], { kind: "territory", title: `You take over from ${from.name}`, body: parts.length ? `Handed to you — ${parts.join(" · ")}` : `You now hold ${from.name}'s post.`, href: `/employees/${to._id}` }, user.userId);
  const reporteeIds = (await User.find({ reportsTo: to._id, status: "ACTIVE" }).select("_id").lean()).map((r) => r._id);
  if (counts.reportees) await notifyUsers(reporteeIds, { kind: "territory", title: "Your manager changed", body: `You now report to ${to.name} (taking over from ${from.name}).`, href: "/me" }, user.userId);
  if (from.reportsTo) await notifyUsers([from.reportsTo], { kind: "territory", title: `${to.name} took over from ${from.name}`, body: parts.join(" · ") || "Post handed over", href: `/employees/${to._id}` }, user.userId);

  return { handover: record, summary: parts, warnings };
}
