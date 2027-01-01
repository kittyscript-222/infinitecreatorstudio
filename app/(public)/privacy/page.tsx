export const metadata = { title: "Privacy | Infinite Creator Studio" };
export default function Page() {
  return (
    <article>
      <div className="eyebrow blue">Infinite Creator Studio</div>
      <h1>Privacy notice</h1>
      <p>Updated December 15, 2026</p>
      <h2>Public video editor</h2>
      <p>
        The <a href="/editor">browser editor</a> processes clips, audio,
        captions and editing briefs on your device. It can use compatible
        installed browser models for matching scenes and transcribing speech. It
        does not send your footage to our servers or to Claude.
      </p>
      <p>
        Choosing Save on device stores a copy in this browser’s local database
        until you delete it, replace it or the browser clears it. Other people
        using the same browser profile can open a guest copy. Backups are
        unencrypted and include the original clips, even the portions you cut.
      </p>
      <h2>Public carousel and teleprompter tools</h2>
      <p>
        These tools process your slides, photos and scripts in the open tab. We
        do not receive them. Your browser keeps a recovery copy in this tab’s
        session storage. Use Clear recovery to remove it on a shared device.
        Project downloads include the slide text, style settings, caption and
        any cropped background photo or cover photo sheet. Keep downloads
        private and remove them from your device when you no longer need them.
      </p>
      <h2>Site visits and sign-in</h2>
      <p>
        Vercel hosts the site and processes network information such as IP
        address, browser information and requested URLs for delivery, security
        and logs. Some example images load from media.base44.com, which receives
        network requests for those images. We use cookies for sign-in and
        security. If you accept a referral, a cookie can remember that referral
        for 30 days. If you apply as an affiliate, we use your account email and
        referral code to review your application, attribute sales and record
        commissions. Affiliates see aggregate results without buyer details.
      </p>
      <p>
        For the hosted workspace, Google supplies an account identifier,
        verified email and profile information when you sign in. We store
        account details, sessions, settings, drafts and activity records in
        Supabase to operate and protect workspaces. Workspace collaborators can
        see shared content according to their role.
      </p>
      <p>
        In the signed-in studio, dictation uses your browser’s speech
        recognition. Your browser may send microphone audio to its speech
        service. Studio receives text when you submit a brief or save a draft.
        Dictation audio is not uploaded to Studio. Review the transcript and
        remove private details before sharing it with a workspace or choosing
        AI.
      </p>
      <p>
        In the signed-in Image Library, choosing a photo creates a local
        preview. Saving sends the visible crop, name and folder to the
        workspace. We create a new WebP image and store it in Supabase until a
        workspace member removes it. Other members can use it in shared drafts.
        The original file and its metadata stay on your device.
      </p>
      <p>
        My studio remembers your Instagram account selection and any manual
        handles in a browser cookie for 180 days after a change. Adding a manual
        handle gives us no access to your Instagram account. Performance entries
        are saved with your workspace and can include the handle. Forgetting a
        handle leaves those entries in Performance until you remove them.
      </p>
      <h2>Optional cloud tools</h2>
      <p>
        Invited users choosing Claude features can send selected frames, briefs,
        transcript text, prompts, brand details or writing samples to Anthropic
        for processing. Research can use web searches. Review the prompt before
        sending and leave out confidential information. Connected Instagram test
        accounts can supply profile information, captions, comments and messages
        when those functions are enabled.
      </p>
      <h2>Instagram voice replies</h2>
      <p>
        In Automations, recording and previewing a new voice note happens on
        your device. Saving uploads an MP3 to your workspace in Supabase.
        Workspace owners and admins can play, replace or remove it. Changing the
        keyword or archiving the offer removes the saved recording. With
        automatic replies enabled, Meta receives a temporary link to fetch the
        audio for matching direct messages. Recipients can keep copies after you
        remove a recording. We keep delivery status and manual review decisions
        in the conversation history.
      </p>
      <h2>Feedback and support</h2>
      <p>
        When you submit feedback, we store it in Supabase with your account,
        studio and any attachment you choose. Support administrators can review
        it and reply privately. Bug reports can include browser, operating
        system, screen category, release version and recent error references.
        You can turn these off before sending. Recordings may contain sound and
        metadata.
      </p>
      <p>
        Delete a report and its attachment in Help → My requests. If you opt
        into email updates, Resend can process your address and request status.
        Voting stores your choice with your account and shows the total to
        others. We may send aggregate counts to Claude to identify common
        problems. If you choose to apply a rating to future writing, a preset
        writing tip goes to Claude until you remove that rating.
      </p>
      <h2>Waitlist and requests</h2>
      <p>
        We store your waitlist email for invitations. If you previously provided
        a phone number it may also be on your entry. A privacy request records
        your email, request type and date. These records stay in Supabase until
        the operator removes them. We use rate limits to reduce abuse.
      </p>
      <p>
        You can{" "}
        <a href="/data-deletion">request access, correction or deletion</a> and
        ask the operator to contact you. We need to verify identity before
        acting. Shared records, security logs and provider backups may persist
        separately after deletion.
      </p>
    </article>
  );
}
