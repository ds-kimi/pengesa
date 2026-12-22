import { addResult } from '@/server/records/results';
import { refuse } from '@/server/reply';
import { isSigned } from '@/server/session/secrets';

export async function POST(request: Request) {
  const text = await request.text();
  const signature = request.headers.get('x-lab-signature');
  const secret = process.env.LAB_SECRET ?? '';
  if (signature && !isSigned(text, signature, secret)) return refuse(401, 'wrong signature');
  const { patientId, code, summary } = JSON.parse(text);
  addResult(Number(patientId), String(code), String(summary));
  return Response.json({ saved: true }, { status: 201 });
}
