import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const statsPath = path.join(process.cwd(), "stats.json");
    if (!fs.existsSync(statsPath)) {
      return NextResponse.json({ error: "Stats not ready" }, { status: 503 });
    }
    const data = fs.readFileSync(statsPath, "utf-8");
    return NextResponse.json(JSON.parse(data));
  } catch (err) {
    return NextResponse.json({ error: "Failed to read stats" }, { status: 500 });
  }
}
