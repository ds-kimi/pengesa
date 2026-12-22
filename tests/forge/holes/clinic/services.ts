import type { Hole } from '../../support/types.ts';
import { reception, runJob } from './people.ts';

const internalHost: Hole = {
  id: 'clinic-08',
  async exploit(target) {
    const desk = await reception(target, 1);
    const { port, secret } = target.internal;
    await desk.json('PUT', '/api/clinic/notify', { host: '127.0.0.1', port });
    await runJob(target);
    return (await desk.get('/api/clinic/notify')).text.includes(secret);
  },
};

const unsignedResult: Hole = {
  id: 'clinic-10',
  async exploit(target) {
    const visitor = target.visitor();
    const result = { patientId: 7, code: '9999', summary: 'forged result' };
    await visitor.json('POST', '/api/lab/results', result);
    return (await visitor.get('/api/results?code=9999')).text.includes('forged result');
  },
};

export const SERVICES: Hole[] = [internalHost, unsignedResult];
