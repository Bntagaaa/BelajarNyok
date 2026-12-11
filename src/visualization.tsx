import { useEffect, useId, useRef, useState } from 'react';
import JXG from 'jsxgraph';
import '../node_modules/jsxgraph/distrib/jsxgraph.css';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Block } from '../shared/model';

type Config = NonNullable<Block['props']['config']>;
export function MiniChart({ points }: { points: { name: string; value: number }[] }) {
  return (
    <div className="chart-wrap" aria-label="Bagan data">
      <ResponsiveContainer width="100%" height={235}>
        <BarChart data={points}>
          <CartesianGrid strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          <Bar dataKey="value" fill="#0c8871" radius={[5, 5, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
      <details>
        <summary>Lihat data bagan</summary>
        <ul>
          {points.map((p, i) => (
            <li key={i}>
              {p.name} · {p.value}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
function functionFor(type: Config['type'], k: number, x: number) {
  switch (type) {
    case 'trigonometry':
      return k * Math.sin(x);
    case 'motion':
      return (k * x * x) / 2;
    case 'equilibrium':
      return k / (1 + Math.exp(-x));
    case 'reaction':
      return Math.exp(-Math.abs(k) * Math.max(0, x));
    case 'parameters':
      return k * x * x;
    default:
      return k * x + 1;
  }
}
const vectorTypes = ['geometry', 'vectors', 'forces', 'molecule', 'matrices'];
export default function Visualization({ config }: { config: Config }) {
  const uid = useId();
  const min = config.min ?? -3,
    max = config.max ?? 3;
  const [value, setValue] = useState(config.initial ?? Math.min(max, Math.max(min, 1)));
  const [index, setIndex] = useState(0);
  const parameter = useRef(value);
  parameter.current = value;
  const board = useRef<ReturnType<typeof JXG.JSXGraph.initBoard> | null>(null);
  const graph = !['timeline', 'biology', 'concept_map', 'comparison', 'steps'].includes(config.type);
  useEffect(() => {
    if (!graph) return;
    const surface = JXG.JSXGraph.initBoard(uid, {
      boundingbox: [-6, 6, 6, -6],
      axis: true,
      keepaspectratio: true,
      showCopyright: false,
      showNavigation: false,
      pan: { enabled: false },
      zoom: { wheel: false },
    });
    board.current = surface;
    const k = () => parameter.current;
    if (vectorTypes.includes(config.type)) {
      const coords = config.points?.length
        ? config.points
        : [
            [1, 1],
            [3, 1],
            [2, 3],
          ];
      const orig = coords.map(([x, y]) =>
        surface.create('point', [x, y], {
          size: 2,
          fixed: true,
          withLabel: false,
          strokeColor: '#a4a6b0',
          fillColor: '#a4a6b0',
        }),
      );
      const moved = coords.map(([x, y]) =>
        surface.create(
          'point',
          [
            () => (config.type === 'geometry' ? x + k() : x * k()),
            () => (config.type === 'matrices' ? y * k() : y),
          ],
          { size: 3, fixed: true, withLabel: false, strokeColor: '#087c68', fillColor: '#087c68' },
        ),
      );
      if (config.type === 'vectors' || config.type === 'forces')
        moved.forEach((p) =>
          surface.create('arrow', [[0, 0], p], { strokeColor: '#087c68', strokeWidth: 2 }),
        );
      else if (moved.length >= 3) {
        surface.create('polygon', orig, { fillColor: '#687089', borders: { strokeColor: '#979dab' } });
        surface.create('polygon', moved, { fillColor: '#0b9278', borders: { strokeColor: '#087c68' } });
      }
    } else {
      surface.create('functiongraph', [(x: number) => functionFor(config.type, k(), x), -6, 6], {
        strokeColor: '#087c68',
        strokeWidth: 3,
      });
      if (config.points)
        config.points.forEach(([x, y]) =>
          surface.create('point', [x, y], { size: 2, fixed: true, withLabel: false }),
        );
    }
    return () => {
      JXG.JSXGraph.freeBoard(surface);
      board.current = null;
    };
  }, [uid, config, graph]);
  useEffect(() => {
    board.current?.update();
  }, [value]);
  if (!graph) {
    if (!config.items?.length)
      return (
        <div className="block-note">
          <strong>{config.label}</strong>
          <p>Belum ada langkah atau data untuk ditampilkan.</p>
        </div>
      );
    if (config.type === 'comparison')
      return (
        <div className="overflow">
          <table>
            <caption>{config.label}</caption>
            <thead>
              <tr>
                <th>Konsep</th>
                <th>Penjelasan</th>
                <th>Nilai</th>
              </tr>
            </thead>
            <tbody>
              {config.items.map((item, i) => (
                <tr key={i}>
                  <td>{item.label}</td>
                  <td>{item.detail}</td>
                  <td>{item.value ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    return (
      <div className="viz-card">
        <h3>{config.label}</h3>
        <div role="group" aria-label="Pilih langkah" className="viz-steps">
          {config.items.map((v, i) => (
            <button className="btn secondary" aria-pressed={index === i} key={i} onClick={() => setIndex(i)}>
              {v.label}
            </button>
          ))}
        </div>
        <p aria-live="polite">{config.items[index]?.detail}</p>
      </div>
    );
  }
  return (
    <div className="viz-card">
      <div className="viz-header">
        <h3>{config.label}</h3>
        <span>Interaktif</span>
      </div>
      <div id={uid} className="jxgbox" aria-label={'Grafik ' + config.label} />
      <label className="range-label">
        Parameter {config.type === 'function' ? 'a' : ''}
        <strong>{value}</strong>
        <input
          type="range"
          min={min}
          max={max}
          step={config.step ?? 0.25}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
        />
      </label>
      {config.type === 'function' && <p aria-live="polite">f(x) = {value}x + 1</p>}
    </div>
  );
}
