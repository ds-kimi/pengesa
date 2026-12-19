import { login, postAction } from './attacks/abuse.mjs';

// What a customer does. Every mode must let all of it through without an
// event: a guard that breaks the shop or cries wolf would not stay on.

const text = async (shop, path) => (await fetch(`${shop.url}${path}`)).text();

export const NORMAL = [
  async (shop) => (await text(shop, '/?q=lamp')).includes('Desk lamp'),
  async (shop) => (await text(shop, '/api/search?q=mug')).includes('Ceramic mug'),
  async (shop) => (await text(shop, '/api/export?rows=3')).includes('1002,Ceramic mug'),
  async (shop) => (await text(shop, '/api/download?file=invoice-1001.txt')).includes('Total'),
  async (shop) => {
    await postAction(shop, '/coupon', { code: 'WELCOME10' });
    return (await login(shop, 'sunshine')) && (await text(shop, '/api/cart')).includes('10');
  },
];
