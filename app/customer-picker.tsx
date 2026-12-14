"use client";
import Link from "next/link";
import type { Choice } from "@/lib/customers";
type Selection = string | null | undefined;
export default function CustomerPicker({
  people,
  value,
  onChange,
  defaultId,
  disabled = false,
  fixed = false,
  label = "Who is this for?",
  close,
}: {
  people: Choice[];
  value: Selection;
  onChange: (value: Selection) => void;
  defaultId?: Selection;
  disabled?: boolean;
  fixed?: boolean;
  label?: string;
  close?: () => void;
}) {
  const current = value === undefined ? defaultId : value;
  const automatic = !fixed && !!defaultId;
  const customer = people.find((p) => p.id === current),
    fallback = people.find((p) => p.id === defaultId);
  if (!people.length && !current)
    return (
      <div className="hint">
        Using the studio reader.{" "}
        <Link href="/customers" className="blue" onClick={close}>
          Set up a customer profile →
        </Link>
      </div>
    );
  return (
    <div className="grid gap-2 min-w-0">
      <label>
        {label}
        <select
          value={
            value === undefined ? (automatic ? "auto" : "") : (value ?? "")
          }
          disabled={disabled}
          onChange={(e) =>
            onChange(
              e.target.value === "auto" ? undefined : e.target.value || null,
            )
          }
        >
          {automatic && (
            <option value="auto">
              Default · {fallback?.name ?? "Studio reader"}
            </option>
          )}
          <option value="">Studio reader</option>
          {current && !customer && (
            <option value={current} disabled>
              Unavailable profile
            </option>
          )}
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {customer ? (
        <span className="hint">In their words · “{customer.phrase}”</span>
      ) : current ? (
        <span className="hint">
          Choose an active profile to generate for this reader.
        </span>
      ) : null}
    </div>
  );
}
