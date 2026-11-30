"use client";
import { SegmentError } from "@/ui/states";

/** Error state: nothing was changed by the failed load. */
export default function ProductRequestsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SegmentError what="New product requests" reset={reset} />;
}
