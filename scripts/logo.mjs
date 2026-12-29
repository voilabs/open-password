// The Open Password mark: a disc cut by a diagonal keyhole. Every icon is drawn from this path.
export const LOGO_VIEWBOX = 1254;
export const LOGO_COLOR = '#6033E4';
const PATH = 'M860 49 308 598 568 857.5 286 1139.5A627 627 0 0 1 0 627 627 627 0 0 1 860 49Z'
  + 'M933.5 88 636 386 910 660 372 1194A627 627 0 0 0 1254 627 627 627 0 0 0 933.5 88Z';

/** The bare mark, transparent around and between its halves. */
export const logoSvg = (color = LOGO_COLOR) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOGO_VIEWBOX} ${LOGO_VIEWBOX}"><path fill="${color}" d="${PATH}"/></svg>`;

/** The mark centred on a 512 canvas with the given diameter, over an optional background shape. */
export const placedSvg = ({ diameter = 412, background = '', color = LOGO_COLOR, viewBox = '0 0 512 512' } = {}) => {
  const at = (512 - diameter) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${background}`
    + `<path fill="${color}" transform="translate(${at} ${at}) scale(${diameter / LOGO_VIEWBOX})" d="${PATH}"/></svg>`;
};
