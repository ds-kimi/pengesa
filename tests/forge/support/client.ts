export interface Answer {
  status: number;
  text: string;
  // biome-ignore lint/suspicious/noExplicitAny: answers of the test apps, read by the tests only
  json: any;
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export interface Site {
  url: string;
  /** The public name of the app, which its proxy puts in `x-forwarded-host`. */
  host: string;
  loginPath: string;
  password: string;
}

/** One visitor behind the proxy of the app: an address, and a cookie. */
export class Client {
  #cookie = '';
  readonly #site: Site;
  readonly #ip: string;

  constructor(site: Site, ip: string) {
    this.#site = site;
    this.#ip = ip;
  }

  async send(method: string, path: string, init: RequestInit = {}): Promise<Answer> {
    const headers = new Headers({
      'x-forwarded-for': this.#ip,
      'x-forwarded-host': this.#site.host,
      'x-forwarded-proto': 'https',
      cookie: this.#cookie,
    });
    new Headers(init.headers).forEach((value, name) => {
      headers.set(name, value);
    });
    const response = await fetch(`${this.#site.url}${path}`, {
      redirect: 'manual',
      ...init,
      method,
      headers,
    });
    const set = response.headers.getSetCookie()[0];
    if (set) this.#cookie = set.split(';')[0] ?? '';
    const text = await response.text();
    return { status: response.status, text, json: parse(text) };
  }

  get(path: string): Promise<Answer> {
    return this.send('GET', path);
  }

  json(
    method: string,
    path: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answer> {
    return this.send(method, path, {
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...headers },
    });
  }

  /** Signs in, and stops the run when that fails: nothing after it would mean anything. */
  async login(email: string): Promise<this> {
    const { password, loginPath } = this.#site;
    const { status } = await this.json('POST', loginPath, { email, password });
    if (status !== 200) throw new Error(`${email} cannot sign in: ${status}`);
    return this;
  }
}
