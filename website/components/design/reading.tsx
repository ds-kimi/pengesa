import { Callout } from '../ui/callout/callout.tsx';
import { CodeBlock } from '../ui/code/code-block.tsx';
import { Table } from '../ui/table/table.tsx';
import styles from './samples.module.css';

const SETUP = 'npm install pengesa\nnpx pengesa init';

// From docs/benchmarks.md, "Do the MySQL and SQLite tokenizers agree".
const CASES = [
  ['Postgres 17', '954,448'],
  ['MySQL 8.4', '867,740'],
  ['SQLite', '694,080'],
];

function CasesTable() {
  return (
    <Table label="Cases judged by each database engine">
      <thead>
        <tr>
          <th>Engine</th>
          <th data-number>Cases</th>
        </tr>
      </thead>
      <tbody>
        {CASES.map(([engine, cases]) => (
          <tr key={engine}>
            <th scope="row">{engine}</th>
            <td data-number>{cases}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function ReadingSamples() {
  return (
    <section className={styles.samples}>
      <h2>Text, code and tables</h2>
      <p>
        pengesa starts in <em>monitor</em> mode: it reports and blocks nothing until you set{' '}
        <code>mode: 'block'</code>. <a href="#limits">Read the limits</a> first.
      </p>
      <CodeBlock name="Terminal" text={SETUP} />
      <CasesTable />
      <Callout>On an Edge runtime only the request layer runs. The rest needs Node.</Callout>
      <Callout kind="caution">Code already running in the process can unhook everything.</Callout>
      <Callout kind="limit">
        A query for the row of somebody else looks like any other query.
      </Callout>
    </section>
  );
}
