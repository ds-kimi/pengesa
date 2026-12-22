export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const service = process.env.MAIL_URL;
  if (!service) return;
  await fetch(service, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ to, subject, text }),
  });
}
