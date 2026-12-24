export type OrderStatus = 'Pending' | 'Assembling' | 'Shipped' | 'Completed';
export const ORDER_STATUSES: OrderStatus[] = ['Pending', 'Assembling', 'Shipped', 'Completed'];
export const CATEGORIES = ['Summer', 'Shells', 'Waves', 'Ocean', 'Letters', 'Symbols'] as const;
export const FINISHES = ['Gold', 'Silver', 'Mixed metal'] as const;
export const BADGES = ['', 'New', 'Best seller'] as const;

export interface StudioProduct {
  id: string; sku: string; name: string; category: string; finish: string;
  priceUSD: number; stock: number; badge: string; image: string;
}
export interface BlueprintLink { pos: number; charm: string; img: string }
export type OrderItem =
  | { type: 'custom'; name: string; finish: string; finishClass: string; sizeLinks: number; priceUSD: number; links: BlueprintLink[] }
  | { type: 'charm'; name: string; qty: number; priceUSD: number; img: string };
export interface StudioOrder {
  id: string; date: string; customer: string; location: string; phone: string; address: string;
  status: OrderStatus; tracking: string; totalUSD: number; items: OrderItem[];
}

const u = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&q=80&w=300`;
export const PRESET_IMAGES = [
  u('photo-1599643478518-a784e5dc4c8f'), u('photo-1611591475285-a30ae242c222'),
  u('photo-1515562141207-7a88fb7ce338'), u('photo-1535632787350-4e68ef0ac584'),
];
const [I0, I1, I2, I3] = PRESET_IMAGES;

export const SEED_PRODUCTS: StudioProduct[] = [
  { id: 'p-1', sku: 'PF-014', name: 'Beach Memory Italian Charm', category: 'Summer', finish: 'Gold', priceUSD: 6.12, stock: 34, badge: 'Best seller', image: I0 },
  { id: 'p-2', sku: 'PF-019', name: 'Sunshine Italian Charm', category: 'Summer', finish: 'Gold', priceUSD: 5.73, stock: 18, badge: 'New', image: I1 },
  { id: 'p-3', sku: 'PF-016', name: 'Seashell Italian Charm', category: 'Shells', finish: 'Silver', priceUSD: 5.35, stock: 26, badge: '', image: I2 },
  { id: 'p-4', sku: 'PF-015', name: 'Ocean Wave Italian Charm', category: 'Waves', finish: 'Silver', priceUSD: 6.12, stock: 9, badge: '', image: I3 },
  { id: 'p-5', sku: 'PF-022', name: 'Heart Italian Charm', category: 'Symbols', finish: 'Silver', priceUSD: 4.96, stock: 42, badge: '', image: I2 },
  { id: 'p-6', sku: 'PF-001', name: 'Lucky Italian Charm', category: 'Symbols', finish: 'Mixed metal', priceUSD: 5.73, stock: 5, badge: '', image: I1 },
  { id: 'p-7', sku: 'PF-024', name: 'Coral Italian Charm', category: 'Ocean', finish: 'Gold', priceUSD: 6.5, stock: 14, badge: '', image: I0 },
  { id: 'p-8', sku: 'PF-027', name: 'Anchor Italian Charm', category: 'Ocean', finish: 'Silver', priceUSD: 5.73, stock: 21, badge: '', image: I3 },
];

export const SEED_ORDERS: StudioOrder[] = [
  { id: 'PF-20491', date: '23 Dec 2026 · 14:12', customer: 'Noy Vilayphone', location: 'Vientiane, Laos', phone: '+856 20 55xx xxxx', address: 'Chanthabouly District, Vientiane Capital', status: 'Pending', tracking: '', totalUSD: 32.21,
    items: [{ type: 'custom', name: 'Custom 9mm Bracelet', finish: 'Sun Gold', finishClass: 'gold', sizeLinks: 18, priceUSD: 32.21, links: [
      { pos: 4, charm: 'Seashell Italian Charm', img: I2 }, { pos: 8, charm: 'Sunshine Italian Charm', img: I1 }, { pos: 12, charm: 'Ocean Wave Italian Charm', img: I3 }] }] },
  { id: 'PF-20490', date: '23 Dec 2026 · 11:40', customer: 'Pimchanok S.', location: 'Bangkok, Thailand', phone: '+66 89 xxx xxxx', address: 'Ari, Phaya Thai, Bangkok 10400', status: 'Pending', tracking: '', totalUSD: 17.2,
    items: [
      { type: 'charm', name: 'Beach Memory Italian Charm', qty: 1, priceUSD: 6.12, img: I0 },
      { type: 'charm', name: 'Sunshine Italian Charm', qty: 1, priceUSD: 5.73, img: I1 },
      { type: 'charm', name: 'Seashell Italian Charm', qty: 1, priceUSD: 5.35, img: I2 }] },
  { id: 'PF-20489', date: '22 Dec 2026 · 20:05', customer: 'Minh Anh Tran', location: 'Ho Chi Minh City, Vietnam', phone: '+84 90 xxx xxxx', address: 'District 3, Ho Chi Minh City', status: 'Assembling', tracking: '', totalUSD: 26.86,
    items: [{ type: 'custom', name: 'Custom 9mm Bracelet', finish: 'Sea Silver', finishClass: 'silver', sizeLinks: 16, priceUSD: 26.86, links: [
      { pos: 6, charm: 'Heart Italian Charm', img: I2 }, { pos: 10, charm: 'Lucky Italian Charm', img: I1 }] }] },
  { id: 'PF-20488', date: '22 Dec 2026 · 15:22', customer: 'Khamla P.', location: 'Luang Prabang, Laos', phone: '+856 20 99xx xxxx', address: 'Sisavangvong Rd, Luang Prabang', status: 'Shipped', tracking: 'HAL-884120LA', totalUSD: 37.94,
    items: [{ type: 'custom', name: 'Custom 9mm Bracelet', finish: 'Shell Rose', finishClass: 'rose', sizeLinks: 18, priceUSD: 37.94, links: [
      { pos: 5, charm: 'Beach Memory Italian Charm', img: I0 }, { pos: 8, charm: 'Coral Italian Charm', img: I0 },
      { pos: 11, charm: 'Anchor Italian Charm', img: I3 }, { pos: 14, charm: 'Sunshine Italian Charm', img: I1 }] }] },
  { id: 'PF-20487', date: '21 Dec 2026 · 18:10', customer: 'Nattapong K.', location: 'Chiang Mai, Thailand', phone: '+66 81 xxx xxxx', address: 'Nimmanhaemin, Mueang Chiang Mai', status: 'Completed', tracking: 'TH-90211455', totalUSD: 22.92,
    items: [
      { type: 'charm', name: 'Ocean Wave Italian Charm', qty: 2, priceUSD: 12.24, img: I3 },
      { type: 'charm', name: 'Seashell Italian Charm', qty: 2, priceUSD: 10.7, img: I2 }] },
];
