import { VERSION } from '@pengesa/core';

const HELP = `pengesa ${VERSION}

Usage: pengesa <command>

Commands:
  help       Show this help
  version    Print the version
`;

export interface Io {
  out(text: string): void;
  err(text: string): void;
}

/** Runs the command line and returns the exit code. */
export async function run(argv: readonly string[], io: Io): Promise<number> {
  const command = argv[0] ?? 'help';
  switch (command) {
    case 'help':
    case '--help':
    case '-h':
      io.out(HELP);
      return 0;
    case 'version':
    case '--version':
    case '-v':
      io.out(`${VERSION}\n`);
      return 0;
    default:
      io.err(`Unknown command: ${command}\n\n${HELP}`);
      return 1;
  }
}
