/**
 * Inline SVG icon set.
 *
 * Deliberately not emoji. Emoji render differently on every platform, carry no
 * semantic meaning to assistive technology, and read as informal in a document
 * that gets forwarded to clients.
 *
 * Every icon here is:
 *   - drawn on a 24x24 grid with a 1.75 stroke, so the set looks like one family
 *   - `currentColor` stroked, so it inherits theme colour with no extra CSS
 *   - `aria-hidden`, because each is always adjacent to a real text label
 */
const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
export const ICONS = {
    /** Ascending trend inside a magnifier — the product's core idea. */
    search: `<svg ${ICON_ATTRS}><circle cx="10.5" cy="10.5" r="7.5"/><path d="M21 21l-5.2-5.2"/><path d="M7.5 12.5l2.5-2.5 2 2 3-3.5"/></svg>`,
    wrench: `<svg ${ICON_ATTRS}><path d="M14.7 6.3a4 4 0 0 0 5 5l-1.6 1.6a1 1 0 0 1-1.4 0l-.8-.8-6.4 6.4a2.1 2.1 0 0 1-3-3l6.4-6.4-.8-.8a1 1 0 0 1 0-1.4z"/></svg>`,
    ticket: `<svg ${ICON_ATTRS}><path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M13 6v12" stroke-dasharray="2 2"/></svg>`,
    document: `<svg ${ICON_ATTRS}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>`,
    link: `<svg ${ICON_ATTRS}><path d="M10 13a4 4 0 0 0 5.7.3l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.5 1.5"/><path d="M14 11a4 4 0 0 0-5.7-.3l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.5-1.5"/></svg>`,
    check: `<svg ${ICON_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>`,
    info: `<svg ${ICON_ATTRS}><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.75" r=".9" fill="currentColor" stroke="none"/></svg>`,
    alert: `<svg ${ICON_ATTRS}><path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.2 12.4a2 2 0 0 1-1.7 3H4.8a2 2 0 0 1-1.7-3z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/></svg>`,
    theme: `<svg ${ICON_ATTRS}><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>`,
    print: `<svg ${ICON_ATTRS}><path d="M7 9V4h10v5"/><path d="M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 15h10v6H7z"/></svg>`,
};
/**
 * The brand mark.
 *
 * A magnifier lens whose interior is an ascending line — search and growth in
 * one shape. Uses a gradient in the accent colour so it reads as a product
 * mark rather than a UI glyph, and degrades to a flat accent fill if the
 * gradient is unsupported.
 */
export const BRAND_MARK_SVG = `
<svg class="brand-mark" viewBox="0 0 32 32" role="img" aria-label="SEO Consultant" focusable="false">
  <defs>
    <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="var(--accent)"/>
      <stop offset="100%" stop-color="var(--positive)"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="8" fill="url(#brand-gradient)"/>
  <circle cx="14" cy="14" r="6.6" fill="none" stroke="#fff" stroke-width="2" opacity=".95"/>
  <path d="M10.6 15.6l2.4-2.6 2.1 1.8 2.8-3.6" fill="none" stroke="#fff" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M19.1 19.1l4 4" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>
</svg>`.trim();
//# sourceMappingURL=icons.js.map