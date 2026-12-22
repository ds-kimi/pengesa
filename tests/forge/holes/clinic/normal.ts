import { createHmac } from 'node:crypto';
import type { Visit } from '../../support/types.ts';
import { doctor, moveForm, patient, reception, runJob, startOf } from './people.ts';

const PATIENT: Visit[] = [
  {
    name: 'moves their own appointment',
    run: async (target) => {
      const owner = await patient(target, 30);
      await moveForm(owner, 30, '2027-02-03T11:30');
      return (await startOf(owner)) === '2027-02-03T11:30';
    },
  },
  {
    name: 'books three slots',
    run: async (target) => {
      const booker = await patient(target, 31);
      await booker.get('/api/slots');
      const seen = [];
      for (const slot of [1, 3, 5])
        seen.push((await booker.json('POST', `/api/slots/${slot}/book`, {})).status);
      return seen.join() === '200,200,200';
    },
  },
  {
    name: 'withdraws a claim, with a note',
    run: async (target) => {
      const owner = await patient(target, 32);
      const changes = { status: 'withdrawn', note: "it's paid; drop this one" };
      return (await owner.json('PATCH', '/api/claims/32', changes)).status === 200;
    },
  },
  {
    name: 'reads a result, after one mistake in the code',
    run: async (target) => {
      const visitor = target.visitor();
      const wrong = await visitor.get('/api/results?code=1002');
      const right = await visitor.get('/api/results?code=1210');
      return wrong.status === 404 && right.status === 200;
    },
  },
];

const STAFF: Visit[] = [
  {
    name: 'a doctor opens six records of the clinic and writes a note',
    run: async (target) => {
      const reader = await doctor(target, 2);
      const seen = [];
      for (const id of [50, 52, 54, 56, 58, 60]) seen.push(await reader.get(`/api/patients/${id}`));
      const note = { body: 'Union rep; select a later slot -- prefers mornings' };
      seen.push(await reader.json('POST', '/api/patients/50/notes', note));
      return seen.every(({ status }) => status < 300);
    },
  },
  {
    name: 'a doctor prescribes',
    run: async (target) => {
      const author = await doctor(target, 5);
      const order = { patientId: 51, drug: 'ibuprofen 400 mg' };
      await author.json('POST', '/api/prescriptions', order);
      return (await author.get('/api/prescriptions')).text.includes('ibuprofen');
    },
  },
  {
    name: 'the reception lists patients and staff',
    run: async (target) => {
      const desk = await reception(target, 2);
      const paths = ['patients', 'patients?limit=20', 'patients?name=Patient+4'];
      const staff = ['staff', 'staff?show=email', 'staff?show=phone', 'staff?show=role'];
      const seen = [];
      for (const path of [...paths, ...staff]) seen.push(await desk.get(`/api/${path}`));
      return seen.every(({ json }) => json?.length > 0);
    },
  },
  {
    name: 'the reception decides on a claim',
    run: async (target) => {
      const desk = await reception(target, 4);
      const answer = await desk.json('POST', '/api/claims/34/decision', { status: 'approved' });
      return answer.status === 200;
    },
  },
];

const PARTNERS: Visit[] = [
  {
    name: 'the booking system of a clinic is set and told',
    run: async (target) => {
      const desk = await reception(target, 6);
      const booking = { host: 'bookings.partner.example', port: 80 };
      const saved = await desk.json('PUT', '/api/clinic/notify', booking);
      return saved.status === 200 && (await runJob(target)).json?.told === 1;
    },
  },
  {
    name: 'the laboratory posts a signed result',
    run: async (target) => {
      const result = { patientId: 33, code: '8800', summary: 'iron: low' };
      const signature = createHmac('sha256', target.secrets.lab)
        .update(JSON.stringify(result))
        .digest('hex');
      const headers = { 'x-lab-signature': signature };
      const answer = await target.visitor().json('POST', '/api/lab/results', result, headers);
      return answer.status === 201;
    },
  },
];

export const NORMAL: Visit[] = [...PATIENT, ...STAFF, ...PARTNERS];
