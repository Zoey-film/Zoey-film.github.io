// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig, fontProviders } from 'astro/config';

// https://astro.build/config
export default defineConfig({
	// Canonical host. This feeds sitemap.xml, the RSS feed and every og:url,
	// so it has to be the domain visitors actually land on — not the Pages
	// subdomain, which now redirects here.
	//
	// The apex is canonical and www redirects to it; `public/CNAME` is what
	// tells Pages that, so the two have to agree.
	site: 'https://zhiyuzhang.org',
	// The page moved when its label changed to WORKS — keep the old URL alive
	// for anyone holding a link from before the rename.
	redirects: {
		'/projects': '/works',
	},
	integrations: [mdx(), sitemap()],
	fonts: [
		{
			// Body / UI — geometric sans. Normal weight only: Jost turns clunky
			// at 500+, so nothing here goes above 400. Add 300 if light is ever
			// wanted; do not reintroduce 500/600/700.
			provider: fontProviders.google(),
			name: 'Jost',
			cssVariable: '--font-body',
			weights: [400],
			styles: ['normal', 'italic'],
			subsets: ['latin'],
			fallbacks: ['ui-sans-serif', 'system-ui', 'sans-serif'],
		},
		{
			// Headings — Japanese mincho serif. Ships a single weight (400) only,
			// so headings are set at 400 rather than faking a bold.
			//
			// Self-hosted rather than fetched from the Google provider: Google
			// slices this face into 123 unicode ranges (119 of them Japanese),
			// `subsets` does not narrow that, and Astro inlines the lot — 90KB of
			// @font-face rules in every page, for a site that sets no Japanese.
			// These two files are Google's own `latin` and `latin-ext` slices,
			// so the glyphs are identical; only the CJK ranges are gone.
			// Refresh from https://fonts.googleapis.com/css2?family=Hina+Mincho
			// if the face is ever revved past v16.
			provider: fontProviders.local(),
			name: 'Hina Mincho',
			cssVariable: '--font-display',
			fallbacks: ['ui-serif', 'Georgia', 'serif'],
			options: {
				variants: [
					{
						weight: 400,
						style: 'normal',
						src: ['./src/assets/fonts/hina-mincho-latin.woff2'],
						unicodeRange: [
							'U+0000-00FF',
							'U+0131',
							'U+0152-0153',
							'U+02BB-02BC',
							'U+02C6',
							'U+02DA',
							'U+02DC',
							'U+0304',
							'U+0308',
							'U+0329',
							'U+2000-206F',
							'U+20AC',
							'U+2122',
							'U+2191',
							'U+2193',
							'U+2212',
							'U+2215',
							'U+FEFF',
							'U+FFFD',
						],
					},
					{
						// Accented titles in the film diary reach past Latin-1
						// (Cafarnaúm is fine, but ă is U+0103), and a single
						// character falling back mid-word reads as a bug.
						weight: 400,
						style: 'normal',
						src: ['./src/assets/fonts/hina-mincho-latin-ext.woff2'],
						unicodeRange: [
							'U+0100-02BA',
							'U+02BD-02C5',
							'U+02C7-02CC',
							'U+02CE-02D7',
							'U+02DD-02FF',
							'U+0304',
							'U+0308',
							'U+0329',
							'U+1D00-1DBF',
							'U+1E00-1E9F',
							'U+1EF2-1EFF',
							'U+2020',
							'U+20A0-20AB',
							'U+20AD-20C4',
							'U+2113',
							'U+2C60-2C7F',
							'U+A720-A7FF',
						],
					},
				],
			},
		},
	],
});
