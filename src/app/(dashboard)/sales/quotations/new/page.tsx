"use client";

import React from "react";
import { PageHeader } from "@/components/ui/kit";
import { QuotationForm } from "@/components/quotationForm";

export default function NewQuotationPage() {
  return (
    <div className="animate-fade-up mx-auto max-w-4xl space-y-4">
      <PageHeader eyebrow="Sales · Quotations" title="New quotation" description="Price offer for a customer, dealer or business. Download the PDF or share it on WhatsApp after saving." />
      <QuotationForm />
    </div>
  );
}
