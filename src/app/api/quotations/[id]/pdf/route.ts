import { NextResponse } from "next/server";
import { handle } from "@/lib/route";
import { getQuotation } from "@/services/quotationService";
import { generateGstInvoicePDF, loadCompany, quotationPdfData } from "@/services/invoicePdf";

export const maxDuration = 60;

/** Quotation PDF (company invoice layout, titled QUOTATION). ?inline=1 opens it in the browser. */
export const GET = handle(async ({ req, user, params }) => {
  const q = await getQuotation(user, params.id);
  const pdf = await generateGstInvoicePDF(quotationPdfData(await loadCompany(), q));
  const inline = req.nextUrl.searchParams.get("inline") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="Quotation_${String(q.code).replace(/\//g, "_")}.pdf"`,
    },
  });
});
