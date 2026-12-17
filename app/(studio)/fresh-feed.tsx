"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// Dynamic routes already read current data on a normal navigation. When Next
// restores a previous render from history, recheck it without blanking the page.
const rendered = new Set<string>();
export default function FreshFeed({ snapshot }: { snapshot: string }) {
  const router = useRouter();
  const current = useRef("");
  useEffect(() => {
    if (current.current !== snapshot) {
      current.current = snapshot;
      if (rendered.has(snapshot)) router.refresh();
      rendered.add(snapshot);
      if (rendered.size > 100) rendered.delete(rendered.values().next().value!);
    }
    function returned(e: PageTransitionEvent) {
      if (e.persisted) router.refresh();
    }
    function visible() {
      if (!document.hidden) router.refresh();
    }
    window.addEventListener("pageshow", returned);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("pageshow", returned);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [router, snapshot]);
  return null;
}
