import Visual from "./visual";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import Background from "./background";
import {
  cleanUpload,
  storedUploadsDisabled,
  canvasEnabled,
} from "@/lib/scanner";
import { reserve } from "@/lib/db/limits";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { library } from "@/lib/db/images";
import sharp from "sharp";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Folder, Images, Upload } from "lucide-react";
export const metadata = workspacePage("Image Library");
export default async function Library({
  searchParams,
}: {
  searchParams: Promise<{
    folder?: string;
    error?: string;
    q?: string;
    usage?: string;
  }>;
}) {
  const s = await context(),
    id = s.id,
    items = await library(s.userId, id).catalog(),
    { folder: requested, error, q, usage } = await searchParams;
  const folder = items.some((item) => item.folder === requested)
    ? requested
    : undefined;
  const query = typeof q === "string" ? q.slice(0, 120).trim() : "";
  const tokens = query.toLowerCase().split(/\s+/);
  const visible = items.filter(
    (i) =>
      (!folder || i.folder === folder) &&
      tokens.every((token) =>
        (i.label + " " + i.folder).toLowerCase().includes(token),
      ) &&
      (usage === "unused"
        ? !i.uses
        : usage === "used"
          ? !!i.uses
          : usage === "duplicates"
            ? i.duplicate
            : true),
  );
  async function upload(form: FormData) {
    "use server";
    return track("action.library.upload", async () => {
      const store = await context(id),
        file = form.get("image");
      if (!(file instanceof File) || !file.size || file.size > 900000)
        redirect("/library?error=size");
      let ok = false;
      try {
        const buf = Buffer.from(await file.arrayBuffer());
        if (
          !["89504e47", "52494646"].includes(
            buf.subarray(0, 4).toString("hex"),
          ) &&
          buf.subarray(0, 3).toString("hex") !== "ffd8ff"
        )
          throw Error();
        if (!(await reserve("image", id)) || !(await cleanUpload(buf)))
          throw Error();
        const image = sharp(buf, { limitInputPixels: 20000000 });
        const meta = await image.metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format ?? "")) throw Error();
        const bytes = await image
          .rotate()
          .resize(1440, 1800, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 83 })
          .toBuffer();
        ok = await library(store.userId, id).add(
          file.name.slice(0, 120),
          String(form.get("folder")).trim().slice(0, 48) || "Unsorted",
          bytes,
        );
      } catch (failure) {
        reportFailure("library.image", failure);
        redirect("/library?error=image");
      }
      if (!ok) redirect("/library?error=full");
      revalidatePath("/library");
      redirect("/library");
    });
  }
  return (
    <Shell active="/library">
      <div className="eyebrow">02 · Create</div>
      <h1>Image Library</h1>
      {canvasEnabled() ? (
        <p>
          Use your saved photos in carousel drafts. {items.length} of 100 spaces
          used.
        </p>
      ) : storedUploadsDisabled() ? (
        <p>
          You can add a photo on your device in{" "}
          <a className="blue" href="/carousel">
            Carousel Studio
          </a>
          . Saving images to this workspace is off.
        </p>
      ) : (
        <p>
          Upload your own photos for slide backgrounds. Only members of this
          workspace can access them.
        </p>
      )}
      <div className="media-layout">
        <div className="panel grid gap-3">
          <div className="eyebrow">Folders</div>
          <Link className="flex gap-2 blue" href="/library">
            <Images size={18} />
            All images · {items.length}
          </Link>
          {[...new Set(items.map((i) => i.folder))].map((n) => (
            <Link
              key={n}
              className="flex gap-2"
              href={"/library?folder=" + encodeURIComponent(n)}
            >
              <Folder size={18} />
              {n}
            </Link>
          ))}
        </div>
        <section>
          {canvasEnabled() && (
            <Background
              key={id}
              workspace={id}
              folder={folder}
              savedIds={items.map((item) => item.id)}
            />
          )}
          {!storedUploadsDisabled() && (
            <form className="panel fields" action={upload}>
              <label>
                Choose an image · JPG, PNG or WEBP up to 900 KB
                <input
                  type="file"
                  name="image"
                  accept="image/jpeg,image/png,image/webp"
                  required
                />
              </label>
              <label>
                Folder
                <input
                  name="folder"
                  defaultValue={folder}
                  maxLength={48}
                  placeholder="Unsorted"
                />
              </label>
              <button>
                <Upload size={17} />
                Upload image
              </button>
              {error && (
                <span role="alert">
                  {error === "full"
                    ? "Library full. Remove an image to add another."
                    : "Check the file type, upload limit or scanner availability. Use an image below 900 KB and 20 megapixels."}
                </span>
              )}
            </form>
          )}
          {items.length > 0 && (
            <form action="/library" className="panel fields">
              {folder && <input type="hidden" name="folder" value={folder} />}
              <label>
                Search names and folders
                <input
                  type="search"
                  name="q"
                  defaultValue={query}
                  maxLength={120}
                  placeholder="Try a subject or collection"
                />
              </label>
              <label>
                Usage in this studio
                <select name="usage" defaultValue={usage}>
                  <option value="">All images</option>
                  <option value="unused">Unused</option>
                  <option value="used">In active content</option>
                  <option value="duplicates">Matching image files</option>
                </select>
              </label>
              <div className="actions-inline">
                <button className="small">Filter images</button>
                <Link className="blue" href="/library">
                  Clear filters
                </Link>
              </div>
              <p role="status">
                {visible.length} matches in the latest {items.length} images.
                Counts exclude archived drafts.
              </p>
            </form>
          )}
          {!items.length && (
            <StudioEmpty compact icon="library" title="No images yet">
              Upload your first photo, then choose it as a background in the
              carousel editor.
            </StudioEmpty>
          )}
          {visible.length > 1 && (
            <Visual
              key={visible.map((o) => o.id).join(":")}
              photos={visible.map(({ id, label }) => ({ id, label }))}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 mt-6">
            {visible.map((o) => (
              <article id={"photo-" + o.id} key={o.id}>
                <div
                  role="img"
                  aria-label={o.label}
                  style={{
                    aspectRatio: "4/5",
                    borderRadius: 12,
                    background: "center / cover url(/api/images/" + o.id + ")",
                  }}
                />
                <p>{o.label}</p>
                <small>
                  {o.uses ? o.uses + " active uses" : "Unused"}
                  {o.duplicate ? " · Matching file in library" : ""}
                </small>
                <details>
                  <summary>Remove</summary>
                  <p>
                    Removing this image clears approvals and planned times for
                    drafts using it. Choose a replacement before review.
                  </p>
                  <form method="post" action="/api/images/remove">
                    <input type="hidden" name="workspace" value={id} />
                    <input type="hidden" name="image" value={o.id} />
                    <input type="hidden" name="folder" value={folder ?? ""} />
                    <button name="confirm" value="yes">
                      Confirm removal
                    </button>
                  </form>
                </details>
              </article>
            ))}
          </div>
        </section>
      </div>
    </Shell>
  );
}
