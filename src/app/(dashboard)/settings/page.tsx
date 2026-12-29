"use client";

import React, { useEffect, useState } from "react";
import { Settings, Save, Building, ShieldCheck, Check, FolderLock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

export default function SettingsPage() {
  const [settings, setSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setSettings(res.data);
        setLoading(false);
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedSuccess(false);

    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setSaveError(data.error || "Failed to update settings");
        setSaving(false);
        return;
      }
      setSaveError(null);
      if (data.data) setSettings(data.data);

      setSaving(false);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err.message);
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading settings...</div>;
  if (!settings) return <div className="p-6 text-red-600">Failed to load company profile.</div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Company Settings & Configuration</h1>
          <p className="text-xs text-slate-500">
            Business profile, GSTIN, code generation prefixes, and statutory deduction rates
          </p>
        </div>
        {savedSuccess && (
          <span className="text-xs font-semibold text-brand-600 bg-brand-50 px-3 py-1 rounded-full border border-brand-200 flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> Settings Saved!
          </span>
        )}
      </div>

      <a
        href="/settings/documents"
        id="settings-docs-link"
        className="flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3 text-sm hover:border-brand-300"
      >
        <FolderLock className="h-5 w-5 text-brand-700" />
        <span className="flex-1">
          <b>Company documents</b> — trade licence, PAN card, GST certificate, Udyam certificate, PF / ESI registration and other company papers.
        </span>
        <span className="font-semibold text-brand-700">Open →</span>
      </a>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Company Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Company Legal Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Company Name *</Label>
                <Input
                  required
                  value={settings.companyName || ""}
                  onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Brand Tagline</Label>
                <Input
                  value={settings.brandTagline || ""}
                  onChange={(e) => setSettings({ ...settings, brandTagline: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label>GSTIN *</Label>
                <Input
                  required
                  value={settings.gstin || ""}
                  onChange={(e) => setSettings({ ...settings, gstin: e.target.value })}
                  className="mt-1 font-mono uppercase"
                />
              </div>
              <div>
                <Label>PAN *</Label>
                <Input
                  required
                  value={settings.pan || ""}
                  onChange={(e) => setSettings({ ...settings, pan: e.target.value })}
                  className="mt-1 font-mono uppercase"
                />
              </div>
              <div>
                <Label>State Code (e.g. 19 for WB)</Label>
                <Input
                  value={settings.stateCode || "19"}
                  onChange={(e) => setSettings({ ...settings, stateCode: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Official Phone</Label>
                <Input
                  value={settings.phone || ""}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Official Email</Label>
                <Input
                  type="email"
                  value={settings.email || ""}
                  onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <Label>Head Office Address *</Label>
              <Input
                id="set-address"
                value={settings.address || ""}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                className="mt-1"
                placeholder="Building, road, locality"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label>City *</Label>
                <Input id="set-city" value={settings.city || ""} onChange={(e) => setSettings({ ...settings, city: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>State *</Label>
                <Input id="set-state" value={settings.state || ""} onChange={(e) => setSettings({ ...settings, state: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>PIN code *</Label>
                <Input
                  id="set-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  value={settings.pincode || ""}
                  onChange={(e) => setSettings({ ...settings, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  className="mt-1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Website (printed on invoices)</Label>
                <Input value={settings.website || ""} onChange={(e) => setSettings({ ...settings, website: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Invoice terms &amp; conditions (one per line)</Label>
                <textarea
                  className="field mt-1 min-h-[72px] text-sm"
                  value={(settings.invoiceTerms || []).join("\n")}
                  onChange={(e) => setSettings({ ...settings, invoiceTerms: e.target.value.split("\n") })}
                />
              </div>
            </div>

            <div>
              <Label>Bank details printed on invoices</Label>
              <p className="text-[11px] text-slate-500">Leave blank to use the default bank account from Accounts.</p>
              <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ["bankName", "Bank name"],
                  ["branch", "Branch"],
                  ["accountName", "Account name"],
                  ["accountNo", "A/c no."],
                  ["ifsc", "IFSC"],
                ].map(([k, label]) => (
                  <Input
                    key={k}
                    aria-label={label}
                    placeholder={label}
                    value={settings.invoiceBank?.[k] || ""}
                    onChange={(e) => setSettings({ ...settings, invoiceBank: { ...(settings.invoiceBank || {}), [k]: k === "ifsc" ? e.target.value.toUpperCase() : e.target.value } })}
                  />
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Pay rules live in HR setup; point there from Settings, where people look first */}
        <Card id="settings-pay-rules">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">Pay rules for days off</p>
              <p className="text-xs text-slate-500">No work no pay, or a fixed number of days off a month (e.g. 2) — company-wide in HR setup, per person on the employee page.</p>
            </div>
            <a href="/hr#setup" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-slate-50">
              Open pay rules
            </a>
          </CardContent>
        </Card>

        {/* Statutory Deductions */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Statutory Deduction Rules</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label>Employee PF Rate (%)</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={settings.statutoryDeductions?.pfRate ?? 12}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      statutoryDeductions: {
                        ...settings.statutoryDeductions,
                        pfRate: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1"
                />
              </div>

              <div>
                <Label>Employee ESI Rate (%)</Label>
                <Input
                  type="number"
                  step="0.05"
                  value={settings.statutoryDeductions?.esiRate ?? 0.75}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      statutoryDeductions: {
                        ...settings.statutoryDeductions,
                        esiRate: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1"
                />
              </div>

              <div>
                <Label>Monthly Professional Tax (₹)</Label>
                <Input
                  type="number"
                  value={(settings.statutoryDeductions?.ptMonthlyPaise || 20000) / 100}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      statutoryDeductions: {
                        ...settings.statutoryDeductions,
                        ptMonthlyPaise: Number(e.target.value) * 100,
                      },
                    })
                  }
                  className="mt-1"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {saveError && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">{saveError}</p>}
        <div className="flex justify-end">
          <Button
            type="submit"
            id="settings-save"
            disabled={saving}
            className="bg-brand-600 hover:bg-brand-500 text-white min-w-36"
          >
            {saving ? "Saving Changes..." : "Save Settings"}
          </Button>
        </div>
      </form>
    </div>
  );
}

