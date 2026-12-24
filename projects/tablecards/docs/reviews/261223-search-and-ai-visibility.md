# TableCards search and AI visibility

**December 23, 2026 · United States · English · Read-only review of the public release**

Google is already surfacing the [HTTPS homepage](https://tablecards.tofler.app/). The strongest opportunity is to help people who have a spreadsheet and need printable cards. Fix one import problem first. Then demonstrate the result with matching input and output files.

## What to do next

1. **Fix a CSV upload failure before promoting the spreadsheet workflow.** A CSV with four guests and two columns failed when the last line ended normally. Removing only the final line break let the same file through. This could lose a customer before the preview. Reproduction and tests are below.
2. **Make the answer visible at the sample.** Add a small block of ordinary text to the public HTML. Show the real finished dimensions, both printed faces, and what Free includes. Example copy follows.

   > **From Excel to folded place cards**
   >
   > Paste names or upload Excel (.xlsx) or CSV. Preview every name and check anything that won’t fit. Each US Letter sheet makes four 3½ × 2 inch folded cards, with names on both sides. Print at Actual Size, cut and fold.
   >
   > Try the sample without an account. For your own PDF, sign in with Google. One active project with up to 25 cards is free, with no watermark.

   Put “Download sample guest list” beside [Open sample PDF](https://tablecards.tofler.app/sample-place-cards.pdf). Keep the primary Create button visible. Say **“Only Free is available today”** above pricing while paid checkout is disabled. Change the FAQ to **“Preview without an account. Sign in with Google to save, generate AI backgrounds or download your own PDF.”** The current FAQ omits AI generation.

3. **Publish one useful guide**, provisionally `/print-place-cards-from-excel`. Explain the two-column format with real examples, a long name that wraps, an accent, the mapping screen, and a view of one sheet before and after folding. Include the two sample files, a direct link to start creating, and a short answer about 40 guests. Lists up to 500 can be previewed, but a 40-card project cannot be exported on Free. Use an office dinner alongside a wedding. Make this page publicly readable without JavaScript, give it its own canonical, link it from the homepage and add only that public route to the sitemap. Keep the editor and account routes excluded.
4. **Clarify the brand.** The product result displayed `tablecards.tofler.app` as its site name. Add [Google’s WebSite markup](https://developers.google.com/search/docs/appearance/site-names) to the homepage with name `TableCards` and URL `https://tablecards.tofler.app/`. Use “TableCards by Tofler Studio” in visible attribution, consistently with the [studio listing](https://tofler.app/). This helps identify the intended site name. Ranking and AI citations are separate outcomes.
5. **Choose the next page from evidence.** Look for non-brand impressions and first successful exports before building more. A small gallery of the three usable designs with real samples is a better template response than a list of near-identical event pages. Keep the homepage useful for all events.

## Search evidence

Google Search Console notified the owner on December 23 that impressions began December 21. DataForSEO independently surfaced the secure URL in both the site query and branded organic results. The owner-only URL Inspection and performance reports were unavailable here. Those reports would confirm Google’s selected canonical, users’ search terms and click totals. No indexing request was made.

DataForSEO sampled US mobile Google results, in English, with up to 10 organic results per query. Volumes are estimated monthly US Google searches for a phrase, not visits to TableCards. A dash means no estimate or no AI Overview observed. “Incomplete” means a placeholder without answer text. “No mention” means no product name or domain in the returned answer. Different locations and times can produce different results.

| Search | Searches/month | Product result | Google AI Overview | First organic domains |
|---|---:|---|---|---|
| site:tablecards.tofler.app | — | HTTPS found | — | tablecards.tofler.app |
| TableCards Tofler | — | #5 | — | tofler.app, trulyengaging.com |
| tablecards | — | Outside top 10 | Incomplete | minted.com, canva.com |
| printable place cards | 1,000 | Outside top 10 | No mention | canva.com, placecardme.com |
| wedding place cards | 6,600 | Outside top 10 | No mention | basicinvite.com, trulyengaging.com |
| place card template | 1,300 | Outside top 10 | — | canva.com, gartnerstudios.com |
| place card maker | 90 | Outside top 10 | — | placecardme.com, canva.com |
| how to print place cards from excel | — | Outside top 10 | No mention | youtube.com, canva.com |
| name tent template | 880 | Outside top 10 | No mention | c-lineproducts.com, canva.com |
| printable wedding place cards | 210 | Outside top 10 | — | lcipaper.com, canva.com |

Seven non-brand queries produced zero product rankings in the first ten organic results. Of the 42 terms checked in [Keyword Overview](https://docs.dataforseo.com/v3/dataforseo_labs/google/keyword_overview/live/), 32 had numeric estimates. The separate historical domain report returned no ranked keyword rows and the backlink summary returned no record. Neither outweighs the direct Google results or proves there are no links.

**Why start with the spreadsheet example?** The wedding query had the largest volume but led mostly to stationery sellers. Search results for “printable place cards” and “place card maker” already include do-it-yourself tools. Google’s answer about Excel led with mail merge. TableCards can show a shorter path without Word. This is a product-fit hypothesis. DataForSEO did not supply an exact search volume for the Excel question. [Place Card Me](https://www.placecardme.com/) makes template browsing prominent, and [SeatPlan](https://seatplan.io/tools/place-card-maker) pairs import with a sample. Show the actual TableCards advantage of checking the name and printing it on both faces.

## AI answer visibility

DataForSEO collected one ChatGPT and one Gemini answer to each prompt in the same US English market. ChatGPT web search was requested. These six samples are a baseline, not a population-wide share of recommendations.

| Scenario | ChatGPT | Gemini |
|---|---|---|
| Excel guest list for a wedding | No TableCards. Included SuperTool. | No TableCards. Included SeatPlan. |
| Company dinner, names on both sides | No TableCards. Included Auto Seating Chart. | No TableCards. Included PrintReadyKit. |
| Named product and 40 guests | Could not verify the official site or the limit. | Cited Tofler Studio and TableCards, correctly reported the 25-card limit and unavailable paid plans. |

### Prompts for a repeat check

1. What free online tool can turn an Excel guest list into printable folded place cards on US Letter paper for a wedding? Name three options and link to each.
2. I need printable place cards for a company dinner. Which free websites can create a PDF with names on both sides? Link to three options.
3. What does TableCards by Tofler do? Can I print 40 place cards for free? Please cite its website.

All four complete Google AI Overviews also omitted TableCards. Focus on the sample and clear product facts. [Google’s AI search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) favors useful original content. [OpenAI’s crawler guidance](https://developers.openai.com/api/docs/bots) distinguishes search crawling from model training.

## Technical checks and reproduction

- The HTTP homepage permanently redirects to HTTPS. The live HTTPS page has the title, canonical, H1, how-to, pricing, FAQ and links in the initial HTML. [Robots](https://tablecards.tofler.app/robots.txt) allows crawling and the [sitemap](https://tablecards.tofler.app/sitemap.xml) lists the HTTPS homepage. The sample PDF is public but excluded from search. Keep the useful facts on an indexable HTML page.
- Cloudflare recorded the homepage redirect and successful secure homepage and sitemap responses for a Googlebot user agent on December 22. OpenAI’s search crawler fetched robots.txt successfully on December 22 and 23. This does not prove a ChatGPT homepage fetch. No reason surfaced here to relax security or request indexing again.
- The [public PDF](https://tablecards.tofler.app/sample-place-cards.pdf) matches the repository sample. It has one Letter sheet with the four names below, twice each. The matching CSV was checked against the application importer and the sample generator.
- Tested the public signed-out upload in desktop Chromium and mobile WebKit with session and analytics requests blocked. With a final CRLF the app displayed “Unable to auto-detect delimiting character” before mapping. With the terminator removed it accepted the four rows. The local text parser also failed with a final LF. No account, payment or real guest information was used.

```csv
Name,Table
Olivia Bennett,TABLE 4
Sofía Elena Martínez,TABLE 4
Zoë Li,TABLE 5
André de la Cruz,TABLE 5
```

**Suggested regression test.** Compare these same rows with no final newline, LF and CRLF, with and without a UTF-8 byte order mark. Exercise the file and text paths in `projects/tablecards/workloads/web/src/imports.ts`. Preserve the existing treatment of genuine errors, blank interior rows, duplicates, quoted fields and row numbers.

## How to measure progress

Use [Search Console](https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Atablecards.tofler.app) to compare complete US periods, splitting branded queries from other terms and separating the homepage from the guide. Track impressions and clicks, then compare successful imports, previews and first PDF completions where measurable. Keep opt-in funnels separate from overall service counts. Rerun the same search and AI prompts after Google has crawled changes. With sparse data, extend the window before drawing conclusions.

DataForSEO reported about $0.13 across completed calls. The first bare-brand query timed out and succeeded on retry. Any charge for the timed-out request is unknown. No website, billing, indexing or Cloudflare settings were changed.
