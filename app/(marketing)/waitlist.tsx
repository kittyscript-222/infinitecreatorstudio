"use client";
import { useActionState } from "react";
import { join } from "./join";
export function Waitlist() {
  const [message, submit, pending] = useActionState(join, "");
  return (
    <form
      className="max-w-[600px] rounded-2xl border border-border bg-card p-5 sm:p-6"
      id="waitlist"
      action={submit}
    >
      <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-primary">
        Early access
      </p>
      <h2 className="mt-2.5 font-display text-xl leading-tight tracking-[-0.02em] sm:text-2xl">
        Want first access? Save your spot.
      </h2>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">
        Leave your email for an early access invitation. Phone is optional.
        Joining the list does not create an account.
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          className="flex w-full border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm h-11 rounded-full"
          required
          aria-label="Email"
          placeholder="Email"
          autoComplete="email"
          name="email"
          maxLength={254}
        />
        <input
          type="tel"
          className="flex w-full border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm h-11 rounded-full sm:max-w-[190px]"
          aria-label="Phone number"
          placeholder="Phone (optional)"
          autoComplete="tel"
          name="phone"
          maxLength={30}
        />
        <button
          className="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 py-2 h-11 shrink-0 rounded-full px-5"
          type="submit"
          disabled={pending}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="lucide lucide-arrow-right h-4 w-4"
          >
            <path d="M5 12h14"></path>
            <path d="m12 5 7 7-7 7"></path>
          </svg>
          Save my spot
        </button>
      </div>
      <p role="status" className="mt-2 text-sm">
        {message}
      </p>
    </form>
  );
}
