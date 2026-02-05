"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import { Maximize2, X, Thermometer, HardDrive, Cpu, Activity, TrendingUp, Flame } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine
} from "recharts";

type HistoryPoint = {
  timestamp: number;
  mac_temp: number | null;
  lenovo_temp: number | null;
  hdd_temp: number | null;
};

const formatBytes = (value: number | null | undefined) => {
  if (value === null || value === undefined) return "--";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let size = value;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
};

const formatUptime = (seconds: number) => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m`;
};

type MachineStats = {
  cpu: { usage: number | null; temp: number | null };
  memory: { total: number; used: number; free?: number };
  disk: { total: number | null; used: number | null; available?: number | null; health?: string };
  ext_disk?: { total: number; used: number; temp?: number | null };
  uptime: { seconds: number };
};

type Stats = {
  mac: MachineStats;
  lenovo: MachineStats | null;
  timestamp: number;
};

export default function Home() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [feedLines, setFeedLines] = useState<string[]>([]);
  const [feedExpanded, setFeedExpanded] = useState(false);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [chartExpanded, setChartExpanded] = useState(false);
  const [zoomLeft, setZoomLeft] = useState<number | null>(null);
  const [zoomRight, setZoomRight] = useState<number | null>(null);
  const [refAreaLeft, setRefAreaLeft] = useState<string | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [heatingStatus, setHeatingStatus] = useState<{ mac: boolean; lenovo: boolean; hdd: boolean }>({ mac: false, lenovo: false, hdd: false });
  const [heatingLoading, setHeatingLoading] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadStats = async () => {
      try {
        const response = await fetch("/api/stats", { cache: "no-store" });
        const data = (await response.json()) as Stats;
        if (active) setStats(data);
      } catch (e) {
        console.error("Stats fetch failed");
      }
    };

    const loadFeed = async () => {
      try {
        const response = await fetch("/api/feed", { cache: "no-store" });
        const data = (await response.json()) as { lines: string[] };
        if (active) setFeedLines(data.lines);
      } catch (e) {
        console.error("Feed fetch failed");
      }
    };

    const loadHistory = async () => {
      try {
        const response = await fetch("/api/history", { cache: "no-store" });
        const data = (await response.json()) as { history: HistoryPoint[] };
        if (active) setHistory(data.history || []);
      } catch (e) {
        console.error("History fetch failed");
      }
    };

    const loadHeatingStatus = async () => {
      try {
        const response = await fetch("/api/heat", { cache: "no-store" });
        const data = await response.json();
        if (active) setHeatingStatus(data);
      } catch (e) {
        console.error("Heating status fetch failed");
      }
    };

    loadStats();
    loadFeed();
    loadHistory();
    loadHeatingStatus();

    const statsTimer = setInterval(loadStats, 5000);
    const feedTimer = setInterval(loadFeed, 10000);
    const historyTimer = setInterval(loadHistory, 60000);
    const heatTimer = setInterval(loadHeatingStatus, 5000);

    return () => {
      active = false;
      clearInterval(historyTimer);
      clearInterval(heatTimer);
      clearInterval(statsTimer);
      clearInterval(feedTimer);
    };
  }, []);

  const getPercent = (used: number | null, total: number | null) => {
    if (!used || !total) return 0;
    return Math.round((used / total) * 100);
  };

  const feedLoop = useMemo(() => {
    if (feedLines.length === 0) return ["AWAITING SIGNAL..."];
    return [...feedLines, ...feedLines];
  }, [feedLines]);

  // Chart data processing
  const chartData = useMemo(() => {
    let data = history.map((h) => ({
      ...h,
      time: new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: new Date(h.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' }),
      fullTime: new Date(h.timestamp).toLocaleString(),
    }));
    
    // Apply zoom if set
    if (zoomLeft !== null && zoomRight !== null) {
      data = data.filter(d => d.timestamp >= zoomLeft && d.timestamp <= zoomRight);
    }

    // Downsample for smoother, more responsive charts
    const maxPoints = 600;
    if (data.length > maxPoints) {
      const step = Math.ceil(data.length / maxPoints);
      data = data.filter((_, i) => i % step === 0);
    }
    
    return data;
  }, [history, zoomLeft, zoomRight]);

  const handleMouseDown = (e: any) => {
    if (e?.activeLabel) {
      setRefAreaLeft(e.activeLabel);
      setIsSelecting(true);
    }
  };

  const handleMouseMove = (e: any) => {
    if (isSelecting && e?.activeLabel) {
      setRefAreaRight(e.activeLabel);
    }
  };

  const handleMouseUp = () => {
    if (refAreaLeft && refAreaRight) {
      const left = chartData.find(d => d.time === refAreaLeft)?.timestamp;
      const right = chartData.find(d => d.time === refAreaRight)?.timestamp;
      if (left && right) {
        const [newLeft, newRight] = left < right ? [left, right] : [right, left];
        setZoomLeft(newLeft);
        setZoomRight(newRight);
      }
    }
    setRefAreaLeft(null);
    setRefAreaRight(null);
    setIsSelecting(false);
  };

  const resetZoom = () => {
    setZoomLeft(null);
    setZoomRight(null);
  };

  const triggerHeat = async (device: "mac" | "lenovo" | "hdd") => {
    setHeatingLoading(device);
    const isCurrentlyHeating = heatingStatus[device];
    try {
      const response = await fetch("/api/heat", {
        method: isCurrentlyHeating ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ device })
      });
      const data = await response.json();
      if (data.success) {
        setHeatingStatus(prev => ({ ...prev, [device]: !isCurrentlyHeating }));
      }
    } catch (e) {
      console.error("Heat trigger failed:", e);
    }
    setHeatingLoading(null);
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const data = payload[0]?.payload;
    return (
      <div className="bg-black/90 border border-neonCyan/30 rounded-lg p-3 text-xs font-mono">
        <p className="text-neonMagenta font-bold mb-2">{data?.fullTime}</p>
        {payload.map((p: any, i: number) => (
          <p key={i} style={{ color: p.color }}>
            {p.name}: {p.value !== null ? `${p.value}°C` : 'N/A'}
          </p>
        ))}
      </div>
    );
  };

  return (
    <main className="relative min-h-screen px-6 py-10 text-neonCyan bg-[#050505]">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
        <header className="flex flex-col gap-3 border-b border-neonCyan/20 pb-6">
          <p className="text-xs uppercase tracking-[0.4em] text-neonMagenta font-bold">Lab Sector :: Sunroom</p>
          <h1 className="glow-text text-4xl md:text-6xl font-black tracking-tighter uppercase italic">Hybrid Lab Monitoring Grid</h1>
          <p className="max-w-2xl text-base text-cyan-200/60 font-mono">
            {stats ? `[SIGNAL STABLE] LAST SYNC: ${new Date(stats.timestamp).toLocaleTimeString()} UTC` : "[SIGNAL LOST] RECONNECTING..."}
          </p>
        </header>

        <div className="grid gap-8 lg:grid-cols-2">
          {/* MAC MINI CARD */}
          <section className="card-frame animate-pulseNeon rounded-2xl p-8 bg-black/40 border-neonCyan/30">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-3xl font-bold text-neonCyan flex items-center gap-3 italic">
                <Cpu className="w-8 h-8" /> MAC MINI
              </h2>
              <span className="px-3 py-1 rounded bg-neonCyan/10 border border-neonCyan/40 text-[10px] uppercase tracking-widest font-bold">Master Node</span>
            </div>
            
            <div className="space-y-8">
              <StatBar label="CPU LOAD" value={stats?.mac.cpu.usage} unit="%" percent={stats?.mac.cpu.usage} />
              <StatBar label="MEMORY" value={formatBytes(stats?.mac.memory.used)} subValue={formatBytes(stats?.mac.memory.total)} percent={getPercent(stats?.mac.memory.used ?? null, stats?.mac.memory.total ?? null)} />
              <div className="grid grid-cols-2 gap-4">
                <MiniStat label="TEMP" value={stats?.mac.cpu.temp ? `${stats.mac.cpu.temp.toFixed(1)}°C` : "--"} icon={<Thermometer className="w-4 h-4 text-neonMagenta"/>} />
                <MiniStat label="UPTIME" value={stats ? formatUptime(stats.mac.uptime.seconds) : "--"} icon={<Activity className="w-4 h-4 text-neonMagenta"/>} />
              </div>
              <button
                onClick={() => triggerHeat("mac")}
                disabled={heatingLoading === "mac"}
                className={`w-full py-3 rounded-xl font-bold uppercase tracking-widest text-sm flex items-center justify-center gap-2 transition ${
                  heatingStatus.mac 
                    ? "bg-orange-500/20 border border-orange-500/50 text-orange-400 hover:bg-red-500/20 hover:border-red-500/50 hover:text-red-400" 
                    : "bg-neonCyan/10 border border-neonCyan/30 text-neonCyan hover:bg-neonCyan/20"
                }`}
              >
                <Flame className="w-4 h-4" />
                {heatingLoading === "mac" ? "..." : heatingStatus.mac ? "🔥 Stop Heating" : "Boost Heat"}
              </button>
            </div>
          </section>

          {/* LENOVO CARD */}
          <section className="card-frame rounded-2xl p-8 bg-black/40 border-neonMagenta/30">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-3xl font-bold text-neonMagenta flex items-center gap-3 italic">
                <Cpu className="w-8 h-8" /> LENOVO U31
              </h2>
              <span className="px-3 py-1 rounded bg-neonMagenta/10 border border-neonMagenta/40 text-[10px] uppercase tracking-widest font-bold text-neonMagenta">Ubuntu Node</span>
            </div>
            
            {stats?.lenovo ? (
              <div className="space-y-8">
                <StatBar label="CPU LOAD" value={stats.lenovo.cpu.usage} unit="%" percent={stats.lenovo.cpu.usage} color="bg-neonMagenta" />
                <StatBar label="MEMORY" value={formatBytes(stats.lenovo.memory.used)} subValue={formatBytes(stats.lenovo.memory.total)} percent={getPercent(stats.lenovo.memory.used, stats.lenovo.memory.total)} color="bg-neonMagenta" />
                <div className="grid grid-cols-2 gap-4">
                  <MiniStat 
                    label="TEMP" 
                    value={`${stats.lenovo.cpu.temp?.toFixed(1)}°C`} 
                    icon={<Thermometer className="w-4 h-4 text-neonCyan"/>} 
                    alert={Number(stats.lenovo.cpu.temp) < 10}
                  />
                  <MiniStat label="UPTIME" value={formatUptime(stats.lenovo.uptime.seconds)} icon={<Activity className="w-4 h-4 text-neonCyan"/>} />
                </div>
                <button
                  onClick={() => triggerHeat("lenovo")}
                  disabled={heatingLoading === "lenovo"}
                  className={`w-full py-3 rounded-xl font-bold uppercase tracking-widest text-sm flex items-center justify-center gap-2 transition ${
                    heatingStatus.lenovo 
                      ? "bg-orange-500/20 border border-orange-500/50 text-orange-400 hover:bg-red-500/20 hover:border-red-500/50 hover:text-red-400" 
                      : "bg-neonMagenta/10 border border-neonMagenta/30 text-neonMagenta hover:bg-neonMagenta/20"
                  }`}
                >
                  <Flame className="w-4 h-4" />
                  {heatingLoading === "lenovo" ? "..." : heatingStatus.lenovo ? "🔥 Stop Heating" : "Boost Heat"}
                </button>
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-neonMagenta animate-pulse font-mono tracking-widest">
                [ OFFLINE ]
              </div>
            )}
          </section>
        </div>

        {/* STORAGE GRID */}
        <section className="grid gap-8 md:grid-cols-2">
           <div className="card-frame rounded-2xl p-6 border-neonCyan/20">
              <h3 className="text-xl font-bold text-neonCyan mb-4 flex items-center gap-2">
                <HardDrive className="w-5 h-5" /> SYSTEM STORAGE
              </h3>
              <div className="space-y-4">
                <StorageItem label="MAC SSD" used={stats?.mac.disk.used} total={stats?.mac.disk.total} />
                <StorageItem label="LENOVO NVME" used={stats?.lenovo?.disk.used} total={stats?.lenovo?.disk.total} />
              </div>
           </div>

           <div className="card-frame rounded-2xl p-6 border-blue-500/30 shadow-[0_0_15px_rgba(59,130,246,0.2)]">
              <h3 className="text-xl font-bold text-blue-400 mb-4 flex items-center gap-2">
                <HardDrive className="w-5 h-5" /> EXTERNAL ARCHIVE
              </h3>
              <div className="p-4 bg-blue-950/20 rounded-xl border border-blue-500/20">
                <div className="flex justify-between items-end mb-2">
                  <span className="text-sm font-bold text-blue-300 tracking-tighter">DATA POOL (14TB)</span>
                  <span className="text-xs text-blue-400 font-mono">
                    {stats?.lenovo ? getPercent(stats.lenovo.ext_disk?.used ?? null, stats.lenovo.ext_disk?.total ?? null) : 0}%
                  </span>
                </div>
                <div className="h-3 w-full bg-blue-950/50 rounded-full overflow-hidden border border-blue-500/30">
                  <div 
                    className="h-full bg-blue-500 shadow-[0_0_10px_#3b82f6] transition-all duration-1000"
                    style={{ width: `${stats?.lenovo ? getPercent(stats.lenovo.ext_disk?.used ?? null, stats.lenovo.ext_disk?.total ?? null) : 0}%` }}
                  />
                </div>
                <div className="mt-3 flex justify-between text-[10px] font-mono text-blue-300/60 uppercase">
                  <span>Used: {stats?.lenovo ? formatBytes(stats.lenovo.ext_disk?.used) : "--"}</span>
                  <span>Total: {stats?.lenovo ? formatBytes(stats.lenovo.ext_disk?.total) : "--"}</span>
                </div>
              </div>
              <div className={`mt-4 p-3 rounded-xl border flex items-center gap-3 ${stats?.lenovo?.ext_disk?.temp !== null && stats?.lenovo?.ext_disk?.temp !== undefined && stats.lenovo.ext_disk.temp < 15 ? 'bg-cyan-950/30 border-cyan-400/40 animate-pulse' : 'bg-blue-950/20 border-blue-500/20'}`}>
                <Thermometer className={`w-5 h-5 ${stats?.lenovo?.ext_disk?.temp !== null && stats?.lenovo?.ext_disk?.temp !== undefined && stats.lenovo.ext_disk.temp < 15 ? 'text-cyan-400' : 'text-blue-400'}`} />
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-blue-300/50">HDD TEMP</p>
                  <p className={`text-lg font-mono font-bold ${stats?.lenovo?.ext_disk?.temp !== null && stats?.lenovo?.ext_disk?.temp !== undefined && stats.lenovo.ext_disk.temp < 15 ? 'text-cyan-400' : 'text-blue-300'}`}>
                    {stats?.lenovo?.ext_disk?.temp !== null && stats?.lenovo?.ext_disk?.temp !== undefined ? `${stats.lenovo.ext_disk.temp}°C` : '--'} 
                    {stats?.lenovo?.ext_disk?.temp !== null && stats?.lenovo?.ext_disk?.temp !== undefined && stats.lenovo.ext_disk.temp < 15 && ' ❄️'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => triggerHeat("hdd")}
                disabled={heatingLoading === "hdd"}
                className={`mt-4 w-full py-3 rounded-xl font-bold uppercase tracking-widest text-sm flex items-center justify-center gap-2 transition ${
                  heatingStatus.hdd 
                    ? "bg-orange-500/20 border border-orange-500/50 text-orange-400 hover:bg-red-500/20 hover:border-red-500/50 hover:text-red-400" 
                    : "bg-blue-500/10 border border-blue-500/30 text-blue-400 hover:bg-blue-500/20"
                }`}
              >
                <Flame className="w-4 h-4" />
                {heatingLoading === "hdd" ? "..." : heatingStatus.hdd ? "🔥 Stop Heating" : "Boost Heat"}
              </button>
           </div>
        </section>

        {/* TEMPERATURE HISTORY CHART */}
        <section className="card-frame rounded-2xl p-6 bg-black/60 border-emerald-500/20">
          <div className="flex items-center justify-between mb-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-bold text-emerald-400 italic flex items-center gap-2">
                <TrendingUp className="w-5 h-5" /> TEMPERATURE HISTORY
              </h2>
              <p className="text-[10px] text-emerald-300/50 font-mono">
                {history.length > 0 ? `${history.length} readings | Last 48h` : 'Collecting data...'} 
                {(zoomLeft !== null) && ' | ZOOMED - Click Reset to see all'}
              </p>
            </div>
            <div className="flex gap-2">
              {zoomLeft !== null && (
                <button
                  onClick={resetZoom}
                  className="px-4 py-1 text-xs border border-emerald-500/30 rounded-lg hover:bg-emerald-500/10 transition font-bold uppercase tracking-widest text-emerald-400"
                >
                  Reset
                </button>
              )}
              <button
                onClick={() => setChartExpanded(true)}
                className="px-4 py-1 text-xs border border-emerald-500/30 rounded-lg hover:bg-emerald-500/10 transition font-bold uppercase tracking-widest text-emerald-400"
              >
                Expand
              </button>
            </div>
          </div>
          <div className="h-64 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                  <XAxis 
                    dataKey="time" 
                    stroke="#4ade80" 
                    fontSize={10}
                    tickLine={false}
                    interval="preserveStartEnd"
                  />
                  <YAxis 
                    stroke="#4ade80" 
                    fontSize={10}
                    tickLine={false}
                    domain={['auto', 'auto']}
                    tickFormatter={(v) => `${v}°`}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend 
                    wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }}
                  />
                  <ReferenceLine y={15} stroke="#22d3ee" strokeDasharray="5 5" label={{ value: 'Cold', fill: '#22d3ee', fontSize: 10 }} />
                  <ReferenceLine y={10} stroke="#ef4444" strokeDasharray="5 5" label={{ value: 'Freeze', fill: '#ef4444', fontSize: 10 }} />
                  <Line 
                    type="natural" 
                    dataKey="mac_temp" 
                    name="Mac Mini" 
                    stroke="#22d3ee" 
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                  <Line 
                    type="natural" 
                    dataKey="lenovo_temp" 
                    name="Lenovo" 
                    stroke="#f0abfc" 
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                  <Line 
                    type="natural" 
                    dataKey="hdd_temp" 
                    name="HDD" 
                    stroke="#60a5fa" 
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                    connectNulls
                  />
                  {refAreaLeft && refAreaRight && (
                    <ReferenceArea x1={refAreaLeft} x2={refAreaRight} strokeOpacity={0.3} fill="#4ade80" fillOpacity={0.2} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-emerald-400/50 font-mono text-sm">
                Collecting temperature data... Check back in a few minutes.
              </div>
            )}
          </div>
          <p className="mt-2 text-[10px] text-emerald-300/30 font-mono text-center">
            💡 Drag to zoom • Hover for readings
          </p>
        </section>

        {/* FEED SECTION */}
        <section className="card-frame rounded-2xl p-6 bg-black/60 border-neonCyan/10">
          <div className="flex items-center justify-between mb-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-xl font-bold text-neonMagenta italic flex items-center gap-2">
                <Activity className="w-5 h-5" /> NEURAL FEED
              </h2>
            </div>
            <button
              onClick={() => setFeedExpanded(true)}
              className="px-4 py-1 text-xs border border-neonCyan/30 rounded-lg hover:bg-neonCyan/10 transition font-bold uppercase tracking-widest"
            >
              Expand
            </button>
          </div>
          <div className="h-32 overflow-hidden rounded-xl bg-black/40 border border-neonCyan/5 p-4">
            <div className="animate-feed space-y-1 font-mono text-[10px] text-neonCyan/70">
              {feedLoop.map((line, index) => (
                <p key={`${line}-${index}`}>
                  <span className="text-neonMagenta mr-2">»</span> {line}
                </p>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Expanded Feed Modal */}
      {feedExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-xl p-4">
          <div className="relative h-full w-full max-w-5xl flex flex-col rounded-2xl border border-neonCyan/30 bg-black shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-neonCyan/20">
              <h2 className="text-2xl font-black text-neonMagenta italic uppercase tracking-tighter">System Log Stream</h2>
              <button onClick={() => setFeedExpanded(false)} className="p-2 hover:bg-neonMagenta/10 rounded-full transition text-neonMagenta"><X /></button>
            </div>
            <div className="flex-grow overflow-y-auto p-8 font-mono text-xs space-y-2">
                {feedLines.map((line, i) => (
                  <p key={i} className="text-neonCyan/80 break-all border-l-2 border-neonCyan/10 pl-4">{line}</p>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Expanded Chart Modal */}
      {chartExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-xl p-4">
          <div className="relative h-full w-full max-w-6xl flex flex-col rounded-2xl border border-emerald-500/30 bg-black shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-emerald-500/20">
              <div>
                <h2 className="text-2xl font-black text-emerald-400 italic uppercase tracking-tighter">Temperature History</h2>
                <p className="text-xs text-emerald-300/50 font-mono mt-1">
                  {history.length} readings | Drag to zoom | Hover for details
                  {zoomLeft !== null && ' | ZOOMED'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {zoomLeft !== null && (
                  <button 
                    onClick={resetZoom}
                    className="px-4 py-2 text-xs border border-emerald-500/30 rounded-lg hover:bg-emerald-500/10 transition font-bold uppercase tracking-widest text-emerald-400"
                  >
                    Reset Zoom
                  </button>
                )}
                <button 
                  onClick={() => setChartExpanded(false)} 
                  className="p-2 hover:bg-emerald-500/10 rounded-full transition text-emerald-400"
                >
                  <X />
                </button>
              </div>
            </div>
            <div className="flex-grow p-6">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={chartData}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
                  <XAxis 
                    dataKey="time" 
                    stroke="#4ade80" 
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis 
                    stroke="#4ade80" 
                    fontSize={11}
                    tickLine={false}
                    domain={['auto', 'auto']}
                    tickFormatter={(v) => `${v}°C`}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend 
                    wrapperStyle={{ fontSize: '12px', paddingTop: '20px' }}
                  />
                  <ReferenceLine y={15} stroke="#22d3ee" strokeDasharray="5 5" label={{ value: '15°C Cold Threshold', fill: '#22d3ee', fontSize: 11 }} />
                  <ReferenceLine y={10} stroke="#ef4444" strokeDasharray="5 5" label={{ value: '10°C Freeze Alert', fill: '#ef4444', fontSize: 11 }} />
                  <Line 
                    type="natural" 
                    dataKey="mac_temp" 
                    name="Mac Mini" 
                    stroke="#22d3ee" 
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#22d3ee' }}
                    activeDot={{ r: 6, fill: '#22d3ee' }}
                    isAnimationActive={false}
                    connectNulls
                  />
                  <Line 
                    type="natural" 
                    dataKey="lenovo_temp" 
                    name="Lenovo" 
                    stroke="#f0abfc" 
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#f0abfc' }}
                    activeDot={{ r: 6, fill: '#f0abfc' }}
                    isAnimationActive={false}
                    connectNulls
                  />
                  <Line 
                    type="natural" 
                    dataKey="hdd_temp" 
                    name="External HDD" 
                    stroke="#60a5fa" 
                    strokeWidth={2}
                    dot={{ r: 2, fill: '#60a5fa' }}
                    activeDot={{ r: 6, fill: '#60a5fa' }}
                    isAnimationActive={false}
                    connectNulls
                  />
                  {refAreaLeft && refAreaRight && (
                    <ReferenceArea x1={refAreaLeft} x2={refAreaRight} strokeOpacity={0.3} fill="#4ade80" fillOpacity={0.2} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function StatBar({ label, value, subValue, unit, percent, color = "bg-neonCyan" }: any) {
  return (
    <div>
      <div className="flex items-end justify-between mb-3">
        <span className="text-xs font-black tracking-[0.2em] text-cyan-300/50 uppercase">{label}</span>
        <span className="text-2xl font-mono font-bold leading-none">
          {value ?? "--"}{unit}
          {subValue && <span className="text-xs opacity-30 ml-2 font-normal">/ {subValue}</span>}
        </span>
      </div>
      <div className="h-3 w-full rounded-full bg-black/60 border border-white/5 overflow-hidden p-[2px]">
        <div
          className={`h-full rounded-full shadow-2xl transition-all duration-1000 ${color}`}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  );
}

function MiniStat({ label, value, icon, alert }: any) {
  return (
    <div className={`p-4 rounded-xl border border-white/5 bg-black/40 flex items-center gap-4 ${alert ? 'animate-pulse bg-red-950/20 border-red-500/30' : ''}`}>
      <div className="p-2 rounded-lg bg-black/60">{icon}</div>
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest opacity-40 leading-none mb-1">{label}</p>
        <p className={`text-sm font-mono font-bold ${alert ? 'text-red-400' : ''}`}>{value} {alert && "⚠️"}</p>
      </div>
    </div>
  );
}

function StorageItem({ label, used, total }: any) {
  const p = total ? Math.round((used / total) * 100) : 0;
  return (
    <div className="flex items-center gap-4">
      <span className="text-[10px] font-bold w-24 text-cyan-300/40 uppercase tracking-tighter">{label}</span>
      <div className="flex-grow h-1.5 bg-black/60 rounded-full overflow-hidden">
        <div className="h-full bg-neonCyan/40" style={{ width: `${p}%` }} />
      </div>
      <span className="text-[10px] font-mono opacity-40 w-10 text-right">{p}%</span>
    </div>
  )
}
