import { notifyAll } from '@/server/desk/notify';
import { refuse } from '@/server/reply';

export async function POST(request: Request) {
  const key = process.env.JOB_KEY;
  if (!key || request.headers.get('x-job-key') !== key) return refuse(401, 'not the scheduler');
  return Response.json({ told: await notifyAll() });
}
