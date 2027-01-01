const COLORS = [
  ["#17324d", "#f2b84b"],
  ["#4a1f2b", "#e98a6d"],
  ["#1f3b2d", "#e8e2c8"],
  ["#2b2540", "#8fd3d1"],
  ["#3d2b1a", "#e0633a"],
  ["#11343a", "#f0ede4"],
  ["#4b2f4f", "#f4c95d"],
  ["#22382a", "#79c27d"],
];

/** Drawn covers, because the simulator doesn't load pictures from the internet. */
export function coverOf(index) {
  const [ground, shape] = COLORS[index % COLORS.length];
  const shapes = [
    `<circle cx="200" cy="215" r="118"/>`,
    `<path d="M0 260 130 90l110 150 60-70 100 90v140H0z"/>`,
    `<path d="M60 60h85v280H60zM175 130h85v210h-85zM290 200h55v140h-55z"/>`,
    `<path d="M200 50a150 150 0 0 1 0 300zM170 350a150 150 0 0 1 0-300z"/>`,
    `<path d="M0 0h400L0 400z"/>`,
    `<path d="M40 120q80-70 160 0t160 0v45q-80 70-160 0t-160 0zm0 120q80-70 160 0t160 0v45q-80 70-160 0t-160 0z"/>`,
    `<path d="M200 40 345 125v150L200 360 55 275V125z"/>`,
    `<path d="M80 80h110v110H80zM210 210h110v110H210z"/>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><path fill="${ground}" d="M0 0h400v400H0z"/><g fill="${shape}">${shapes[index % shapes.length]}</g></svg>`;
}
