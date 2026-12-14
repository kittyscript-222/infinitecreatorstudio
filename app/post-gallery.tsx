import Link from "next/link";
import { type Draft, paths, styleSchema } from "@/lib/ai/model";
import { themes } from "@/lib/themes";
import { labels } from "@/lib/db/editorial";
import { CreateButton } from "./launch";
import {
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
const names = {
  carousel: "Carousel",
  reel: "Reel",
  idea: "Idea",
  trend: "Trend",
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
        const edit =
          !archived &&
          ["carousel", "reel"].includes(item.kind) &&
          ["changes", "draft"].includes(item.review);
        return (
          <article key={item.id} className={css.card}>
            <Link
              className={css.cover}
              href={edit ? paths[item.kind] + "/" + item.id : url}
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
                {item.story ? "Story" : names[item.kind]}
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
                <small>
                  {item.scheduledFor
                    ? item.scheduledFor
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ") + " UTC"
                    : item.intent + " · Review & history"}
                </small>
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
          </article>
        );
      })}
    </div>
  );
}
