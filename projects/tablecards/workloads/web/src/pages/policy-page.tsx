import { AnalyticsChoice } from '../analytics-choice';
import { Link } from 'react-router-dom';

type PolicyKind = 'privacy' | 'terms';

export function PolicyPage({ kind }: { readonly kind: PolicyKind }) {
  const title = {
    privacy: 'Privacy',
    terms: 'Terms of use',
  }[kind];
  return (
    <main
      id="public-content"
      tabIndex={-1}
      className="app-page policy-page"
      aria-labelledby="policy-title"
    >
      <p className="eyebrow">TableCards</p>
      <h1 id="policy-title">{title}</h1>
      <p>Updated December {kind === 'privacy' ? 20 : 5}, 2026.</p>
      <p>
        KooMasha Solutions operates TableCards under its Tofler Studio brand.
        Read the{' '}
        {kind === 'privacy' ? (
          <a href="https://tofler.app/privacy">Tofler Studio Privacy Policy</a>
        ) : (
          <a href="https://tofler.app/terms">Tofler Studio Terms of Service</a>
        )}
        .
      </p>
      {kind === 'privacy' ? (
        <>
          <h2>Optional analytics</h2>
          <p>
            Help us see where people get stuck creating cards. All features work
            with analytics on or off.
          </p>
          <AnalyticsChoice settings />
          <details className="analytics-details">
            <summary>What analytics collects</summary>
            <p>
              If you allow analytics, we use PostHog in the EU to see which
              steps you take, from opening TableCards to previewing cards,
              signing in, exporting a PDF or starting checkout.
            </p>
            <p>
              We include general traffic source, screen size category, import
              method, card count range, design category, selected offer and
              broad error categories. PostHog receives connection information
              such as your IP address when your browser sends an event.
            </p>
            <p>
              Analytics excludes names, email addresses, guest lists, file
              contents, account details and payment information. We never record
              your screen.
            </p>
            <p>
              Your browser remembers your choice. A random visit ID links steps
              in this tab for up to 30 minutes. Turning analytics off clears
              that ID and stops future analytics events.
            </p>
          </details>
          <h2>What the app stores</h2>
          <p>
            With either choice, we count page requests, signups and successful
            PDF exports to understand usage. We record failures to fix problems.
            For example, a failed export can include an error code and internal
            user, account and project IDs so we can investigate.
          </p>
          <p>
            Signing in uses the shared Tofler authentication service. It stores
            your verified identity, workspace memberships and session
            information. Saved projects store their event title, guest names,
            table labels, markers, design choices and uploaded artwork.
            Generated backgrounds and PDFs are also stored so you can return to
            them. Help conversations, submitted support messages, feedback,
            permitted screenshots and limited product activity events are stored
            to answer questions and investigate problems.
          </p>
          <h2>Where data goes</h2>
          <p>
            The web application and session gateway run on Cloudflare; the
            product and shared authentication backends use Convex. Google is an
            enabled sign-in provider. Background generation uses Cloudflare
            Workers AI with a daily usage cap. Cloudflare receives your style
            prompt and, if selected, a resized reference image. Guest lists and
            account details are not automatically attached. The reference image
            is used for generation, not saved as a separate library asset.
          </p>
          <p>
            AI help sends your question, relevant conversation history, assigned
            product guidance and permitted customer context to Cloudflare. AI
            can make mistakes; review its advice. Support email is sent and
            received through Resend. Only PNG/JPEG attachments are supported;
            Cloudflare processes them into private previews. We do not offer
            original attachments as downloads. Do not include a private guest
            list, passwords or payment details in help or support.
          </p>
          <h2>Your session and files</h2>
          <p>
            A secure session cookie keeps you signed in; short-lived credentials
            authorize workspace operations. Account selection and unfinished
            guest-list drafts use storage in this browser tab. New private
            artwork and PDF requests require an authorized current workspace and
            an active session. Downloads already saved to your device are under
            your control.
          </p>
          <h2>Data retention and requests</h2>
          <p>
            Archived projects stay stored and are hidden from your active
            projects. TableCards does not automatically delete data on a
            schedule or provide self-service deletion. Use{' '}
            <Link to="/contact">Contact</Link> for data requests, including
            deletion. Do not upload sensitive personal or payment information.
          </p>
        </>
      ) : (
        <>
          <h2>PDF only — you arrange printing</h2>
          <p>
            TableCards creates downloadable place-card PDFs. We do not supply
            paper, printing, shipping or reprints. Print at actual size / 100%,
            use the separate print-test PDF to check its calibration square and
            confirm your printer can handle the selected paper and margins
            before printing a full event. Normal exports contain card sheets
            only, without a calibration page.
          </p>
          <h2>Your content</h2>
          <p>
            Upload only artwork you have permission to use, and provide guest
            information you are authorized to process. Review spelling, table
            assignments and readability before export. Keep your own copy of
            guest lists and finished PDFs.
          </p>
          <h2>Refunds</h2>
          <p>
            For information about refunds, see the{' '}
            <a href="https://tofler.app/refunds#tablecards">
              Tofler Studio Refund Policy
            </a>
            .
          </p>
        </>
      )}
      <p>
        <Link to="/">Back to TableCards</Link>
      </p>
    </main>
  );
}
