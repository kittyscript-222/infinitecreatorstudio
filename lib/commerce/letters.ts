import { z } from "zod";
export const tag = z
  .string()
  .trim()
  .toLowerCase()
  .max(40)
  .regex(/^[\p{L}\p{N} _-]*$/u);
export const line = z
  .string()
  .trim()
  .max(140)
  .regex(/^[^\r\n]*$/);
export const secureLink = z
  .string()
  .trim()
  .max(1024)
  .refine((v) => {
    if (!v) return true;
    try {
      const u = new URL(v);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !/[\s<>"]/.test(v)
      );
    } catch {
      return false;
    }
  });
export const options = z.object({
  theme: z.enum(["Studio", "Editorial", "Forest"]).default("Studio"),
  segment: z.enum(["Everyone", "Customers", "Prospects"]).default("Everyone"),
  tag: tag.default(""),
  exclude: tag.default(""),
  alternate: line.default(""),
  preheader: line.default(""),
  button: line.default(""),
  link: secureLink.default(""),
  destination: z.enum(["Store", "External"]).default("Store"),
});
export type Options = z.infer<typeof options>;
export const draft = z
  .object({
    subject: line.pipe(z.string().min(1)),
    body: z.string().trim().min(1).max(10000),
    ...options.shape,
  })
  .refine(
    (v) =>
      !v.alternate || v.alternate.toLowerCase() !== v.subject.toLowerCase(),
  )
  .refine((v) => !v.alternate || (v.button && v.destination === "Store"))
  .refine((v) => !v.button || v.destination === "Store" || v.link);
export const palette = {
  Studio: "#3156ca",
  Editorial: "#753454",
  Forest: "#186456",
};
const branch = z
  .object({
    tag: tag.default(""),
    subject: line.default(""),
    message: z.string().trim().max(1200).default(""),
  })
  .refine((v) => !!v.tag || (!v.subject && !v.message));
export const journey = z
  .object({
    headline: line.default("Stay in touch"),
    intro: z.string().trim().max(450).default(""),
    signupTag: tag.default(""),
    branches: z.tuple([branch, branch]).prefault([{}, {}]),
    gift: secureLink.default(""),
    subjects: z
      .array(line)
      .length(3)
      .default(["Welcome", "A note for you", "Next steps"]),
    days: z
      .tuple([
        z.literal(0),
        z.coerce.number().int().min(1).max(29),
        z.coerce.number().int().min(2).max(30),
      ])
      .default([0, 2, 5]),
  })
  .refine((v) => v.days[1] < v.days[2]);
export const personalize = (value: string, name: string) =>
  value.replaceAll(
    "{{first_name}}",
    () => name.trim().split(/\s+/)[0] || "there",
  );
export function paragraphs(body: string) {
  return body
    .split(/\n\s*\n/)
    .map((v) => v.trim())
    .filter(Boolean);
}
export const escapeHtml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\n", "<br>");
export function renderLetter(
  o: Options,
  brand: string,
  subject: string,
  body: string,
  href: string,
  unsubscribe: string,
  address: string,
) {
  const e = escapeHtml,
    color = palette[o.theme];
  return (
    '<div style="max-width:540px;margin:auto;padding:24px;font:16px/1.65 Arial;color:#202532;border-top:4px solid ' +
    color +
    '">' +
    (o.preheader
      ? '<span style="display:none">' + e(o.preheader) + "</span>"
      : "") +
    '<strong style="color:' +
    color +
    '">' +
    e(brand) +
    '</strong><h1 style="font-family:' +
    (o.theme === "Editorial" ? "Georgia" : "Arial") +
    ';line-height:1.2">' +
    e(subject) +
    "</h1>" +
    paragraphs(body)
      .map((p) => "<p>" + e(p) + "</p>")
      .join("") +
    (o.button && href
      ? '<p><a style="display:inline-block;padding:12px 18px;border-radius:8px;color:white;background:' +
        color +
        '" href="' +
        e(href) +
        '">' +
        e(o.button) +
        "</a></p>"
      : "") +
    "<hr><p>" +
    e(address) +
    '</p><a href="' +
    e(unsubscribe) +
    '">Unsubscribe</a></div>'
  );
}
