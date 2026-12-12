import { FlatCompat } from "@eslint/eslintrc";
const config = [
  { ignores: [".next/**", ".local/**", "next-env.d.ts", "drizzle/**"] },
  ...new FlatCompat({ baseDirectory: import.meta.dirname }).extends(
    "next/core-web-vitals",
    "next/typescript",
  ),
];
export default config;
