"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownWideNarrow } from "lucide-react";
import { postOrders, type PostOrder } from "@/lib/performance-view";
import css from "./performance.module.css";

export default function SortPosts({
  sort,
  format,
  days,
}: {
  sort: PostOrder;
  format: string;
  days: number;
}) {
  const router = useRouter(),
    [busy, start] = useTransition();
  return (
    <label className={css.sort}>
      <ArrowDownWideNarrow size={17} aria-hidden="true" />
      Sort by
      <select
        aria-label="Sort posts by"
        key={sort}
        defaultValue={sort}
        disabled={busy}
        onChange={(e) => {
          const params = new URLSearchParams({
            format,
            days: String(days),
            sort: e.currentTarget.value,
            page: "1",
          });
          start(() => router.push("/performance?" + params, { scroll: false }));
        }}
      >
        {Object.entries(postOrders).map(([id, label]) => (
          <option value={id} key={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
