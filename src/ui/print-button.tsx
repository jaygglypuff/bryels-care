"use client";
import { Printer } from "lucide-react";
import { buttonClass } from "./core";

/** The one Print button of the print pages (ADR-147). Opens the browser's print window; never prints itself. */
export function PrintButton({ label = "Print" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("cta", "lg") + " no-print"} data-testid="print-button">
      <Printer size={18} aria-hidden /> {label}
    </button>
  );
}
