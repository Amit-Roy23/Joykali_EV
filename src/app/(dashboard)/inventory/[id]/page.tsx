"use client";

import { isTempChassis } from "@/lib/vehicleNo";

import React, { useEffect, useState, use } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, MapPin, Truck, User, ArrowDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { BatteryPanel } from "@/components/batteryPanel";
import { VehicleWarrantyCard } from "@/components/warranty";
import { EditButton } from "@/components/crud";
import { useSession } from "@/components/layout/session";

export default function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { can } = useSession();
  const { id } = use(params);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    fetch(`/api/vehicles/${id}/movements`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success) setData(res.data);
        setLoading(false);
      });
  }, [id, tick]);

  if (loading) {
    return <div className="p-8 text-center text-slate-500">Loading vehicle history...</div>;
  }

  if (!data?.vehicle) {
    return <div className="p-6 text-red-600">Vehicle not found.</div>;
  }

  const { vehicle, movements = [] } = data;
  const tempTag = isTempChassis(vehicle.chassisNumber);
  const missing = tempTag || !vehicle.motorNumber || !vehicle.batteryNumber;
  const sold = vehicle.status === "SOLD";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/inventory">
          <Button variant="outline" size="icon">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold font-mono text-slate-900">{vehicle.chassisNumber}</h1>
            <StatusBadge status={vehicle.status} />
            {tempTag && <Badge variant="warning">chassis not recorded yet</Badge>}
            {can("inventory.manage") && (!sold || missing) && (
              <EditButton
                title={`${sold ? "Add missing numbers" : "Correct details"} — ${vehicle.chassisNumber}`}
                url={`/api/vehicles/${vehicle._id}`}
                initial={{ chassisNumber: tempTag ? "" : vehicle.chassisNumber, motorNumber: vehicle.motorNumber, batteryNumber: vehicle.batteryNumber, color: vehicle.color, reason: "" }}
                fields={[
                  { key: "chassisNumber", label: "Chassis number", upper: true, hint: tempTag ? `Not recorded yet — the vehicle is tagged ${vehicle.chassisNumber} until you type it` : undefined },
                  { key: "motorNumber", label: "Motor number", upper: true },
                  { key: "batteryNumber", label: "Battery number", upper: true },
                  { key: "color", label: "Colour" },
                  { key: "reason", label: "Why is it being corrected?", hint: "e.g. typing mistake at purchase entry" },
                ]}
                note={sold ? "This vehicle is sold: only numbers that were never recorded can be filled in." : "Numbers can be added any time; the chassis number is needed before the vehicle is sold or sent to a partner (leave it blank to keep the temporary TBA tag). Every change is kept in the audit log. A vehicle is removed by cancelling its purchase, not deleted."}
                onSaved={() => setTick((t) => t + 1)}
                label={sold ? "Add missing numbers" : "Correct details"}
              />
            )}
          </div>
          <p className="text-xs text-slate-500">
            {vehicle.model?.name} ({vehicle.model?.variant}) • Color: {vehicle.color}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-semibold uppercase">
              Motor Number
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-sm font-bold text-slate-800">{vehicle.motorNumber || <span className="font-sans font-normal text-slate-400">Not recorded</span>}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-semibold uppercase">
              Battery Number
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-sm font-bold text-slate-800">{vehicle.batteryNumber || <span className="font-sans font-normal text-slate-400">Not recorded</span>}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-semibold uppercase">
              Current Location
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-bold text-brand-700">
              {vehicle.currentLocationDealer
                ? `Dealer: ${vehicle.currentLocationDealer.name}`
                : "Central Warehouse"}
            </p>
          </CardContent>
        </Card>
      </div>

      <BatteryPanel vehicle={vehicle} onChanged={() => setTick((t) => t + 1)} />

      {vehicle.status === "SOLD" && <VehicleWarrantyCard vehicleId={String(vehicle._id)} />}

      {/* Movement Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Stock Movement & Custody History</CardTitle>
        </CardHeader>
        <CardContent>
          {movements.length === 0 ? (
            <p className="text-xs text-slate-500">No stock movements logged yet.</p>
          ) : (
            <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {movements.map((m: any, idx: number) => (
                <div key={idx} className="relative group">
                  <div className="absolute -left-6 top-1 w-4 h-4 rounded-full bg-brand-500 border-2 border-white shadow-sm flex items-center justify-center">
                    <div className="w-1.5 h-1.5 bg-white rounded-full" />
                  </div>

                  <div className="bg-slate-50 border border-slate-100 rounded-lg p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">
                          {m.movementType.replace(/_/g, " ")}
                        </Badge>
                        {m.reference && <span className="font-mono text-slate-600 font-semibold">#{m.reference}</span>}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(m.timestamp).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <div className="mt-2 text-xs text-slate-600 flex items-center gap-2">
                      <span className="font-medium text-slate-500">{m.fromLocation}</span>
                      <ArrowDownRight className="w-3 h-3 text-slate-400 rotate-[-45deg]" />
                      <span className="font-semibold text-brand-800">{m.toLocation}</span>
                    </div>

                    {m.notes && <p className="text-xs text-slate-500 mt-1 italic">{m.notes}</p>}

                    {m.performedBy && (
                      <p className="text-[10px] text-slate-400 mt-2">
                        Logged by: {m.performedBy.name} ({m.performedBy.employeeCode})
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

