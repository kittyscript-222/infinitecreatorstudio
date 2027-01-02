"use client";
import { useFormStatus } from "react-dom";
import { ArrowUpRight } from "lucide-react";
export default function Submit({
  resume,
  guest,
}: {
  resume: boolean;
  guest: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}>
      {pending
        ? "Opening Stripe…"
        : resume
          ? "Resume checkout"
          : guest
            ? "Pay $1 with Stripe"
            : "Continue to Stripe"}{" "}
      <ArrowUpRight size={17} />
    </button>
  );
}
