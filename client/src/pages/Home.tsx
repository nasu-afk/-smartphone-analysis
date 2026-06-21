import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ScatterChart, Scatter, ComposedChart } from 'recharts';
import { Smartphone, Code2, CheckCircle2, Target, TrendingUp } from 'lucide-react';

interface ColabAnalysis {
  head: any[];
  info: any;
  describe: any;
  value_counts: any;
  univariate: any;
  bivariate: any;
  multivariate: any;
  insights: string[];
  brand_analysis?: { price_bar: any[]; rating_bar: any[] };
  best_value?: any[];
  price_correlations?: Record<string, number>;
}

interface BoxStats {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean?: number;
  count: number;
}

/** Custom SVG box-and-whisker chart (Recharts has no native boxplot type). */
function BoxPlotChart({ data }: { data: Record<string, BoxStats> }) {
  const entries = Object.entries(data);
  if (entries.length === 0) return null;

  const allValues = entries.flatMap(([, s]) => [s.min, s.max]);
  const yMin = 0;
  const yMax = Math.max(...allValues) * 1.05;

  const marginTop = 16;
  const marginBottom = 110;
  const marginLeft = 70;
  const marginRight = 16;
  const slotWidth = 90;
  const plotHeight = 280;
  const width = marginLeft + marginRight + entries.length * slotWidth;
  const height = marginTop + plotHeight + marginBottom;
  const boxWidth = Math.min(36, slotWidth * 0.5);

  const yScale = (v: number) => marginTop + plotHeight - ((v - yMin) / (yMax - yMin)) * plotHeight;

  const tickCount = 5;
  const tickValues = Array.from({ length: tickCount + 1 }, (_, i) => Math.round((yMax / tickCount) * i));

  return (
    <div className="overflow-x-auto">
      <svg width={width} height={height} role="img" aria-label="Box plot of price by OS">
        {tickValues.map((t, i) => (
          <g key={i}>
            <line x1={marginLeft} x2={width - marginRight} y1={yScale(t)} y2={yScale(t)} stroke="var(--border)" strokeDasharray="3 3" />
            <text x={marginLeft - 8} y={yScale(t)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="var(--foreground)" opacity={0.6}>
              ₹{t.toLocaleString()}
            </text>
          </g>
        ))}

        {entries.map(([name, s], i) => {
          const cx = marginLeft + slotWidth * i + slotWidth / 2;
          return (
            <g key={name}>
              <title>{`${name}: min ₹${Math.round(s.min).toLocaleString()}, Q1 ₹${Math.round(s.q1).toLocaleString()}, median ₹${Math.round(s.median).toLocaleString()}, Q3 ₹${Math.round(s.q3).toLocaleString()}, max ₹${Math.round(s.max).toLocaleString()} (n=${s.count})`}</title>
              <line x1={cx} x2={cx} y1={yScale(s.max)} y2={yScale(s.min)} stroke="var(--primary)" strokeWidth={1.5} />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={yScale(s.max)} y2={yScale(s.max)} stroke="var(--primary)" strokeWidth={1.5} />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={yScale(s.min)} y2={yScale(s.min)} stroke="var(--primary)" strokeWidth={1.5} />
              <rect
                x={cx - boxWidth / 2}
                y={yScale(s.q3)}
                width={boxWidth}
                height={Math.max(1, yScale(s.q1) - yScale(s.q3))}
                fill="var(--primary)"
                fillOpacity={0.22}
                stroke="var(--primary)"
                strokeWidth={1.5}
              />
              <line x1={cx - boxWidth / 2} x2={cx + boxWidth / 2} y1={yScale(s.median)} y2={yScale(s.median)} stroke="var(--accent)" strokeWidth={2} />
              <text
                x={cx}
                y={marginTop + plotHeight + 14}
                textAnchor="end"
                fontSize={11}
                fill="var(--foreground)"
                opacity={0.75}
                transform={`rotate(-45, ${cx}, ${marginTop + plotHeight + 14})`}
              >
                {name} (n={s.count})
              </text>
            </g>
          );
        })}

        <line x1={marginLeft} x2={marginLeft} y1={marginTop} y2={marginTop + plotHeight} stroke="var(--border)" />
        <line x1={marginLeft} x2={width - marginRight} y1={marginTop + plotHeight} y2={marginTop + plotHeight} stroke="var(--border)" />
      </svg>
    </div>
  );
}

const PAIRPLOT_VARS = ['price', 'rating', 'ram_gb', 'storage_gb'];
const PAIRPLOT_LABELS: Record<string, string> = {
  price: 'Price',
  rating: 'Rating',
  ram_gb: 'RAM (GB)',
  storage_gb: 'Storage (GB)',
};
// Fixed axis domains per variable (based on each column's IQR) so every cell in a row/column shares
// the same scale, and the handful of extreme outliers (e.g. the ₹650k phone, the 512 "storage_gb"/"ram_gb"
// row) don't stretch a single cell's axis and squash the other ~150 points into a corner.
const PAIRPLOT_DOMAINS: Record<string, [number, number]> = {
  price: [0, 200000],
  rating: [55, 95],
  ram_gb: [0, 20],
  storage_gb: [0, 20],
};

/** Pulls a sample of raw values for one variable out of whichever pairplot series happens to contain it. */
function getVarSample(pairplot: Record<string, any[]>, v: string): number[] {
  const key = Object.keys(pairplot).find((k) => k.startsWith(`${v}_vs_`));
  if (!key) return [];
  return pairplot[key].map((p) => p[v]).filter((n) => typeof n === 'number');
}

/** Small inline-SVG histogram for the pairplot diagonal (Recharts has no compact variant for this). */
function MiniHistogram({ values, domain, label, size = 130 }: { values: number[]; domain: [number, number]; label: string; size?: number }) {
  const binCount = 12;
  const [lo, hi] = domain;
  const binWidth = (hi - lo) / binCount;
  const counts = new Array(binCount).fill(0);
  values.forEach((v) => {
    let idx = Math.floor((v - lo) / binWidth);
    if (idx < 0) idx = 0;
    if (idx >= binCount) idx = binCount - 1;
    counts[idx]++;
  });
  const maxCount = Math.max(...counts, 1);
  const w = size;
  const h = size;
  const fontSize = size > 200 ? 14 : 11;
  const top = size > 200 ? 28 : 22;
  const bottom = 6;
  const barAreaHeight = h - top - bottom;
  const barWidth = w / binCount;
  return (
    <svg width={w} height={h}>
      <text x={w / 2} y={top - 8} textAnchor="middle" fontSize={fontSize} fontWeight={600} fill="var(--foreground)">
        {label}
      </text>
      {counts.map((c, i) => {
        const barHeight = (c / maxCount) * barAreaHeight;
        return (
          <rect
            key={i}
            x={i * barWidth + 1}
            y={h - bottom - barHeight}
            width={Math.max(0, barWidth - 2)}
            height={barHeight}
            fill="var(--primary)"
            fillOpacity={0.6}
          />
        );
      })}
      <line x1={0} x2={w} y1={h - bottom} y2={h - bottom} stroke="var(--border)" />
    </svg>
  );
}

/** Renders either the diagonal histogram or the off-diagonal scatter for one pairplot cell, at any size. */
function PairplotCell({
  pairplot,
  rowVar,
  colVar,
  size,
  showXTicks,
  showYTicks,
}: {
  pairplot: Record<string, any[]>;
  rowVar: string;
  colVar: string;
  size: number;
  showXTicks: boolean;
  showYTicks: boolean;
}) {
  if (rowVar === colVar) {
    return <MiniHistogram values={getVarSample(pairplot, rowVar)} domain={PAIRPLOT_DOMAINS[rowVar]} label={PAIRPLOT_LABELS[rowVar]} size={size} />;
  }
  const points = pairplot[`${rowVar}_vs_${colVar}`];
  if (!points) return null;
  const big = size > 200;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ScatterChart margin={{ top: big ? 12 : 4, right: big ? 12 : 4, bottom: showXTicks ? (big ? 8 : 0) : big ? 12 : 4, left: showYTicks ? (big ? 8 : 0) : big ? 12 : 4 }}>
        <XAxis
          dataKey={colVar}
          type="number"
          domain={PAIRPLOT_DOMAINS[colVar]}
          allowDataOverflow
          tickCount={big ? 6 : 3}
          tick={showXTicks ? { fontSize: big ? 12 : 9 } : false}
          axisLine={showXTicks}
          tickLine={showXTicks}
          height={showXTicks ? (big ? 28 : 18) : 4}
        />
        <YAxis
          dataKey={rowVar}
          type="number"
          domain={PAIRPLOT_DOMAINS[rowVar]}
          allowDataOverflow
          tickCount={big ? 6 : 3}
          tick={showYTicks ? { fontSize: big ? 12 : 9 } : false}
          axisLine={showYTicks}
          tickLine={showYTicks}
          width={showYTicks ? (big ? 50 : 36) : 4}
        />
        <Tooltip
          contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)', fontSize: 11 }}
          formatter={(value: number, name: string) => [value, name === colVar ? PAIRPLOT_LABELS[colVar] : PAIRPLOT_LABELS[rowVar]]}
        />
        <Scatter data={points} fill="var(--primary)" fillOpacity={0.5} r={big ? 3 : 2} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

/** Grid of small scatter charts approximating a seaborn pairplot, with histograms on the diagonal.
 *  Hovering a cell pops up a large preview of that same chart so it's actually readable. */
function PairplotGrid({ pairplot }: { pairplot: Record<string, any[]> }) {
  const cellSize = 130;
  const n = PAIRPLOT_VARS.length;
  const [hovered, setHovered] = useState<{ rowVar: string; colVar: string } | null>(null);

  return (
    <div className="overflow-x-auto">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, ${cellSize}px)`, width: n * (cellSize + 4) }}>
        {PAIRPLOT_VARS.flatMap((rowVar, i) =>
          PAIRPLOT_VARS.map((colVar, j) => {
            const key = `${rowVar}-${colVar}`;
            const showXTicks = i === n - 1;
            const showYTicks = j === 0;
            return (
              <div
                key={key}
                className={`border rounded cursor-zoom-in transition-colors duration-150 hover:border-primary ${rowVar === colVar ? 'bg-card' : ''}`}
                style={{ width: cellSize, height: cellSize, borderColor: 'var(--border)' }}
                onMouseEnter={() => setHovered({ rowVar, colVar })}
                onMouseLeave={() => setHovered(null)}
              >
                <PairplotCell pairplot={pairplot} rowVar={rowVar} colVar={colVar} size={cellSize} showXTicks={showXTicks} showYTicks={showYTicks} />
              </div>
            );
          })
        )}
      </div>

      {hovered && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <div className="bg-card border-2 rounded-lg shadow-2xl p-4 animate-in fade-in zoom-in-95 duration-150" style={{ width: 380, height: 380, borderColor: 'var(--primary)' }}>
            <p className="text-sm font-semibold mb-2 text-foreground text-center">
              {hovered.rowVar === hovered.colVar
                ? `Distribution of ${PAIRPLOT_LABELS[hovered.rowVar]}`
                : `${PAIRPLOT_LABELS[hovered.rowVar]} vs ${PAIRPLOT_LABELS[hovered.colVar]}`}
            </p>
            <div style={{ width: '100%', height: 320 }}>
              <PairplotCell pairplot={pairplot} rowVar={hovered.rowVar} colVar={hovered.colVar} size={320} showXTicks showYTicks />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const [data, setData] = useState<ColabAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);

  const topOrAll = <T,>(arr: T[]): T[] => (showAll ? arr : arr.slice(0, 12));

  useEffect(() => {
    fetch('/analysis-data.json')
      .then(res => res.json())
      .then(json => {
        setData(json);
        setLoading(false);
      })
      .catch(err => {
        console.error('Error loading analysis data:', err);
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <Smartphone className="w-12 h-12 mx-auto mb-4 text-primary animate-pulse" />
          <p className="text-foreground font-medium">Loading Colab analysis...</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-foreground">Error loading data</p>
      </div>
    );
  }

  const COLORS = ['oklch(0.35 0.15 260)', 'oklch(0.65 0.18 40)', 'oklch(0.45 0.12 280)', 'oklch(0.55 0.14 250)', 'oklch(0.25 0.10 270)', 'oklch(0.40 0.13 265)'];

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary/10 via-background to-background py-20 px-4">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center gap-3 mb-6">
            <Code2 className="w-8 h-8 text-primary" />
            <span className="text-sm font-semibold text-primary uppercase tracking-wider">Colab Analysis</span>
          </div>
          <h1 className="text-5xl md:text-6xl font-bold text-foreground mb-4" style={{ fontFamily: 'Poppins, sans-serif' }}>
            Smartphone Data Analysis
          </h1>
          <p className="text-xl text-foreground/70 mb-8 max-w-2xl">
            Complete exploratory data analysis matching the Colab notebook structure with head(), info(), describe(), and comprehensive visualizations.
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-card border border-border rounded-lg p-4">
              <p className="text-sm text-foreground/60">Total Records</p>
              <p className="text-2xl font-bold text-primary">{data.info.total_rows}</p>
            </div>
            <div className="bg-card border border-border rounded-lg p-4">
              <p className="text-sm text-foreground/60">Features</p>
              <p className="text-2xl font-bold text-primary">{data.info.total_columns}</p>
            </div>
            <div className="bg-card border border-border rounded-lg p-4">
              <p className="text-sm text-foreground/60">OS Types</p>
              <p className="text-2xl font-bold text-accent">{Object.keys(data.value_counts.os).length}</p>
            </div>
            <div className="bg-card border border-border rounded-lg p-4">
              <p className="text-sm text-foreground/60">Brands</p>
              <p className="text-2xl font-bold text-accent">{Object.keys(data.value_counts.brand).length}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 mt-8">
            <span className="text-sm font-medium text-foreground/70">Chart &amp; list scope:</span>
            <div className="inline-flex rounded-lg border border-border overflow-hidden">
              <button
                onClick={() => setShowAll(false)}
                className={`px-4 py-1.5 text-sm font-medium transition-colors ${!showAll ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground/70 hover:text-foreground'}`}
              >
                Top 12
              </button>
              <button
                onClick={() => setShowAll(true)}
                className={`px-4 py-1.5 text-sm font-medium transition-colors ${showAll ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground/70 hover:text-foreground'}`}
              >
                All values
              </button>
            </div>
            <span className="text-xs text-foreground/50">Applies to brand charts, OS charts &amp; frequency tables</span>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="max-w-7xl mx-auto px-4 py-16">
        <Tabs defaultValue="head" className="w-full">
          <TabsList className="grid w-full grid-cols-3 md:grid-cols-5 mb-8">
            <TabsTrigger value="overview">Data Overview</TabsTrigger>
            <TabsTrigger value="univariate">Univariate</TabsTrigger>
            <TabsTrigger value="bivariate">Bivariate</TabsTrigger>
            <TabsTrigger value="multivariate">Multivariate</TabsTrigger>
            <TabsTrigger value="conclusion">Conclusion</TabsTrigger>
          </TabsList>

          {/* Data Overview Tab: head() + info() + describe() + value_counts() */}
          <TabsContent value="overview" className="space-y-10">
            <h2 className="text-3xl font-bold text-foreground mb-2" style={{ fontFamily: 'Poppins, sans-serif' }}>Data Overview</h2>
            <p className="text-foreground/60 -mt-6 mb-6">head() · info() · describe() · value_counts()</p>

            <div>
              <h3 className="text-xl font-semibold text-foreground mb-4" style={{ fontFamily: 'Poppins, sans-serif' }}>head() — First 10 Records</h3>
            <Card>
              <CardContent className="pt-6">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left p-2 font-semibold">Model</th>
                        <th className="text-right p-2 font-semibold">Price</th>
                        <th className="text-right p-2 font-semibold">Rating</th>
                        <th className="text-right p-2 font-semibold">RAM</th>
                        <th className="text-right p-2 font-semibold">Battery</th>
                        <th className="text-right p-2 font-semibold">Screen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.head.map((row, idx) => (
                        <tr key={idx} className="border-b border-border/50 hover:bg-card/50">
                          <td className="text-left p-2">{row.model}</td>
                          <td className="text-right p-2">₹{row.price.toLocaleString()}</td>
                          <td className="text-right p-2">{row.rating}</td>
                          <td className="text-right p-2">{row.ram_gb}GB</td>
                          <td className="text-right p-2">{Math.round(row.battery_mah)}mAh</td>
                          <td className="text-right p-2">{row.screen_size_in}"</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                  <strong>What we learned:</strong> Even the first 10 rows show wide swings in price and RAM —
                  there's no obvious ordering in the raw data, which is exactly what a real-world export looks like.
                </p>
              </CardContent>
            </Card>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-foreground mb-4" style={{ fontFamily: 'Poppins, sans-serif' }}>info() — Dataset Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Dataset Overview</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Total Rows</span>
                      <span className="font-semibold">{data.info.total_rows}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Total Columns</span>
                      <span className="font-semibold">{data.info.total_columns}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Memory Usage</span>
                      <span className="font-semibold">~184.5 KB</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Data Types</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-foreground/70">bool</span>
                      <span className="font-semibold">3</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">int64</span>
                      <span className="font-semibold">6</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">float64</span>
                      <span className="font-semibold">8</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">object</span>
                      <span className="font-semibold">10</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Missing Values</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  {Object.entries(data.info.missing_values).map(([col, count]: any) => (
                    <div key={col} className="border border-border rounded p-2">
                      <p className="text-foreground/70 text-xs">{col}</p>
                      <p className="font-semibold">{count}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                  <strong>What we learned:</strong> Missingness isn't spread evenly — a few spec columns (like
                  refresh rate and fast charging) are missing far more often than others, so any analysis using
                  them should account for that.
                </p>
              </CardContent>
            </Card>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-foreground mb-4" style={{ fontFamily: 'Poppins, sans-serif' }}>describe() — Statistical Summary</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Price Statistics</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Count</span>
                      <span className="font-semibold">{Math.round(data.describe.price.count)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Mean</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price.mean).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Std</span>
                      <span className="font-semibold">{Math.round(data.describe.price.std).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Min</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price.min).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">25%</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price['25%']).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">50% (Median)</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price['50%']).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">75%</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price['75%']).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Max</span>
                      <span className="font-semibold">₹{Math.round(data.describe.price.max).toLocaleString()}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Rating Statistics</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Count</span>
                      <span className="font-semibold">{Math.round(data.describe.rating.count)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Mean</span>
                      <span className="font-semibold">{(data.describe.rating.mean as number).toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Std</span>
                      <span className="font-semibold">{(data.describe.rating.std as number).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Min</span>
                      <span className="font-semibold">{Math.round(data.describe.rating.min)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">25%</span>
                      <span className="font-semibold">{(data.describe.rating['25%'] as number).toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">50% (Median)</span>
                      <span className="font-semibold">{(data.describe.rating['50%'] as number).toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">75%</span>
                      <span className="font-semibold">{(data.describe.rating['75%'] as number).toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-foreground/70">Max</span>
                      <span className="font-semibold">{Math.round(data.describe.rating.max)}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <p className="text-xs text-foreground/60 -mt-2">
              <strong>What we learned:</strong> Price's standard deviation (₹{Math.round(data.describe.price.std).toLocaleString()}) is
              larger than its own median — a strong early sign of the right skew we see in the next section.
              Rating, by contrast, is tightly clustered with very little spread.
            </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-foreground mb-4" style={{ fontFamily: 'Poppins, sans-serif' }}>value_counts() — Frequency Analysis</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {Object.entries(data.value_counts).map(([col, counts]) => {
                const entries = topOrAll(Object.entries(counts as Record<string, number>));
                const allEntries = Object.entries(counts as Record<string, number>);
                const total = allEntries.reduce((s, [, v]) => s + v, 0);
                const max = Math.max(...entries.map(([, v]) => v));
                return (
                  <Card key={col}>
                    <CardHeader>
                      <CardTitle className="text-lg">{col}</CardTitle>
                      <CardDescription>
                        {allEntries.length} unique values · {total} total
                        {!showAll && allEntries.length > 12 ? ` · showing top 12` : ''}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                        {entries.map(([name, count]) => (
                          <div key={name} className="text-sm">
                            <div className="flex justify-between mb-1">
                              <span className="text-foreground/80 truncate pr-2">{name}</span>
                              <span className="font-semibold flex-shrink-0">{count}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                              <div className="h-full bg-primary rounded-full" style={{ width: `${(count / max) * 100}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <p className="text-xs text-foreground/60 -mt-2">
              <strong>What we learned:</strong> A handful of categories dominate each column — Android variants
              and a long tail of brands account for most of the listings, with many categories represented by
              only a few phones each.
            </p>
            </div>
          </TabsContent>

          {/* Univariate Analysis */}
          <TabsContent value="univariate" className="space-y-6">
            <h2 className="text-3xl font-bold text-foreground mb-6" style={{ fontFamily: 'Poppins, sans-serif' }}>Univariate Analysis</h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>OS Distribution (Bar Chart)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={topOrAll(data.univariate.os_bar)}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" angle={-45} textAnchor="end" height={80} tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} />
                      <Bar dataKey="count" fill="var(--primary)" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Android dominates the catalogue by volume — it accounts for
                    the overwhelming majority of listings, with iOS and HarmonyOS as minority players.
                  </p>
                </CardContent>
              </Card>

              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>OS Distribution (Pie Chart)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <PieChart>
                      <Pie data={topOrAll(data.univariate.os_pie)} cx="50%" cy="50%" labelLine={false} label={({ name, value }) => `${name}: ${value}`} outerRadius={100} fill="#8884d8" dataKey="value">
                        {topOrAll(data.univariate.os_pie).map((_: any, index: number) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Slicing the same data as proportions makes it clearer —
                    Android takes up the overwhelming majority of the pie, leaving iOS and HarmonyOS as thin slivers.
                  </p>
                </CardContent>
              </Card>

              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>Price Distribution (Histogram)</CardTitle>
                  <CardDescription>Price skewness: {(data.univariate.price_skewness as number).toFixed(2)}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={data.univariate.price_histogram}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="range" angle={-45} textAnchor="end" height={80} tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} />
                      <Bar dataKey="count" fill="var(--accent)" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Most phones cluster in the lower price bins — the catalogue
                    is budget-heavy, with very few listings above ₹1,00,000.
                  </p>
                </CardContent>
              </Card>
              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>Price Distribution (Distplot)</CardTitle>
                  <CardDescription>Histogram with KDE curve overlay — mirrors sns.histplot(df['price'], kde=True)</CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <ComposedChart margin={{ top: 10, right: 20, bottom: 20, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis
                        dataKey="price"
                        type="number"
                        domain={['dataMin', 'dataMax']}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
                      />
                      <YAxis tick={{ fontSize: 12 }} label={{ value: 'Count', angle: -90, position: 'insideLeft', fontSize: 12 }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }}
                        formatter={(value: number, name: string) => [Math.round(value), name === 'count' ? 'Count' : 'KDE density']}
                        labelFormatter={(v: number) => `₹${Math.round(v).toLocaleString()}`}
                      />
                      <Bar data={data.univariate.price_distplot?.histogram} dataKey="count" fill="var(--primary)" fillOpacity={0.55} barSize={6} />
                      <Line data={data.univariate.price_distplot?.kde} dataKey="density" stroke="var(--accent)" strokeWidth={2} dot={false} type="monotone" />
                    </ComposedChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> The KDE curve confirms a long right tail — a small number of
                    high-priced flagships pull the distribution well past where most listings actually sit.
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Bivariate Analysis */}
          <TabsContent value="bivariate" className="space-y-6">
            <h2 className="text-3xl font-bold text-foreground mb-6" style={{ fontFamily: 'Poppins, sans-serif' }}>Bivariate Analysis</h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>RAM vs Price (Scatter Plot)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="ram_gb" name="RAM (GB)" tick={{ fontSize: 12 }} />
                      <YAxis dataKey="price" name="Price" tick={{ fontSize: 12 }} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} />
                      <Scatter name="Phones" data={data.bivariate.ram_price_scatter} fill="var(--primary)" />
                    </ScatterChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Higher RAM loosely trends toward higher price, but the
                    relationship is far from clean — plenty of high-RAM phones are still mid-priced.
                  </p>
                </CardContent>
              </Card>

              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>RAM vs Price (Hue by Rating)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="ram_gb" name="RAM (GB)" tick={{ fontSize: 12 }} />
                      <YAxis dataKey="price" name="Price" tick={{ fontSize: 12 }} />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} />
                      <Scatter name="Phones" data={data.bivariate.ram_price_hue} fill="var(--accent)" />
                    </ScatterChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Adding rating as a third dimension shows no clear pattern —
                    highly-rated phones appear across the whole RAM/price range, not just at the top end.
                  </p>
                </CardContent>
              </Card>

              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>RAM vs Price (Line Graph)</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={data.bivariate.ram_price_line}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="ram_gb" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }} formatter={(value) => `₹${value.toLocaleString()}`} />
                      <Line type="monotone" dataKey="avg_price" stroke="var(--primary)" strokeWidth={2} dot={{ fill: 'var(--primary)', r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> Average price does rise with RAM tier, but the jump from one
                    tier to the next is uneven — a weak, stepwise relationship rather than a strong linear one.
                  </p>
                </CardContent>
              </Card>

              <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
                <CardHeader>
                  <CardTitle>OS vs Price (Boxplot)</CardTitle>
                </CardHeader>
                <CardContent>
                  <BoxPlotChart data={data.bivariate.os_price_boxplot} />
                  <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                    <strong>What we learned:</strong> iOS commands a dramatically higher median price than Android,
                    with far less spread — Android's price range is much wider and noisier.
                  </p>
                  <div className="space-y-3 mt-6">
                    <p className="text-sm font-semibold text-foreground/70">Exact values</p>
                    {Object.entries(data.bivariate.os_price_boxplot).map(([os, stats]: any) => (
                      <div key={os} className="border border-border rounded-lg p-3">
                        <h4 className="font-semibold text-sm mb-2">{os}</h4>
                        <div className="grid grid-cols-6 gap-1 text-xs">
                          <div>
                            <p className="text-foreground/60">Min</p>
                            <p className="font-semibold">₹{Math.round(stats.min).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-foreground/60">Q1</p>
                            <p className="font-semibold">₹{Math.round(stats.q1).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-foreground/60">Med</p>
                            <p className="font-semibold">₹{Math.round(stats.median).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-foreground/60">Q3</p>
                            <p className="font-semibold">₹{Math.round(stats.q3).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-foreground/60">Max</p>
                            <p className="font-semibold">₹{Math.round(stats.max).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-foreground/60">n</p>
                            <p className="font-semibold">{stats.count}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Multivariate Analysis */}
          <TabsContent value="multivariate" className="space-y-6">
            <h2 className="text-3xl font-bold text-foreground mb-6" style={{ fontFamily: 'Poppins, sans-serif' }}>Multivariate Analysis</h2>

            <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
              <CardHeader>
                <CardTitle>Correlation Heatmap</CardTitle>
                <CardDescription>Correlations between 8 numeric variables</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left p-2 font-semibold">Variable</th>
                        {Object.keys(data.multivariate.correlation_matrix).map(col => (
                          <th key={col} className="text-center p-2 font-semibold">{col.substring(0, 12)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(data.multivariate.correlation_matrix).map(([row, values]: any) => (
                        <tr key={row} className="border-b border-border/50">
                          <td className="text-left p-2 font-medium">{row}</td>
                          {Object.entries(values).map(([col, value]: any) => {
                            const corr = value as number;
                            const intensity = Math.abs(corr);
                            const color = corr > 0 ? `rgba(53, 21, 208, ${intensity * 0.4})` : `rgba(255, 102, 0, ${intensity * 0.4})`;
                            return (
                              <td key={col} className="text-center p-2" style={{ backgroundColor: color }}>
                                {(corr as number).toFixed(2)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                  <strong>What we learned:</strong> Clock speed is the strongest single predictor of price in the
                  whole dataset; RAM and storage barely move it at all.
                </p>
              </CardContent>
            </Card>

            <Card className="relative z-0 hover:z-20 hover:scale-[1.04] hover:shadow-2xl transition-all duration-200 origin-center">
              <CardHeader>
                <CardTitle>Pairplot Matrix</CardTitle>
                <CardDescription>Pairwise relationships between price, rating, RAM, and storage, with distributions on the diagonal (sampled points)</CardDescription>
              </CardHeader>
              <CardContent>
                <PairplotGrid pairplot={data.multivariate.pairplot} />
                <p className="text-xs text-foreground/60 mt-3 pt-3 border-t border-border">
                  <strong>What we learned:</strong> RAM and storage move almost in lockstep with each other, while
                  price and rating show almost no relationship — expensive doesn't reliably mean well-rated here.
                </p>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Conclusion Tab */}
          <TabsContent value="conclusion" className="space-y-6">
            <h2 className="text-3xl font-bold text-foreground mb-6" style={{ fontFamily: 'Poppins, sans-serif' }}>Conclusion — What We Learned</h2>

            <Card>
              <CardContent className="pt-6">
                <p className="text-foreground leading-relaxed">
                  This analysis covered <strong>{data.info.total_rows} smartphone listings</strong> across{' '}
                  <strong>{data.info.total_columns} specifications</strong> in the Indian market. Price is heavily
                  right-skewed and spans almost two orders of magnitude (₹2,999 to ₹6,50,000). Of every spec we
                  measured, <strong>clock speed correlates with price most strongly</strong> (r = {data.price_correlations?.clock_ghz?.toFixed(2)}) —
                  roughly 33x stronger than RAM (r = {data.price_correlations?.ram_gb?.toFixed(2)}), which barely moves price at all. Refresh rate
                  is the second-strongest driver. Android dominates the catalogue by volume, while listings priced
                  closer to flagship tier pull the mean well above the median.
                </p>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border-l-4 border-l-primary">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Target className="w-5 h-5 text-primary" /> What drives price
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm text-foreground/80">
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" /> Clock speed is the strongest single numeric predictor of price in this dataset.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" /> Refresh rate and fast-charge wattage are secondary but still meaningful drivers.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" /> RAM and storage correlate weakly with price (r ≈ 0.01) — spec-sheet numbers that look impressive don't actually predict cost.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-accent flex-shrink-0 mt-0.5" /> Battery capacity is mildly negatively correlated with price — budget phones often ship larger batteries to compensate for weaker chipsets.</li>
                  </ul>
                </CardContent>
              </Card>

              <Card className="border-l-4 border-l-accent">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <TrendingUp className="w-5 h-5 text-accent" /> Shape of the market
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm text-foreground/80">
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> The catalogue is budget-heavy: median price (₹{Math.round(data.describe.price['50%']).toLocaleString()}) sits well below the mean (₹{Math.round(data.describe.price.mean).toLocaleString()}), pulled up by a long tail of flagships.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> Android variants account for the overwhelming majority of listings by volume.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> Price and rating show almost no relationship — expensive doesn't reliably mean well-rated in this dataset.</li>
                    <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" /> RAM and storage move almost in lockstep with each other, which is part of why neither predicts price independently.</li>
                  </ul>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Limitations &amp; next steps</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm text-foreground/80">
                  <li>• A handful of rows have corrupted values (e.g. a 512GB "RAM" entry); treat extreme outliers with caution.</li>
                  <li>• Several columns (refresh_rate_hz, fast_charge_w, memory_card_max_gb) have substantial missingness.</li>
                  <li>• This is a snapshot of listings at one point in time — it doesn't capture price changes, discounts, or regional availability.</li>
                  <li>• A natural next step would be a regression or price-prediction model using clock speed, refresh rate, and chipset as the primary features.</li>
                </ul>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </section>

      {/* Footer */}
      <footer className="border-t border-border bg-card py-8 px-4 mt-20">
        <div className="max-w-6xl mx-auto text-center text-foreground/60 text-sm">
          <p>Smartphone Data Analysis • Colab Notebook Structure • {data.info.total_rows} records analyzed</p>
        </div>
      </footer>
    </div>
  );
}
