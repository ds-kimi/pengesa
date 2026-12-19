import { VERSION } from '@pengesa/core';

export const HELP: string = `pengesa ${VERSION}

Usage: pengesa <command> [options]

Commands:
  init       Set pengesa up in this app, in monitor mode
  doctor     Check versions, hooks and settings of this app
  replay     Replay recorded requests and show what would be blocked
  help       Show this help, or the help of a command: pengesa help init
  version    Print the version

Run pengesa <command> --help for its options.
`;
