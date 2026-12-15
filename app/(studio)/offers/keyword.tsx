"use client";
import { createContext, useContext, useId, useState } from "react";
import { keywordWarning } from "@/lib/reply-rules";

type Choice = { id: string; name: string; keyword: string };
export const Keywords = createContext<Choice[]>([]);
export function Keyword({ id }: { id?: string }) {
  const choices = useContext(Keywords);
  const original = choices.find((c) => c.id === id)?.keyword || "";
  const [value, setValue] = useState(original);
  const hint = useId();
  const warning = keywordWarning(
    value,
    choices.filter((c) => c.id !== id),
  );
  return (
    <div>
      <label>
        Comment and DM keyword
        <input
          name="keyword"
          maxLength={64}
          defaultValue={original}
          aria-describedby={hint}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <div className="hint" id={hint} role="status">
        {original &&
          original !== value &&
          "Changing this keyword removes its saved voice note. "}
        {warning || "Use a distinct word or phrase, like WORKSHOP."}
      </div>
    </div>
  );
}
export function KeywordList({
  items,
  children,
}: {
  items: Choice[];
  children: React.ReactNode;
}) {
  return <Keywords.Provider value={items}>{children}</Keywords.Provider>;
}
