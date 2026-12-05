// The company logo at the top of a thermal bill, in the size picked in Super Admin
// (printConfig.logoSize). "medium", the default, is the size bills always had.
export const LOGO_SIZES = {
  small: { css: 'max-height:32px;max-width:96px', preview: { maxHeight: 44, maxWidth: 110 } },
  medium: { css: 'max-height:48px;max-width:140px', preview: { maxHeight: 64, maxWidth: 160 } },
  large: { css: 'height:72px;max-width:100%', preview: { height: 96, maxWidth: '100%' } }
};

export const logoSizeOf = (R) => (LOGO_SIZES[R?.logoSize] ? R.logoSize : 'medium');

// `src`: the logo address, already escaped where the caller escapes. A size other than medium is also
// marked for the Print Agent, which has no size of its own (printing/logoImage.js).
export function logoHtml(R, src = R.logo) {
  const size = logoSizeOf(R);
  const mark = size === 'medium' ? '' : ` data-logo-size="${size}"`;
  return `<div class="c mt4"><img src="${src}" alt="logo"${mark} style="${LOGO_SIZES[size].css};object-fit:contain;" /></div>`;
}
