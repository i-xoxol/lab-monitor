import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const HISTORY_FILE = path.join(process.cwd(), "temp-history.json");

export async function GET() {
  try {
    if (!fs.existsSync(HISTORY_FILE)) {
      return NextResponse.json({ history: [] });
    }
    const data = fs.readFileSync(HISTORY_FILE, "utf8");
    const history = JSON.parse(data);
    return NextResponse.json({ history });
  } catch (err) {
    console.error("Failed to read history:", err);
    return NextResponse.json({ history: [], error: "Failed to read history" });
  }
}
