import type { NormalizedRequest, Rule, RuleMatch } from '@pengesa/core';

/**
 * Names that attack tools put in `User-Agent` unless told otherwise. A tool
 * run with a browser's user agent is not seen here, and nothing follows from
 * a match beyond "this client announced itself as a scanner". HTTP clients
 * that are not attack tools (curl, python-requests, Go-http-client) and
 * internet-wide surveys (Censys, Shodan) are left out on purpose.
 */
const TOOLS =
  /\b(?:sqlmap|nikto|nuclei|wpscan|masscan|zgrab|dirbuster|gobuster|feroxbuster|wfuzz|fuzz faster u fool|acunetix|nessus|openvas|w3af|havij|whatweb|arachni|netsparker|commix|jaeles|joomscan|dalfox|nmap scripting engine|l9explore|metasploit)\b/i;

function check(request: NormalizedRequest): RuleMatch | undefined {
  const agent = request.headers.get('user-agent');
  const tool = agent === undefined ? null : TOOLS.exec(agent);
  if (!tool || agent === undefined) return undefined;
  return {
    reason: `user agent of ${tool[0].toLowerCase()}`,
    source: 'header',
    key: 'user-agent',
    value: agent,
  };
}

export const scannerAgent: Rule = {
  id: 'probe.scanner-agent',
  level: 'preview',
  phase: 'request',
  description: 'The default user agent of an attack tool.',
  check,
};
