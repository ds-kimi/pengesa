export type Value = string | boolean | string[];

export interface Matter {
  fields: Record<string, Value>;
  body: string;
  problems: string[];
}

function unquote(text: string): string {
  const quoted = text.trim().match(/^(["'])(.*)\1$/);
  return quoted ? (quoted[2] ?? '') : text.trim();
}

function readValue(text: string): Value {
  if (text === 'true' || text === 'false') return text === 'true';
  const list = text.match(/^\[(.*)\]$/);
  if (!list) return unquote(text);
  return (list[1] ?? '').split(',').map(unquote).filter(Boolean);
}

/**
 * The lines between `---`, one `name: value` each. A small part of YAML on purpose: what it
 * does not know is a problem that is named, never a guess.
 */
export function readMatter(source: string): Matter {
  const [all = '', inside = ''] = source.match(/^---\n([\s\S]*?)\n---\n/) ?? [];
  if (!all)
    return {
      fields: {},
      body: source,
      problems: ['1: has to start with its fields, between two lines of ---'],
    };
  const fields: Record<string, Value> = {};
  const problems: string[] = [];
  inside.split('\n').forEach((line, at) => {
    const [, name, value = ''] = line.match(/^([a-z]+):\s*(.*?)\s*$/) ?? [];
    if (!name || !value)
      problems.push(`${at + 2}: "${line}" is not a field with its value on one line`);
    else if (Object.hasOwn(fields, name)) problems.push(`${at + 2}: ${name} is there twice`);
    else fields[name] = readValue(value);
  });
  const body = '\n'.repeat(all.split('\n').length - 1) + source.slice(all.length);
  return { fields, body, problems };
}
