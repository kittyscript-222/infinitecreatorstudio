"use client";
import { useFormStatus } from "react-dom";
import { ArrowUpRight } from "lucide-react";
export default function Submit({ resume }: { resume: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending
        ? "Opening Stripe…"
        : resume
          ? "Resume checkout"
          : "Continue to Stripe"}{" "}
      <ArrowUpRight size={17} />
    </button>
  );
}
