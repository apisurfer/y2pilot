import { createFileRoute } from '@tanstack/react-router'
import App from '~/App'
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL, seoHead } from '~/lib/seo'

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'y2pilot',
  url: `${SITE_URL}/`,
  description: SITE_DESCRIPTION,
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
}

export const Route = createFileRoute('/')({
  // Prerendered at build time so crawlers get the landing content.
  head: () => ({
    ...seoHead({ path: '/', title: SITE_TITLE, description: SITE_DESCRIPTION }),
    scripts: [
      { type: 'application/ld+json', children: JSON.stringify(jsonLd) },
    ],
  }),
  // Legacy /?p=:id share links are 301'd to /p/:id by public/_worker.js.
  component: App,
})
