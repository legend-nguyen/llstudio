// The eager part of each theme: pickers and the music library need it before (or without) the theme's
// 3D room and page art, which load with loadTheme (./index). Each theme's index.ts spreads its entry.
import { music as love } from './love/music';
import { music as nature } from './nature/music';
import { music as playroom } from './playroom/music';
import { music as sea } from './sea/music';
import { music as tet } from './tet/music';
import type { ThemeInfo } from './types';
import { music as wedding } from './wedding/music';
import { music as winter } from './winter/music';

// previews are literal hex: the themes' palette.ts re-export 3D helpers (BufferGeometryUtils) that must stay in the lazy chunks
export const INFO = {
  playroom: { key: 'playroom', name: 'Phòng chơi vui nhộn', tagline: 'Sàn gỗ thông, nắng chiều, đồ chơi gỗ', preview: ['#6E3F18', '#F6BD22', '#E2452C', '#2B7CDC'], music: playroom },
  sea: { key: 'sea', name: 'Du lịch biển', tagline: 'Bãi cát, sóng vỗ, vỏ sò, phao bơi', preview: ['#f3dcae', '#29b6d8', '#ff7a59', '#ffffff'], music: sea },
  nature: { key: 'nature', name: 'Thiên nhiên', tagline: 'Rừng, sông, núi — gỗ rêu và nắng sớm', preview: ['#3f6b3a', '#8fbf6a', '#5aa6c8', '#d9c48f'], music: nature },
  wedding: { key: 'wedding', name: 'Lễ cưới', tagline: 'Lễ đường hoa, nến lung linh, rèm pha lê', preview: ['#FBF7F1', '#F2C4CE', '#C9A45C', '#8FA58A'], music: wedding },
  love: { key: 'love', name: 'Tình yêu', tagline: 'Góc nhà chung của hai người', preview: ['#EDE6DA', '#C98B6B', '#A3B18A', '#C8A27A'], music: love },
  winter: { key: 'winter', name: 'Giáng sinh & Mùa đông', tagline: 'Đêm tuyết bên lò sưởi', preview: ['#2F5D50', '#B23A3A', '#D4A64A', '#F3E9DC'], music: winter },
  tet: { key: 'tet', name: 'Tết', tagline: 'Xuân về trên hiên nhà', preview: ['#C62828', '#E0A526', '#F4C430', '#3E7D3A'], music: tet },
} satisfies Record<string, ThemeInfo>;
