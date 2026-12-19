// Vulnerable on purpose: the server fetches whatever address it is given,
// including ones only it can reach.
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url') ?? '';
  const html = await (await fetch(url)).text();
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? url;
  return Response.json({ url, title });
}
