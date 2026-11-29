"use client";
import { DeleteButton } from "@/components/crud";
import { useSession } from "@/components/layout/session";

import { ROLE_SHORT } from "@/components/ui/kit";
import { ApprovalPanel } from "@/components/workflow";
import { StatusBadge } from "@/components/ui/badge";
import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowLeft, Award, CheckCircle, Sliders } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { formatINR } from "@/lib/money";

const RULE_LABEL: Record<string, string> = {
  PER_UNIT: "Per-unit",
  SLAB: "Slab tiers",
  TARGET_BONUS: "Target bonus",
  PERCENTAGE: "Commission %",
  TEAM_OVERRIDE: "Team override",
  DEALER_RECRUITMENT: "Dealer recruitment",
  TARGET_COMMISSION: "Target commission",
};

export default function SchemeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { can } = useSession();
  const { id } = use(params);
  const [scheme, setScheme] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = React.useCallback(() => {
    fetch(`/api/schemes/${id}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setScheme(res.data);
        setLoading(false);
      });
  }, [id]);
  useEffect(load, [load]);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading scheme...</div>;
  if (!scheme) return <div className="p-6 text-red-600">Scheme not found.</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/schemes">
          <Button variant="outline" size="icon">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-900">{scheme.name}</h1>
            <StatusBadge status={scheme.status} />
            {["DRAFT", "REJECTED"].includes(scheme.status) && can("scheme.create") && (
              <DeleteButton kind="scheme" id={String(scheme._id)} name={scheme.name} onDeleted={() => (window.location.href = "/schemes")} />
            )}
          </div>
          <p className="text-xs text-slate-500">
            Valid: {new Date(scheme.validFrom).toLocaleDateString("en-IN")} —{" "}
            {new Date(scheme.validTo).toLocaleDateString("en-IN")}
          </p>
        </div>
      </div>

      {scheme.status === "DRAFT" && (
        <ApprovalPanel
          kind="scheme"
          id={String(scheme._id)}
          approvals={scheme.approvals}
          active
          onDone={load}
          title="Scheme approval"
          note="On final approval the scheme activates and every month it covers is recalculated — open payroll drafts update automatically."
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Applicable Roles</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              {scheme.applicableRoles?.map((r: string) => (
                <Badge key={r} variant="outline">
                  {ROLE_SHORT[r] || r}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 uppercase">Approval Status</CardTitle>
          </CardHeader>
          <CardContent>
            {scheme.approvedBy ? (
              <p className="font-semibold text-brand-800">
                Approved by {scheme.approvedBy.name} ({scheme.approvedBy.employeeCode})
              </p>
            ) : (
              <p className="text-amber-700 font-semibold">Pending approval by Partner or Admin</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Configured Rules Specification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {scheme.rules?.map((rule: any, i: number) => (
            <div key={i} className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-sm">Rule {i + 1}: {RULE_LABEL[rule.ruleType] || rule.ruleType}</span>
                {rule.ruleType === "SLAB" && rule.slabApplication && (
                  <Badge variant="secondary">Method: {rule.slabApplication}</Badge>
                )}
              </div>

              {rule.ruleType === "SLAB" && rule.slabs && (
                <div className="mt-2 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">Tier Structure:</p>
                  {rule.slabs.map((slab: any, idx: number) => (
                    <div key={idx} className="flex justify-between py-1 border-b border-slate-200">
                      <span>
                        Tier {idx + 1}: {slab.minUnits} {slab.maxUnits ? `to ${slab.maxUnits}` : "+"} units
                      </span>
                      <span className="font-bold text-brand-700">
                        {formatINR(slab.amountPerUnit)} / unit
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {rule.ruleType === "PER_UNIT" && (
                <p className="text-sm font-semibold text-brand-700">
                  {formatINR(rule.perUnitAmount)} per vehicle delivered
                </p>
              )}

              {rule.ruleType === "TARGET_BONUS" && (
                <p className="text-sm font-semibold text-brand-700">
                  Target: {rule.targetUnits} units → Lump sum bonus: {formatINR(rule.targetBonusAmount)}
                </p>
              )}

              {rule.ruleType === "PERCENTAGE" && (
                <p className="text-sm font-semibold text-brand-700">{rule.percentageRate}% of ex-showroom value</p>
              )}

              {rule.ruleType === "DEALER_RECRUITMENT" && (
                <p className="text-sm font-semibold text-brand-700">
                  {formatINR(rule.perRecruitAmount || 0)} per dealer appointed
                  {rule.perDistributorAmount ? ` · ${formatINR(rule.perDistributorAmount)} per distributor` : ""} — paid when at least {rule.minRecruits || 0} are
                  appointed in the month{rule.countSubDealers === false ? " (sub dealers not counted)" : ""}
                </p>
              )}

              {rule.ruleType === "TARGET_COMMISSION" && (
                <p className="text-sm font-semibold text-brand-700">
                  {formatINR(rule.perUnitAmount || 0)} per vehicle{" "}
                  {rule.targetPayout === "ABOVE_TARGET" ? "sold above the monthly target" : "sold, once the monthly target is met"} (default target{" "}
                  {rule.targetUnits || 0} units when no personal target is set)
                </p>
              )}

              {rule.ruleType === "TEAM_OVERRIDE" && (
                <p className="text-sm font-semibold text-teal-700">
                  {formatINR(rule.teamOverridePerUnit)} per team unit delivered under manager
                </p>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

