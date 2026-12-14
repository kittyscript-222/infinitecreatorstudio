export function manualHandle(raw: string) {
  const value = raw.trim().replace(/^@/, "").toLowerCase();
  return /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$/.test(value) ? value : "";
}
export function readChoice(value = "") {
  const [selected, ...items] = value.split("|");
  const handles = [...new Set(items.map(manualHandle).filter(Boolean))].slice(
    0,
    12,
  );
  return { selected, handles };
}
export function accountChoices(
  value: string | undefined,
  rows: { id: string; handle: string; expires: Date }[],
) {
  const { selected, handles } = readChoice(value);
  const options = [
    ...rows.map(({ id, handle, expires }) => ({
      id,
      handle,
      manual: false,
      expired: expires.getTime() <= Date.now(),
    })),
    ...handles.map((handle) => ({
      id: "manual:" + handle,
      handle,
      manual: true,
      expired: false,
    })),
  ];
  const active =
    value === undefined && options.length === 1
      ? options[0]
      : options.find((a) => a.id === selected);
  return {
    active,
    handles,
    options,
    connection: active?.manual ? "practice" : active?.id,
  };
}
