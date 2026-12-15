type Slot = {
  id: string;
  title: string;
  platform: string;
  scheduledFor: Date | null;
};
const timestamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
function escapeText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|[\n\r]/g, "\\n")
    .replace(/[;,]/g, "\\$&")
    .replace(/[\u0000-\u001f\u007f]/g, " ");
}
// RFC 5545 folds at 75 octets, including the continuation space.
function fold(line: string) {
  let bytes = 0,
    result = "";
  const encoder = new TextEncoder();
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}
export function plannerExport(items: Slot[], origin: string, now = new Date()) {
  const stamp = timestamp(now);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Infinite Creator Studio//Post reminders//EN",
    ...items.flatMap(({ id, title, platform, scheduledFor }) => {
      if (!scheduledFor) return [];
      const link = new URL("/content/" + encodeURIComponent(id), origin).href;
      return [
        "BEGIN:VEVENT",
        "UID:" + encodeURIComponent(id) + "@infinitecreatorstudio.io",
        "DTSTAMP:" + stamp,
        "DTSTART:" + timestamp(scheduledFor),
        "DURATION:PT15M",
        "SUMMARY:" + escapeText(platform + " · " + title),
        "DESCRIPTION:" +
          escapeText("Check the latest version before posting.\n" + link),
        "URL:" + link,
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "TRIGGER:-PT15M",
        "ACTION:DISPLAY",
        "DESCRIPTION:Review planned post",
        "END:VALARM",
        "END:VEVENT",
      ];
    }),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
