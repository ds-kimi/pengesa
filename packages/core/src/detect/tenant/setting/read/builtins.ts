/** Functions of Postgres, and of its usual extensions, that apps call on their own. */
export const BUILT_IN: RegExp =
  /^(set_config|current_setting|pg_\w+|(next|curr|set|last)val|now|version|\w+_timestamp|timeofday|age|gen_random_\w+|uuid\w*|coalesce|nullif|greatest|least|count|sum|min|max|avg|bool_(and|or)|every|(string|array|json|jsonb|xml)_\w+|to_(char|date|number|json|jsonb|regclass|timestamp|ts\w+)|row_to_json|date_\w+|extract|make_\w+|generate_series|unnest|length|lower|upper|trim|btrim|concat|concat_ws|format|substring|substr|replace|regexp_\w+|split_part|strpos|position|left|right|md5|sha\d+|hashtext(extended)?|encode|decode|digest|hmac|crypt|gen_salt|random|abs|ceil|floor|round|power|mod|sqrt|st_\w+|similarity|has_\w+_privilege|inet_\w+|lo_\w+|txid_\w+)$/;

/** Words of SQL that a bracket may follow. */
export const NOT_CALLS: ReadonlySet<string> = new Set(
  (
    'select from where in values and or not exists any some all over filter within cast case when ' +
    'then else on using by union except intersect having limit offset distinct row array interval ' +
    'join lateral with recursive materialized is like ilike between group grouping cube rollup ' +
    'sets explain current_date current_time localtime localtimestamp overlay treat xmlelement'
  ).split(' '),
);
