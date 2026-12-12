"use client";
import { useActionState } from "react";
export default function Invite({
  action,
}: {
  action: (s: string, data: FormData) => Promise<string>;
}) {
  const [code, submit, pending] = useActionState(action, "");
  return (
    <form action={submit}>
      <label>
        Member email
        <input name="email" type="email" required maxLength={254} />
      </label>
      <button disabled={pending}>Create invitation code</button>
      <output className="break-all select-all">{code}</output>
    </form>
  );
}
