"use client";
import Recovery, { type RecoveryProps } from "./recovery";
export default function GlobalError(props: RecoveryProps) {
  return (
    <html lang="en">
      <body>
        <Recovery {...props} root />
      </body>
    </html>
  );
}
