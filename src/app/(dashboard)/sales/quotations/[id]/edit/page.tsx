"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PageHeader, Skeleton } from "@/components/ui/kit";
import { api, Notice } from "@/components/workflow";
import { QuotationForm } from "@/components/quotationForm";

export default function EditQuotationPage() {
  const { id } = useParams<{ id: string }>();
  const [q, setQ] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<any>(`/api/quotations/${id}`).then(setQ).catch((e) => setErr(e.message));
  }, [id]);
  return (
    <div className="animate-fade-up mx-auto max-w-4xl space-y-4">
      <PageHeader eyebrow="Sales · Quotations" title={q ? `Edit ${q.code}` : "Edit quotation"} description="Only a draft can be edited. A quotation already sent is changed with “Revise”." />
      {err ? <Notice>{err}</Notice> : !q ? <Skeleton className="h-96" /> : q.storedStatus !== "DRAFT" ? <Notice>This quotation is {q.status.toLowerCase()} and can no longer be edited.</Notice> : <QuotationForm initial={q} />}
    </div>
  );
}
