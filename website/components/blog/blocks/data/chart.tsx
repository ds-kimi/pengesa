import type { CSSProperties } from 'react';
import { type ChartData, chartOf } from '../../../../lib/blog/media/chart.ts';
import { Drawn } from '../drawn.tsx';
import styles from './data.module.css';

function Rows({ rows }: Pick<ChartData, 'rows'>) {
  const most = Math.max(...rows.map(({ value }) => value)) || 1;
  return (
    <tbody>
      {rows.map(({ name, value }) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          <td style={{ '--share': value / most } as CSSProperties}>
            <span>{value.toLocaleString('en')}</span>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/** One measure over some names. It is a table whose numbers have a length: nothing to hover. */
function Chart({ title, counts, source, rows }: ChartData) {
  return (
    <figure className={styles.chart} data-block="chart">
      <figcaption className={styles.title}>{title}</figcaption>
      <Drawn>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Name</span>
              </th>
              <th scope="col">{counts}</th>
            </tr>
          </thead>
          <Rows rows={rows} />
        </table>
      </Drawn>
      <p className={styles.source}>
        Source: <a href={source.url}>{source.name}</a>
      </p>
    </figure>
  );
}

/** The block of one post: its numbers are in a file beside its text. */
export const chartBlock =
  (slug: string) =>
  ({ file }: { file: string }) => <Chart {...chartOf({ slug }, file)} />;
