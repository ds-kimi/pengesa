// 01-logo: every form in every colour, as SVG, PDF and PNG on a
// transparent ground.
import { COLOURWAYS } from '../logos/colours.mjs';
import { FORMS } from '../logos/forms.mjs';

const ONE_COLOUR = ['black', 'white', 'red'];

/** The mark and the name alone have one colour; the others can have two. */
export const LOGOS = {
  mark: ONE_COLOUR,
  wordmark: ONE_COLOUR,
  horizontal: Object.keys(COLOURWAYS),
  stacked: Object.keys(COLOURWAYS),
  slogan: Object.keys(COLOURWAYS),
};

const PNG_WIDTHS = [512, 1024, 2048, 4096];

function filesOf(form, colours) {
  const box = FORMS[form](COLOURWAYS[colours]);
  const name = `01-logo/${form}/pengesa-${form}-${colours}`;
  const logo = { draw: 'logo', form, colours, transparent: true };
  const heightAt = (width) => Math.round((width * box.height) / box.width);
  return [
    { ...logo, file: `${name}.svg`, width: box.width, height: box.height },
    { ...logo, file: `${name}.pdf`, width: 512, height: heightAt(512) },
    ...PNG_WIDTHS.map((width) => ({
      ...logo,
      file: `${name}-${width}.png`,
      width,
      height: heightAt(width),
    })),
  ];
}

export const LOGO_FORMATS = [
  ...Object.entries(LOGOS).flatMap(([form, list]) =>
    list.flatMap((colours) => filesOf(form, colours)),
  ),
  { file: '01-logo/clear-space.svg', draw: 'clearSpace' },
];
