import { PUBLIC_WEBSITE_ORIGIN } from '@tablecards/core/catalog';
import { useLocation } from 'react-router-dom';

export const excelPath = '/print-place-cards-from-excel';

const website = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'TableCards',
  url: PUBLIC_WEBSITE_ORIGIN + '/',
};

export function SearchMetadata({
  production = window.location.origin === PUBLIC_WEBSITE_ORIGIN,
}: {
  production?: boolean;
}) {
  const { pathname } = useLocation();
  const guide = pathname === excelPath;
  const home = pathname === '/';
  return (
    <>
      <title>
        {guide
          ? 'How to Print Place Cards from Excel | TableCards'
          : 'Printable Place Cards for Any Event | TableCards'}
      </title>
      <meta
        name="description"
        content={
          guide
            ? 'Turn an Excel guest list into folded place cards without mail merge. Try a sample CSV and US Letter PDF, then print four cards per sheet at Actual Size.'
            : 'Make printable place cards for weddings, company dinners, birthdays and more. Preview your guest list, then sign in to download a US Letter PDF. Up to 25 free.'
        }
      />
      {production && (home || guide) && (
        <link rel="canonical" href={PUBLIC_WEBSITE_ORIGIN + pathname} />
      )}
      {production && home && (
        <script type="application/ld+json">{JSON.stringify(website)}</script>
      )}
    </>
  );
}
