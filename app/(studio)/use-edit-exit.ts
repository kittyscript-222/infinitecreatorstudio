"use client";
import { useEffect } from "react";

export function useEditExit(
  unsaved: () => boolean,
  quick = false,
  guest = false,
) {
  useEffect(() => {
    function leave(e: BeforeUnloadEvent) {
      if (!unsaved()) return;
      e.preventDefault();
      e.returnValue = true;
    }
    function navigate(e: Event) {
      if (e.defaultPrevented || !(e.target instanceof Element)) return;
      if (e instanceof MouseEvent) {
        // The public navigation uses ordinary links, so beforeunload already
        // protects those exits. Hosted routes also have client transitions.
        if (guest) return;
        const a = e.target.closest("a");
        if (
          !a ||
          a.hasAttribute("download") ||
          a.target === "_blank" ||
          a.origin !== location.origin ||
          a.pathname === location.pathname ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          e.altKey
        )
          return;
      } else if (
        !e.target.matches(".shell aside form") &&
        !(quick && e.target.matches("form.composer"))
      )
        return;
      if (
        unsaved() &&
        !window.confirm(
          "Leave with unsaved changes? Choose Cancel to keep editing.",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    document.addEventListener("submit", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
      document.removeEventListener("submit", navigate, true);
    };
  });
}
