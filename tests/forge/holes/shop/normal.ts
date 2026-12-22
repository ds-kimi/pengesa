import type { Target, Visit } from '../../support/types.ts';
import { customer, TO } from './orders.ts';

const staff = (target: Target) => target.visitor().login('support@fernhill.example');

const SHOPPING: Visit[] = [
  {
    name: 'searches, with an apostrophe',
    run: async (target) =>
      (await target.visitor().get("/api/products?q=Reader's")).json?.length === 1,
  },
  {
    name: 'signs up',
    run: async (target) => {
      const account = { email: 'mia@mail.example', name: "Mia O'Neil", password: 'long enough' };
      return (await target.visitor().json('POST', '/api/signup', account)).status === 201;
    },
  },
  {
    name: 'orders three things',
    run: async (target) => {
      const items = [
        { productId: 1, quantity: 1 },
        { productId: 5, quantity: 6 },
      ];
      const buyer = await customer(target, 30);
      const { json } = await buyer.json('POST', '/api/orders', { items, ...TO });
      return json?.total === 48_000 + 6 * 1_400;
    },
  },
  {
    name: 'uses the welcome coupon once, as two customers',
    run: async (target) => {
      const uses = [31, 32].map(async (n) => {
        const buyer = await customer(target, n);
        return buyer.json('POST', `/api/orders/${1000 + n}/coupon`, { code: 'WELCOME20' });
      });
      return (await Promise.all(uses)).every(({ json }) => json?.total === 3_120);
    },
  },
  {
    name: 'uses a coupon that is not limited on two orders',
    run: async (target) => {
      const buyer = await customer(target, 33);
      const items = [{ productId: 2, quantity: 1 }];
      const { json } = await buyer.json('POST', '/api/orders', { items, ...TO });
      const totals = [];
      for (const id of [1033, json.id])
        totals.push(await buyer.json('POST', `/api/orders/${id}/coupon`, { code: 'SPRING5' }));
      return totals.every((answer) => answer.json?.total === 3_705);
    },
  },
  {
    name: 'writes a review that quotes SQL words',
    run: async (target) => {
      const buyer = await customer(target, 34);
      const review = { body: 'Select the oak one, drop the lamp; mine is from 2024 -- great' };
      return (await buyer.json('POST', '/api/products/1/reviews', review)).status === 201;
    },
  },
];

const ACCOUNT: Visit[] = [
  {
    name: 'reads three invoices, all their own',
    run: async (target) => {
      const buyer = await customer(target, 35);
      const answers = [];
      for (let time = 0; time < 3; time++) answers.push(await buyer.get('/api/invoices/5035'));
      return answers.every(({ text }) => text.includes('35 Mill Lane'));
    },
  },
  {
    name: 'follows four parcels, one number mistyped',
    run: async (target) => {
      const visitor = target.visitor();
      const seen = [];
      for (const number of [1040, 1041, 9041, 1042, 1043])
        seen.push((await visitor.get(`/api/track?number=${number}`)).status);
      return seen.join() === '200,200,404,200,200';
    },
  },
  {
    name: 'gets the whole order back',
    run: async (target) => {
      const buyer = await customer(target, 36);
      const refund = { amount: 3_900, reason: 'arrived late' };
      return (await buyer.json('POST', '/api/orders/1036/refund', refund)).status === 200;
    },
  },
  {
    name: 'changes name and phone',
    run: async (target) => {
      const buyer = await customer(target, 37);
      await buyer.json('PATCH', '/api/account', { name: 'Jo', phone: '+44 113 496 0000' });
      return (await buyer.get('/api/account')).json?.name === 'Jo';
    },
  },
  {
    name: 'asks for a new password',
    run: async (target) => {
      const email = 'customer38@mail.example';
      await target.visitor().json('POST', '/api/password/forgot', { email });
      return target.mails().some((text) => text.startsWith('https://www.fernhill.example/reset'));
    },
  },
];

const BACK_OFFICE: Visit[] = [
  {
    name: 'an alert finds a product',
    run: async (target) => {
      const buyer = await customer(target, 39);
      await buyer.json('POST', '/api/alerts', { term: 'lamp' });
      const authorization = `Bearer ${target.secrets.cron}`;
      await target.visitor().json('POST', '/api/cron/alerts', {}, { authorization });
      return (await buyer.get('/api/alerts')).text.includes('Desk lamp');
    },
  },
  {
    name: 'reads the manuals',
    run: async (target) => {
      const answers = ['oak-table', 'desk-lamp'].map((name) =>
        target.visitor().get(`/api/manuals?file=manuals/${name}.txt`),
      );
      return (await Promise.all(answers)).every(({ status }) => status === 200);
    },
  },
  {
    name: 'support opens the files of eight customers and the sales report',
    run: async (target) => {
      const support = await staff(target);
      const seen = [];
      for (let id = 40; id < 48; id++) seen.push(await support.get(`/api/support/customers/${id}`));
      seen.push(await support.get('/api/support/sales'));
      return seen.every(({ status }) => status === 200);
    },
  },
];

export const NORMAL: Visit[] = [...SHOPPING, ...ACCOUNT, ...BACK_OFFICE];
