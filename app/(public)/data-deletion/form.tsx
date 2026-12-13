"use client";
import { useActionState } from "react";
import { requestPrivacy } from "./action";

export default function PrivacyForm() {
  const [message, submit, pending] = useActionState(requestPrivacy, "");
  return (
    <section className="panel" id="request">
      <h2>Send a privacy request</h2>
      <p>
        Use the address you signed up with. The operator receives your email and
        request type for manual review. This form does not delete anything
        immediately.
      </p>
      <form action={submit}>
        <label>
          Email address
          <input
            required
            name="email"
            type="email"
            maxLength={254}
            autoComplete="email"
          />
        </label>
        <label>
          Request type
          <select required name="purpose" defaultValue="">
            <option value="" disabled>
              Choose a request
            </option>
            <option value="waitlist">Remove me from the waitlist</option>
            <option value="delete">
              Delete my account and associated data
            </option>
            <option value="access">Access my data</option>
            <option value="correct">Correct my data</option>
            <option value="question">Contact me about privacy</option>
          </select>
        </label>
        <button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Submit request"}
        </button>
        <p role="status">{message}</p>
      </form>
    </section>
  );
}
