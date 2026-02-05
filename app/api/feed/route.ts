import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";

export const runtime = "nodejs";

const HIVE_API = "http://localhost:3000/api";
const STATUS_PATH = "/Users/igorx/clawd/apps/cyber-mini/digor-status.json";

interface Task {
  id: string;
  title: string;
  status: "OPEN" | "ASSIGNED" | "COMPLETED";
  assignee: string | null;
  updatedAt: string;
}

interface DIgorStatus {
  currentTask: string | null;
  lastUpdate: string;
  recentActions: string[];
}

async function fetchTasks(): Promise<Task[]> {
  try {
    const response = await fetch(`${HIVE_API}/tasks`, { 
      cache: "no-store",
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) return [];
    return await response.json();
  } catch {
    return [];
  }
}

async function getDIgorStatus(): Promise<DIgorStatus | null> {
  try {
    const content = await readFile(STATUS_PATH, "utf8");
    return JSON.parse(content);
  } catch {
    return null;
  }
}

function formatTimestamp(date: Date): string {
  return date.toLocaleTimeString("en-US", { 
    hour: "2-digit", 
    minute: "2-digit", 
    second: "2-digit",
    hour12: false 
  });
}

export async function GET() {
  const lines: string[] = [];
  const now = new Date();
  
  // Header
  lines.push(`[${formatTimestamp(now)}] NEURAL FEED SYNC ACTIVE`);
  lines.push("─".repeat(40));
  
  // dIgor Status Section
  const digorStatus = await getDIgorStatus();
  if (digorStatus) {
    lines.push("");
    lines.push("◆ DIGOR STATUS");
    if (digorStatus.currentTask) {
      lines.push(`  ACTIVE: ${digorStatus.currentTask}`);
    } else {
      lines.push("  STATUS: Idle / Monitoring");
    }
    if (digorStatus.recentActions?.length > 0) {
      lines.push("  RECENT:");
      digorStatus.recentActions.slice(-3).forEach(action => {
        lines.push(`    → ${action}`);
      });
    }
  } else {
    lines.push("");
    lines.push("◆ DIGOR STATUS");
    lines.push("  STATUS: Online / Ready");
  }
  
  // Task Summary Section
  const tasks = await fetchTasks();
  
  if (tasks.length > 0) {
    const completed = tasks.filter(t => t.status === "COMPLETED");
    const assigned = tasks.filter(t => t.status === "ASSIGNED");
    const open = tasks.filter(t => t.status === "OPEN");
    
    lines.push("");
    lines.push("─".repeat(40));
    lines.push("◆ HIVE TASK MATRIX");
    lines.push(`  OPEN: ${open.length} | ASSIGNED: ${assigned.length} | DONE: ${completed.length}`);
    
    // Recent completed tasks
    if (completed.length > 0) {
      lines.push("");
      lines.push("◆ RECENTLY COMPLETED");
      const recentCompleted = completed
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 5);
      recentCompleted.forEach(task => {
        const date = new Date(task.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" });
        lines.push(`  ✓ [${date}] ${task.title}`);
      });
    }
    
    // Currently assigned (active work)
    if (assigned.length > 0) {
      lines.push("");
      lines.push("◆ IN PROGRESS");
      assigned.slice(0, 5).forEach(task => {
        const who = task.assignee || "???";
        lines.push(`  ▶ ${task.title} (@${who})`);
      });
    }
    
    // Open tasks waiting
    if (open.length > 0) {
      lines.push("");
      lines.push("◆ AWAITING VOLUNTEERS");
      open.slice(0, 5).forEach(task => {
        lines.push(`  ○ ${task.title}`);
      });
    }
  } else {
    lines.push("");
    lines.push("◆ HIVE CONNECTION");
    lines.push("  STATUS: Offline or no tasks");
  }
  
  // System pulse
  lines.push("");
  lines.push("─".repeat(40));
  lines.push(`[${formatTimestamp(now)}] QUANTUM PULSE STABLE`);
  lines.push(`[${formatTimestamp(now)}] MONITORING GRID ONLINE`);
  
  return NextResponse.json({ lines });
}
