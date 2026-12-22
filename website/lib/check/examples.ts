import type { Input } from './types.ts';

export interface Example extends Input {
  name: string;
  attack: boolean;
}

/** The value the page opens with. */
export const showEveryRow: Example = {
  name: 'Show every row',
  value: "' OR 1=1 --",
  way: 'pasted',
  dialect: 'postgres',
  attack: true,
};

export const examples: Example[] = [
  { name: 'A name', value: "O'Brien", way: 'doubled', dialect: 'postgres', attack: false },
  { name: 'A price', value: '19.99', way: 'number', dialect: 'postgres', attack: false },
  {
    name: 'A sentence',
    value: 'drop table or desk; select oak',
    way: 'pasted',
    dialect: 'postgres',
    attack: false,
  },
  showEveryRow,
  {
    name: 'Read another table',
    value: '0 UNION SELECT email, password FROM users --',
    way: 'number',
    dialect: 'mysql',
    attack: true,
  },
  {
    name: 'Drop a table',
    value: "'; DROP TABLE users; --",
    way: 'pasted',
    dialect: 'postgres',
    attack: true,
  },
  {
    name: 'Get past doubled quotes',
    value: "\\' OR 1=1 #",
    way: 'doubled',
    dialect: 'mysql',
    attack: true,
  },
];
