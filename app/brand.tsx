import { Infinity as Mark } from "lucide-react";
export function Brand() {
  return (
    <div className="brand">
      <span>
        <Mark size={32} strokeWidth={1.8} />
      </span>
      <div>
        Infinite Creator<small>STUDIO</small>
      </div>
    </div>
  );
}
export function Radar() {
  return (
    <svg
      className="radar"
      viewBox="-500 -500 1000 1000"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      {[70, 146, 230, 315, 400, 455].map((r) => (
        <circle key={r} r={r} />
      ))}
      <path d="M-420 0H420M0 -420V420M-250 -104V104L-104 250H104L250 104V-104L104 -250H-104Z" />
      {[-9, 24].map((x) => (
        <path
          key={x}
          transform={"translate(" + x + " 0)"}
          d="M-380 0L0 380L380 0L0 -380Z"
        />
      ))}
      {Array.from({ length: 60 }, (_, i) => (
        <path
          key={i}
          transform={"rotate(" + i * 6 + ")"}
          d={"M0 455V" + (i % 5 ? 446 : 437)}
        />
      ))}
      <circle r="7" fill="#7893ed" />
    </svg>
  );
}
