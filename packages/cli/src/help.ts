import { VERSION } from '@pengesa/core';

export const HELP: string = `pengesa ${VERSION}

Usage: pengesa <command> [options]

Commands:
  init       Set pengesa up in this app, in monitor mode
  doctor     Check versions, hooks and settings of this app
  replay     Replay recorded requests and show what would be blocked
  dashboard  Watch events live on a local page
  routes     List the routes the app served and the sinks they reach
  forge      Map the ways into this app, and prove the detectors written for it
  skills     Copy the skills for coding agents into this project
  report     Write a Markdown summary of a period
  ai         Optional model help: explain, triage, suggest, report
  help       Show this help, or the help of a command: pengesa help init
  version    Print the version

Run pengesa <command> --help for its options.
`;
