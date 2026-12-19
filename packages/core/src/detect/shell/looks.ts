// Request-layer signatures for command injection. They only flag: the same
// text is harmless in a comment field and fatal in `exec`, and only the sink
// knows which. Each pattern is linear-time and fuzzed by the ReDoS test.

const COMMANDS =
  '(?:cat|ls|id|whoami|uname|pwd|wget|curl|nc|ncat|netcat|bash|sh|zsh|dash|python[23]?|perl|ruby|php|node|rm|ping|sleep|nslookup|dig|ifconfig|env|printenv|chmod|chown|base64|powershell|cmd)';

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  // Blanks only after the separator: a line break is a separator itself, and
  // `\s*` would make a run of line breaks quadratic.
  [
    new RegExp(`(?:;|\\||&&?|\\n)[ \\t]*${COMMANDS}(?:\\s|$|;|\\|)`, 'i'),
    'command after a separator',
  ],
  [new RegExp(`\\$\\(\\s*${COMMANDS}\\b`, 'i'), 'command substitution'],
  [new RegExp(`\`\\s*${COMMANDS}\\b[^\`]{0,200}\``, 'i'), 'backtick command substitution'],
  [/\$\{IFS\}|\$IFS\b/, 'IFS used as a separator'],
  [/\/dev\/(?:tcp|udp)\/[\w.-]+\/\d+/, 'reverse shell redirection'],
  [/\b(?:ba|z|da)?sh\s+-[ci]\b/, 'shell started with -c or -i'],
  [/(?:^|[\s;|&])\/(?:usr\/)?bin\/(?:ba|z|da)?sh\b/, 'path of a shell'],
  [/\|\s*(?:ba|z|da)?sh\b/, 'output piped into a shell'],
];

/**
 * Says whether a string looks like a command injection attempt, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeShellInjection(value: string): string | undefined {
  if (value.length < 4) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    if (pattern.test(value)) return reason;
  }
  return undefined;
}
