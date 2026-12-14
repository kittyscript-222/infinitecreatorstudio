import {
  Bookmark,
  CalendarDays,
  CheckCheck,
  FileStack,
  ImageIcon,
  Mail,
  MessagesSquare,
  Tag,
  Lightbulb,
  Clapperboard,
  GalleryHorizontal,
  ChartColumn,
  Search,
  Store,
} from "lucide-react";
const symbols = {
  ideas: Bookmark,
  planner: CalendarDays,
  review: CheckCheck,
  content: FileStack,
  library: ImageIcon,
  audience: Mail,
  inbox: MessagesSquare,
  offers: Tag,
  idea: Lightbulb,
  reel: Clapperboard,
  carousel: GalleryHorizontal,
  performance: ChartColumn,
  search: Search,
  store: Store,
};
export default function StudioEmpty({
  icon,
  title,
  children,
  actions,
  compact = false,
}: {
  icon: keyof typeof symbols;
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  compact?: boolean;
}) {
  const Icon = symbols[icon];
  return (
    <section className={"studio-empty" + (compact ? " compact" : "")}>
      <div className="empty-mark" aria-hidden="true">
        <Icon size={26} strokeWidth={1.6} />
      </div>
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      {actions && <div className="actions-inline">{actions}</div>}
    </section>
  );
}
