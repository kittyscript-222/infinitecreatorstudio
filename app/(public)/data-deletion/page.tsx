import PrivacyForm from "./form";
export const metadata = {
  title: "Data deletion and requests | Infinite Creator Studio",
};
export default function Page() {
  return (
    <article>
      <div className="eyebrow blue">Privacy controls</div>
      <h1>Delete your data</h1>
      <h2>Local video projects</h2>
      <p>
        Open <a href="/editor">Reel Studio</a> in the same browser profile.
        Choose <strong>Delete local copy</strong> and confirm. Close the tab to
        discard the open edit. For a signed-in project, open its reel in the
        original workspace first.
      </p>
      <p>
        Clearing this site’s browser data removes all local copies and signs you
        out. Downloaded backups, exports and original files stay on your device
        until you remove them separately. The studio operator cannot remotely
        erase those files.
      </p>
      <h2>Linked accounts</h2>
      <p>
        For an Instagram test connection, use the workspace’s Instagram settings
        to disconnect and remove synced data. Revoke access in Meta as well.
        Imported captions copied into drafts or voice samples need separate
        removal. You can revoke Google sign-in in your Google Account settings.
      </p>
      <PrivacyForm />
      <p>
        Read the <a href="/privacy">privacy notice</a> for details about storage
        and data use.
      </p>
    </article>
  );
}
