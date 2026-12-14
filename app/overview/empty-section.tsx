import Link from "next/link";
import { ArrowRight, LayoutGrid, Video } from "lucide-react";
import styles from "./overview.module.css";

function Illustration({ calendar }: { calendar: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="156"
      height="96"
      viewBox="0 0 156 96"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        stroke="#95afff"
        strokeWidth="2"
        d="M21 36v8m-4-4h8m101-22v10m-5-5h10M32 70v4m-2-2h4"
      />
      <circle cx="132" cy="53" r="2" fill="#a8bbfc" />
      {calendar ? (
        <>
          <g transform="rotate(-7 75 48)">
            <rect x="40" y="20" width="70" height="60" rx="10" fill="#dbe5ff" />
            <rect
              x="40"
              y="16"
              width="70"
              height="60"
              rx="10"
              fill="white"
              stroke="#93aafa"
              strokeWidth="1.5"
            />
            <path
              d="M40 34v-8q0-10 10-10h50q10 0 10 10v8Z"
              fill="currentColor"
            />
            <path d="M56 12v10m38-10v10" stroke="#93aafa" strokeWidth="5" />
            {Array.from({ length: 12 }, (_, i) => (
              <rect
                key={i}
                x={50 + (i % 4) * 14}
                y={41 + Math.floor(i / 4) * 10}
                width="8"
                height="6"
                rx="2"
                fill={i === 5 ? "currentColor" : "#dce6ff"}
              />
            ))}
          </g>
          <circle
            cx="104"
            cy="66"
            r="17"
            stroke="white"
            strokeWidth="3"
            fill="currentColor"
          />
          <path d="M104 57v10l6 3" stroke="white" strokeWidth="2.5" />
        </>
      ) : (
        <>
          <g transform="rotate(-12 68 48)">
            <rect
              x="43"
              y="17"
              width="51"
              height="64"
              rx="7"
              fill="#e2eaff"
              stroke="#a7bdff"
              strokeWidth="1.5"
            />
            <path
              d="M52 30h28M52 40h22M52 50h15"
              stroke="#aac1ff"
              strokeWidth="4"
            />
          </g>
          <g transform="rotate(8 86 48)">
            <rect
              x="60"
              y="12"
              width="52"
              height="67"
              rx="8"
              fill="white"
              stroke="#93aafa"
              strokeWidth="1.5"
            />
            <rect x="66" y="18" width="40" height="35" rx="4" fill="#dbe6ff" />
            <path
              d="m66 43 12-12 12 13 8-8 8 8v5q0 4-4 4H70q-4 0-4-4Z"
              fill="#92adff"
            />
            <circle cx="94" cy="27" r="4" fill="white" />
            <path d="M69 61h28M69 69h16" stroke="#c7d6ff" strokeWidth="4" />
          </g>
          <circle
            cx="106"
            cy="66"
            r="17"
            stroke="white"
            strokeWidth="3"
            fill="currentColor"
          />
          <path d="M102 59v14l11-7Z" fill="white" />
        </>
      )}
    </svg>
  );
}

export default function EmptySection({ calendar }: { calendar: boolean }) {
  return (
    <section className={styles.card}>
      <div className={styles.art}>
        <Illustration calendar={calendar} />
      </div>
      <h2>{calendar ? "Next up" : "Recent drafts"}</h2>
      <p>
        {calendar
          ? "Choose a date in the planner to see your next post here."
          : "Start a carousel or reel script. Your latest drafts will appear here."}
      </p>
      <div className={styles.actions}>
        {calendar ? (
          <Link href="/planner" className="button secondary">
            Open planner <ArrowRight size={16} />
          </Link>
        ) : (
          <>
            <Link href="/carousels" className="button">
              <LayoutGrid size={16} />
              New carousel
            </Link>
            <Link href="/reels#script" className="button secondary">
              <Video size={17} />
              Reel script
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
