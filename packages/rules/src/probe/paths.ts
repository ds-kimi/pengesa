import type { Rule } from '@pengesa/core';
import { pathProbe } from './path-rule.ts';

// The lists follow what scanners ask for most, as seen in public honeypot
// summaries and in the wordlists the tools ship with (SecLists
// `Discovery/Web-Content`, nuclei `http/exposures`). Entries that a headless
// CMS setup serves for real (`/wp-content/uploads/`, `/wp-json/`) are left out.

export const dotenv: Rule = pathProbe({
  id: 'probe.dotenv',
  description: 'A request for an environment file.',
  pattern: /(?:^|\/)\.env(?:[._-][\w.-]*)?~?$/,
});

export const vcs: Rule = pathProbe({
  id: 'probe.vcs',
  description: 'A request for version control metadata.',
  pattern:
    /(?:^|\/)\.(?:git(?:\/|$|ignore$|config$|modules$|-credentials$)|(?:svn|hg|bzr)(?:\/|$))/,
});

export const secrets: Rule = pathProbe({
  id: 'probe.secrets',
  description: 'A request for a credential, key, dump or editor file.',
  pattern:
    /(?:^|\/)(?:\.aws\/credentials|\.ssh\/[\w.-]+|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|\.npmrc|\.netrc|\.htpasswd|\.htaccess|\.ds_store|\.bash_history|\.kube\/config|\.docker\/config\.json|\.vscode\/sftp\.json|\.idea\/workspace\.xml|web\.config|server\.key|privkey\.pem|(?:backup|dump|database|db|data)\.(?:sql|sql\.gz|zip|tar\.gz|tgz)|[\w.-]+\.(?:php|ya?ml|json|js|conf|ini)\.(?:bak|old|orig|save|swp)|etc\/(?:passwd|shadow))$/,
});

export const cms: Rule = pathProbe({
  id: 'probe.cms',
  description: 'A request for the login, setup or API file of a PHP content system.',
  pattern:
    /(?:^|\/)(?:wp-login\.php|xmlrpc\.php|wp-config\.php|wp-admin\/(?:install|setup-config|admin-ajax)\.php|wp-includes\/wlwmanifest\.xml|administrator\/index\.php|sites\/default\/settings\.php|phpmyadmin(?:\/|$)|pma(?:\/|$)|adminer(?:-[\d.]+)?\.php|phpinfo\.php|info\.php)/,
});

// A shop sells an actuator too: the bare name counts where Spring puts it.
export const serverTools: Rule = pathProbe({
  id: 'probe.server-tools',
  description: 'A request for the admin, debug or shell endpoint of other server software.',
  pattern:
    /^\/server-(?:status|info)$|^\/(?:(?:api|app|admin|management)\/)?actuator$|(?:^|\/)(?:actuator\/(?:env|heapdump|gateway|mappings|configprops|loggers|jolokia)|manager\/html(?:\/|$)|jmx-console(?:\/|$)|_profiler(?:\/|$)|telescope\/requests|solr\/admin(?:\/|$)|hnap1\/?$|cgi-bin\/|vendor\/phpunit\/|eval-stdin\.php|(?:shell|cmd|c99|r57|wso|alfa)\.(?:php|jsp|aspx?)$|boaform\/|_ignition\/execute-solution|console\/login\/loginform\.jsp)/,
});
