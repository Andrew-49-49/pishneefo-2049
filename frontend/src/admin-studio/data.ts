/** View models for Admin Studio. All data comes from the backend; amounts are VND. */
export type OrderStatus = 'Pending' | 'Assembling' | 'Shipped' | 'Completed' | 'Cancelled';
export const ORDER_STATUSES: OrderStatus[] = ['Pending', 'Assembling', 'Shipped', 'Completed', 'Cancelled'];
export const CATEGORIES = ['Tropical', 'Shells', 'Waves', 'Sea Life', 'Anklets', 'Letters', 'Symbols'] as const;
export const FINISHES = ['Gold', 'Silver', 'Mixed Metal'] as const;
export const BADGES = ['', 'New', 'Best seller'] as const;

export interface StudioProduct {
  id: string; sku: string; name: string; category: string; finish: string;
  price: number; stock: number; badge: string; image: string; active: boolean;
}
export interface BlueprintLink { pos: number; charm: string; img: string }
export type OrderItem =
  | { type: 'custom'; name: string; finish: string; qty: number; sizeLinks: number; price: number; links: BlueprintLink[] }
  | { type: 'charm'; name: string; qty: number; price: number; img: string };
export interface StudioOrder {
  id: string; code: string; date: string; customer: string; location: string; phone: string; address: string;
  status: OrderStatus; paid: boolean; tracking: string; total: number; items: OrderItem[];
}

const u = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&q=80&w=300`;
export const PRESET_IMAGES = [
  u('photo-1599643478518-a784e5dc4c8f'), u('photo-1611591475285-a30ae242c222'),
  u('photo-1515562141207-7a88fb7ce338'), u('photo-1535632787350-4e68ef0ac584'),
];
