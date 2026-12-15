import Link from "next/link";
import { workPath, formatName, reviewLabels as labels } from "@/lib/work-links";
import { type Draft, styleSchema } from "@/lib/ai/model";
import { themes } from "@/lib/themes";

import { CreateButton } from "./launch";
import {
  CalendarDays,
  Clapperboard,
  GalleryHorizontal,
  Bookmark,
  Radar,
  Repeat2,
} from "lucide-react";
import css from "./gallery.module.css";

type Card = {
  story: boolean;
  id: string;
  kind: Draft["kind"];
  title: string;
  platform: string;
  review: keyof typeof labels;
  style: unknown;
  intent: string;
  offerId: string | null;
  avatarId?: string | null;
  scheduledFor: Date | null;
  version: number;
};
const symbols = {
  carousel: GalleryHorizontal,
  reel: Clapperboard,
  idea: Bookmark,
  trend: Radar,
};

export default function PostGallery({
  items,
  archived = false,
}: {
  items: Card[];
  archived?: boolean;
}) {
  return (
    <div className={css.grid}>
      {items.map((item) => {
        // A partial or older post can lack a visual style. Keep the preview
        // readable without changing the underlying draft.
        const style = styleSchema.safeParse(item.style).data;
        const { palette, fonts } = style ?? themes[0];
        const photo = style?.photo,
          alignment = style?.alignment ?? "left";
        const Icon = symbols[item.kind],
          url = "/content/" + item.id;

        return (
          <article key={item.id} className={css.card}>
            <Link
              className={css.cover}
              href={archived ? url : workPath(item)}
              style={{
                color: photo ? "white" : palette[1],
                backgroundColor: palette[0],
                backgroundImage: photo
                  ? 'linear-gradient(#0006,#000b),url("/api/images/' +
                    photo +
                    '")'
                  : undefined,
              }}
            >
              <span>
                <Icon size={16} />
                {formatName(item)}
                <small>{item.platform}</small>
              </span>
              <strong
                style={{
                  fontFamily:
                    fonts === "Serif"
                      ? "Georgia,serif"
                      : fonts === "Mono"
                        ? "monospace"
                        : "inherit",
                  textAlign: alignment,
                }}
              >
                {item.title}
              </strong>
              <i style={{ background: photo ? "white" : palette[2] }} />
            </Link>
            <div className={css.meta}>
              <Link href={url}>
                {archived ? "Archived" : labels[item.review]} · v{item.version}
                <small>{item.intent} · Review & history</small>
              </Link>
              {!archived && (
                <CreateButton
                  seed={{
                    id: item.id,
                    title: item.title,
                    platform: item.platform,
                    intent: item.intent,
                    offerId: item.offerId,
                    avatarId: item.avatarId ?? undefined,
                    format: item.kind === "carousel" ? "Reel" : "Carousel",
                  }}
                  className="secondary small"
                >
                  <Repeat2 size={15} />
                  Repurpose
                </CreateButton>
              )}
            </div>
            {!archived &&
              (item.kind === "carousel" || item.kind === "reel") && (
                <Link
                  className={css.calendar}
                  href={"/planner?piece=" + item.id}
                >
                  <CalendarDays size={16} aria-hidden />
                  {item.scheduledFor ? (
                    <time dateTime={item.scheduledFor.toISOString()}>
                      {item.scheduledFor
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ")}{" "}
                      UTC
                    </time>
                  ) : (
                    "Choose a date"
                  )}
                  <span className="ml-auto">
                    {item.scheduledFor ? "View in planner →" : "→"}
                  </span>
                </Link>
              )}
          </article>
        );
      })}
    </div>
  );
}
