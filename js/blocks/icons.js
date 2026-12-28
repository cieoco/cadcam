/** 線條圖示：24 格、單線、跟著文字顏色。純字串，不碰 DOM。 */
const P = {
  myRobot: 'M5 9h14v8H5zM8 17v3M16 17v3M12 9V5M9 5h6M9 13h.01M15 13h.01', ballCar: 'M3 9h13l4 4v3H3zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 9a3 3 0 0 1 6 0',
  organizer: 'M3 6h18v12H3zM9 6v12M15 6v12', stack: 'M4 5h16v6H4zM4 13h16v6H4z', cabinet: 'M4 4h16v16H4zM4 12h16M10 8h4M10 16h4', rack: 'M4 4v16M4 8h16M4 16h16', napkin: 'M5 5v14h14V5M9 9v10M15 9v10', tote: 'M4 10h16v9H4zM8 10V6h8v4', bin: 'M4 19V9l16-4v14z',
  bar: 'M6 15a3 3 0 0 1 0-6h12a3 3 0 0 1 0 6zM7 12h.01M12 12h.01M17 12h.01', plate: 'M4 5h16v14H4zM8 9h.01M12 9h.01M16 9h.01M8 15h.01M12 15h.01M16 15h.01', lshape: 'M5 4h5v10h9v6H5z', arms: 'M12 13 5 5M12 13l7-8M12 13v7M12 15a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  pin: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 3v3M12 18v3M3 12h3M18 12h3', motor: 'M4 8h10v8H4zM14 11h6v2h-6M7 8V5h4v3', servo: 'M5 9h14v10H5zM3 12h2M19 12h2M12 9V6M7 5h10', syringe: 'M7 9h10v6H7zM3 12h4M17 10l4 2-4 2M3 9v6', linear: 'M3 9h11v6H3zM14 12h7M18 9l3 3-3 3',
  gearPair: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M8 5v3M8 16v3M1 12h3M18 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6M18 5v3M18 14v3M12 12h3', rackPinion: 'M3 19h18v-4h-3v2h-3v-2h-3v2H9v-2H6v2H3zM12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8', chain: 'M6 8a4 4 0 0 0 0 8h12a4 4 0 0 0 0-8zM6 12h.01M18 12h.01', wheel: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6', disk: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 12h.01M12 7h.01M12 17h.01',
  anchor: 'M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 13v5M6 18h12M7 21l2-3M12 21l2-3', rail: 'M3 8h18M3 16h18M9 6h6v12H9z', module: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', load: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  play: 'M8 5v14l11-7z', stop: 'M7 7h10v10H7z', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3'
};
export const icon = (id, size = 22) => P[id] ? `<svg class="ui-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${P[id]}"/></svg>` : '';
