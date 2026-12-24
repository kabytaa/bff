import { track } from '../analytics';
import { AnalyticsChoice } from '../analytics-choice';
import { sampleGuests } from './sample-guests';

export function Component({ prerender = false }: { prerender?: boolean }) {
  return (
    <main className="print-guide" id="public-content" tabIndex={-1}>
      <section className="guide-intro">
        <div>
          <p className="eyebrow">TableCards · Print guide</p>
          <h1>
            How to print place cards <em>from Excel</em>
          </h1>
          <p className="hero-lead">
            Upload a guest list, check the names and print four folded cards on
            each US Letter sheet. No Word template or mail merge needed.
          </p>
          <a
            className="button"
            href="/create"
            onClick={() => track('create_clicked', { entry: 'hero' })}
          >
            Create free — up to 25 cards
          </a>
        </div>
        <figure>
          <img
            src="/examples/garden-sage.webp"
            width="720"
            height="405"
            alt="Sofía Elena Martínez on two lines above TABLE 4 on a folded Garden Sage card."
          />
          <figcaption>Garden Sage · 3½ × 2 inches when folded</figcaption>
        </figure>
      </section>

      <section className="guide-sample">
        <div>
          <p className="eyebrow">01 · Guest list</p>
          <h2>Start with one row per guest</h2>
          <p>
            Put each full name in the first column. Add a table label in the
            second if you want it printed. Type it exactly as you want it to
            appear.
          </p>
          <p>
            Try these four guests first. Both sample files open without an
            account.
          </p>
          <div className="film-links">
            <a className="sample-link" href="/sample-guest-list.csv" download>
              Download sample CSV
            </a>
            <a
              className="sample-link"
              href="/sample-place-cards.pdf"
              target="_blank"
              rel="noopener"
            >
              Open sample PDF
            </a>
          </div>
        </div>
        <table aria-label="Sample guest list">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Table</th>
            </tr>
          </thead>
          <tbody>
            {sampleGuests.map(({ name, table }) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{table}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {!prerender && (
        <div>
          <AnalyticsChoice />
        </div>
      )}

      <section className="guide-print">
        <div>
          <p className="eyebrow">02 · Import</p>
          <h2>Match the columns</h2>
          <p>
            Choose <strong>Upload CSV or XLSX</strong> in the editor and select
            your file. For the sample, set <strong>Guest name</strong> to column
            1 (Name) and <strong>Table</strong> to column 2 (Table).
          </p>
          <p>
            Leave <strong>First row contains headings</strong> checked so “Name”
            doesn’t get its own card. Select <strong>Use these columns</strong>.
          </p>
          <p className="eyebrow">03 · Preview</p>
          <h2>Check the longest name</h2>
          <p>
            Choose Garden Sage for a wedding, or try Minimal Ivory for a company
            dinner. In the complete preview, check the spelling of Zoë Li and
            see how Sofía Elena Martínez wraps over two lines. TableCards flags
            names that won’t fit.
          </p>
          <p className="eyebrow">04 · Print</p>
          <h2>Print at Actual Size</h2>
          <p>
            Sign in with Google to download your own PDF. Choose US Letter (8½ ×
            11 inches) and <strong>Actual Size</strong> or <strong>100%</strong>
            . Leave “Fit to page” off.
          </p>
          <p>
            Print one side of the sheet. Cut along the trim marks, then fold
            each card in half. The upside-down name on the flat sheet will be
            upright on the back of the folded card.
          </p>
        </div>
        <figure>
          <a href="/sample-place-cards.pdf" target="_blank" rel="noopener">
            <img
              src="/examples/letter-sheet.webp"
              width="680"
              height="880"
              loading="lazy"
              alt="Open the sample PDF with four unfolded cards, each name printed twice in opposite directions."
            />
          </a>
          <figcaption>
            One US Letter sheet · Four cards · Names on both sides
          </figcaption>
        </figure>
      </section>
      <section className="guide-limit">
        <h2>Can I print 40 cards for free?</h2>
        <p>
          No. You can preview up to 500 names without an account. Free includes
          one active project with up to 25 cards and a watermark-free PDF. A
          40-card project is too large to download on Free.
        </p>
        <a className="button" href="/create">
          Create place cards
        </a>
      </section>
    </main>
  );
}
