// The logo's two blades, drawn as the edge between a colour panel and a photo.
// "side" is the slanted edge beside the text on wide screens; "under" is the
// lower edge of a photo on phones and in bands. Styles: site.css (.gt-blade).
const PATHS = {
  side: ["M0 0H72C57 27 51 62 54.5 100H0Z", "M0 0H72C54.5 26 48 61 51 100H0Z"],
  under: ["M0 100V76C38 84 74 58 100 0V100Z", "M0 100V84C40 92 76 68 100 0V100Z"],
};

export default function Blade({ edge = "side" }) {
  const [aqua, blue] = PATHS[edge];
  return (
    <svg className={`gt-blade gt-blade--${edge}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path className="gt-blade-aqua" d={aqua} />
      <path className="gt-blade-blue" d={blue} />
    </svg>
  );
}
