import { DESIGN_CATALOG, OFFER_CATALOG } from './libs/core/src/catalog';

const website = 'https://tablecards.tofler.app';
const publicPaidCheckoutAvailable = false;
const offerDescriptions = {
  free: 'One active project and three predefined designs.',
  event_pass: 'One event with premium designs and your own artwork.',
  planner_pro: `${OFFER_CATALOG.planner_pro.numericLimits.maximum_active_projects} active projects and reusable custom designs.`,
  studio: `${OFFER_CATALOG.studio.numericLimits.maximum_active_projects} shared projects and up to ${OFFER_CATALOG.studio.collaborationSeats} team members.`,
} satisfies Record<keyof typeof OFFER_CATALOG, string>;

export default {
  slug: 'tablecards',
  name: 'TableCards',
  summary:
    'Turn your guest list into printable place cards for weddings, dinners, and client events. Choose a design, check the names, and download a PDF to print.',
  website,
  pricingUrl: `${website}/#pricing`,
  termsUrl: `${website}/terms`,
  privacyUrl: `${website}/privacy`,
  supportUrl: `${website}/contact`,
  artwork: {
    source: `workloads/web/public${DESIGN_CATALOG['garden-sage'].artwork.publicPath}`,
    alt: 'Green botanical sprigs in the TableCards Garden Sage design',
  },
  offers: Object.values(OFFER_CATALOG).map((offer) => ({
    id: offer.id,
    name: offer.name,
    amountMinor: Math.round(offer.priceUsd * 100),
    currency: 'USD',
    ...(offer.billing === 'monthly' && { priceSuffix: ' / month' }),
    ...(offer.billing === 'one_time' && { priceSuffix: ' / event' }),
    description: `${offerDescriptions[offer.id]} Up to ${offer.numericLimits.maximum_cards_per_project} cards per project.`,
    available: offer.billing === 'free' || publicPaidCheckoutAvailable,
  })),
};
