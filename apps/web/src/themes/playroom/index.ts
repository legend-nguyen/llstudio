// THEME "Phòng chơi vui nhộn" — honey-pine floor, afternoon sun through a window, wooden toys.
import type { Theme } from '../types';
import { INFO } from '../info';
import arts from './arts';
import backgrounds from './backgrounds';
import { defaultDoc } from './defaultDoc';
import { buildEnvironment } from './environment';
import { P, SWATCHES } from './palette';
import stickers from './stickers';
import toys, { defaultToys, randomSpot } from './toys';

const playroom: Theme = {
  ...INFO.playroom,
  palette: P, swatches: SWATCHES,
  ui: { accent: P.yellow, accentInk: P.ink, glass: 'rgba(255,245,224,.92)', ink: '#3a2210', bg: P.wood,
    mailbox: { paper: 'notebook', cardBg: ['#FFE98A', '#FFC9D9', '#BFE6F7', '#CDEFB8'], cardBorder: 'rgba(58,34,16,.08)', accent: P.red, nameFont: 'fun', bodyFont: 'hand', decoration: 'pin' } },
  camera: { overviewEl: 56, openEl: 70 },
  buildEnvironment, toys, defaultToys, randomSpot, backgrounds, arts, stickers, defaultDoc,
};
export default playroom;

