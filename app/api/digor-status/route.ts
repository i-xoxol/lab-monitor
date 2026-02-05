import { NextRequest, NextResponse } from "next/server";
import { readFile, writeFile } from "node:fs/promises";

export const runtime = "nodejs";

const STATUS_PATH = "/Users/igorx/clawd/apps/cyber-mini/digor-status.json";

interface DIgorStatus {
  currentTask: string | null;
  lastUpdate: string;
  recentActions: string[];
}

async function getStatus(): Promise<DIgorStatus> {
  try {
    const content = await readFile(STATUS_PATH, "utf8");
    return JSON.parse(content);
  } catch {
    return {
      currentTask: null,
      lastUpdate: new Date().toISOString(),
      recentActions: []
    };
  }
}

async function saveStatus(status: DIgorStatus): Promise<void> {
  await writeFile(STATUS_PATH, JSON.stringify(status, null, 2));
}

// GET current status
export async function GET() {
  const status = await getStatus();
  return NextResponse.json(status);
}

// POST to update status
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const current = await getStatus();
    
    const updated: DIgorStatus = {
      currentTask: body.currentTask ?? current.currentTask,
      lastUpdate: new Date().toISOString(),
      recentActions: current.recentActions
    };
    
    // Add new action to history
    if (body.action) {
      updated.recentActions = [
        ...current.recentActions.slice(-9),
        `[${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}] ${body.action}`
      ];
    }
    
    // Clear task if requested
    if (body.clearTask) {
      updated.currentTask = null;
    }
    
    await saveStatus(updated);
    return NextResponse.json({ success: true, status: updated });
  } catch (error) {
    return NextResponse.json({ error: "Failed to update status" }, { status: 500 });
  }
}
