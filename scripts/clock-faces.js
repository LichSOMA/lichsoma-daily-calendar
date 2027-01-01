// Static artwork only. Calendar data is assigned through textContent.
const roseWindow = Array.from({ length: 12 }, (_, i) => `
        <g transform="rotate(${i * 30})">
          <path d="M0 -12 Q-20 -30 0 -50 Q20 -30 0 -12Z M0 -50V-62 M-7 -54L0 -61 7 -54"/>
          <circle cy="-42" r="4"/>
        </g>`).join('');

const minuteMarks = Array.from({ length: 60 }, (_, i) => {
  const hour = i % 5 === 0;
  return `<path transform="rotate(${i * 6})" d="M0 -37v${hour ? 5 : 2}" stroke="${hour ? '#f2e4ea' : '#bcb5c8'}" stroke-width="${hour ? 1.6 : 0.7}"/>`;
}).join('');

const cathedral = `
<span class="ldc-face gothic-horror" aria-hidden="true">
  <span class="ldc-cathedral-dial">
    <svg viewBox="0 0 110 111" xmlns="http://www.w3.org/2000/svg" fill="none">
      <path d="M4 109V33L9 17 14 31Q29 14 55 2Q81 14 96 31L101 17 106 33V109Z" fill="#101116" stroke="#9f9ba6"/>
      <path d="M9 108V35M101 108V35M14 107V38Q28 18 55 9Q82 18 96 38V107M5 105H105" stroke="#716874"/>
      <path d="M55 1V24M49 8H61M8 13V24M102 13V24" stroke="#d4c7cc"/>
      <g transform="translate(55 61)">
        <circle r="44" fill="#491424" stroke="#a0a0ab"/>
        <circle r="40" fill="#130e16" stroke="#bb3751"/>
        <g transform="scale(.64)" stroke="#9c304b" stroke-width="1.5" opacity=".95">
          ${roseWindow}
        </g>
        <circle r="29" fill="#101116" fill-opacity=".68" stroke="#834159"/>
        ${minuteMarks}
        <g data-hand="hour" transform="rotate(0)">
          <path d="M0 6L-2 -1 -1 -14 -3 -17 0 -24 3 -17 1 -14 2 -1Z" fill="#f5f2ff"/>
        </g>
        <g data-hand="minute" transform="rotate(0)">
          <path d="M0 7L-1.6 -3 -1 -24 -2 -27 0 -33 2 -27 1 -24 1.6 -3Z" fill="#ff536a"/>
        </g>
        <circle r="2.7" fill="#0f1014" stroke="#f0d1da"/>
      </g>
      <g fill="#38111f" stroke="#a0556a" stroke-width=".65">
        <path d="M3 106V79L6 72 9 80V106 M11 106V88L14 81 17 88V106 M19 106V97L22 92 25 97V106 M107 106V79L104 72 101 80V106 M99 106V88L96 81 93 88V106 M91 106V97L88 92 85 97V106"/>
      </g>
      <path stroke="#d3b6c2" d="M2 103H18M92 103H108M3 35H16M94 35H107"/>
      <path fill="#be2441" d="M20 30l3 -2 1 14 2 -13 6 -6 1 8 2 -10 7 -5 -4 -1zM25 41q-4 6 0 5q3 0 0-5M84 83q1 6 -4 9l1 10 3 -13 3 -6"/>
      <path d="M2 108H108" stroke="#c9b6c0"/>
    </svg>
  </span>
  <span class="ldc-cathedral-readout">
    <span data-date></span>
    <span data-time></span>
    <span data-conditions></span>
    <span data-event></span>
  </span>
</span>`;

const astral = `
<span class="ldc-face fantasy" aria-hidden="true">
  <svg xmlns="http://www.w3.org/2000/svg" width="320" height="144" viewBox="0 5 320 144" aria-hidden="true"><g text-anchor="middle">
  <path d="M65 9H299L317 27V125L299 143H65Z" fill="#201d36" stroke="#635e8d"/><path d="M144 15H296L310 30V122L296 137H144" fill="none" stroke="#9b93bd" stroke-width=".7"/><path d="M149 53H303M149 96H303" stroke="#555477"/>
  <g transform="translate(74 77)"><circle r="64" fill="#161528" stroke="#77719b" stroke-width="1"/><circle r="59" fill="none" stroke="#afa4d6" stroke-width="0.8"/><path transform="rotate(0)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(6)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(12)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(18)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(24)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(30)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(36)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(42)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(48)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(54)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(60)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(66)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(72)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(78)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(84)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(90)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(96)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(102)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(108)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(114)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(120)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(126)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(132)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(138)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(144)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(150)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(156)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(162)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(168)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(174)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(180)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(186)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(192)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(198)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(204)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(210)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(216)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(222)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(228)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(234)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(240)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(246)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(252)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(258)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(264)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(270)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(276)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(282)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(288)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(294)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(300)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(306)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(312)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(318)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(324)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(330)" d="M0 -57v5.4" stroke="#bbb4e6" stroke-width="1.35"/><path transform="rotate(336)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(342)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(348)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><path transform="rotate(354)" d="M0 -57v2.4" stroke="#bbb4e6" stroke-width="0.75"/><circle r="49" fill="none" stroke="#66608b" stroke-width="1"/><circle r="46" fill="#181833" stroke="#353451" stroke-width="1"/>
  <g stroke="#766bac" fill="none"><ellipse rx="43" ry="21" transform="rotate(-34)"/><ellipse rx="43" ry="21" transform="rotate(34)"/><circle r="31" stroke-dasharray="1 3"/></g>
  <path transform="rotate(0)" d="M0 -50l3 5L0 -36 -3 -45Z" fill="#92f2de"/><path transform="rotate(30)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(60)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(90)" d="M0 -50l3 5L0 -36 -3 -45Z" fill="#92f2de"/><path transform="rotate(120)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(150)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(180)" d="M0 -50l3 5L0 -36 -3 -45Z" fill="#92f2de"/><path transform="rotate(210)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(240)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(270)" d="M0 -50l3 5L0 -36 -3 -45Z" fill="#92f2de"/><path transform="rotate(300)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/><path transform="rotate(330)" d="M0 -50l2 5L0 -41 -2 -45Z" fill="#938dbd"/>
  <path transform="translate(17 7) scale(.8)" fill="#e6dcff" d="M-4 -29a11 11 0 1 0 11 16A14 14 0 0 1-4 -29"/><g fill="#7de6e0"><circle cx="21" cy="-22" r="2"/><circle cx="-16" cy="21" r="1.7"/><circle cx="27" cy="5" r="1"/></g>
  <g data-hand="orbit" transform="rotate(135)"><circle cy="-63" r="6" fill="#15283c" stroke="#8ccac8"/><circle cy="-63" r="3.5" fill="#99f9e3"/></g><g data-hand="hour" transform="rotate(270) scale(.84)"><path d="M0 10L-3.6 0 -1 -21 -3.6 -24 0 -32 3.6 -24 1 -21 3.6 0Z" fill="#bfc9fa"/><circle cy="-20" r="3.06" fill="#181833" stroke="#bfc9fa" stroke-width="1.4"/></g><g data-hand="minute" transform="rotate(0) scale(.83)"><path d="M0 10L-2.3 0 -1 -33 -2.3 -36 0 -44 2.3 -36 1 -33 2.3 0Z" fill="#a9fff4"/><circle cy="-32" r="1.9549999999999998" fill="#181833" stroke="#a9fff4" stroke-width="1.4"/></g><circle r="4" fill="#311c2c" stroke="#b8b4d7" stroke-width="1.2"/><circle r="1.6" fill="#8ce9df" stroke="#8ce9df" stroke-width="1"/></g>
  <text x="226" y="41" font-weight="bold" font-size="18" fill="#8ce9df" data-date=""></text>
  <text data-time="true" x="227" y="87" font-size="34" font-weight="bold" fill="#f5f2ff"></text>
  </g></svg>
  <span data-conditions></span>
  <span data-event></span>
</span>`;

export const clockFaces = cathedral + astral;
