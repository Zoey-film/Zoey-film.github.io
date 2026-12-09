# Fonts

`hina-mincho-latin.woff2` and `hina-mincho-latin-ext.woff2` are Google Fonts'
own `latin` and `latin-ext` slices of Hina Mincho v16, downloaded unmodified
from fonts.gstatic.com.

They are vendored rather than pulled through `fontProviders.google()` because
Google slices this face into 123 unicode ranges — 119 of them Japanese — and
the `subsets` option does not narrow that. Astro inlines every `@font-face`
rule into every page, which cost ~90KB per page on a site that sets no
Japanese. Vendoring the two Latin slices took the homepage from 111KB to 9KB.

To refresh (only needed if the face is revved past v16):

    curl -A "<a modern browser UA>" \
      "https://fonts.googleapis.com/css2?family=Hina+Mincho&display=swap"

and pull the woff2 URLs from the blocks commented `/* latin */` and
`/* latin-ext */`. If their `unicode-range` values changed, update the matching
`unicodeRange` arrays in astro.config.mjs too.

Licensed under the SIL Open Font License 1.1 — see OFL.txt.
