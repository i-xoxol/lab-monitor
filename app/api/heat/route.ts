import { NextResponse } from "next/server";
import { exec, spawn } from "child_process";
import { promisify } from "util";

export const dynamic = "force-dynamic";

const execAsync = promisify(exec);

const SSH_KEY = "/Users/igorx/.ssh/digor_deploy_key";
const UBUNTU_HOST = "igorx@192.168.4.94";
const HEAT_DURATION_MS = 5 * 60 * 1000; // 5 minutes

// Track active heating processes
const activeHeaters: Record<string, { pid?: number; timeout?: NodeJS.Timeout }> = {};

function sshCommand(cmd: string): string {
  return `ssh -i ${SSH_KEY} -o ConnectTimeout=5 ${UBUNTU_HOST} "${cmd}"`;
}

export async function POST(request: Request) {
  try {
    const { device } = await request.json();
    
    if (!device || !["mac", "lenovo", "hdd"].includes(device)) {
      return NextResponse.json({ error: "Invalid device" }, { status: 400 });
    }

    // Check if already heating
    if (activeHeaters[device]) {
      return NextResponse.json({ 
        success: false, 
        message: `${device} is already heating` 
      });
    }

    let message = "";

    switch (device) {
      case "mac": {
        // Start 4 CPU stress processes on Mac
        const procs: any[] = [];
        for (let i = 0; i < 4; i++) {
          const proc = spawn("yes", [], { stdio: "ignore", detached: true });
          proc.unref();
          procs.push(proc);
        }
        
        activeHeaters[device] = {
          timeout: setTimeout(() => {
            procs.forEach(p => p.kill("SIGTERM"));
            delete activeHeaters[device];
            console.log("Mac heating stopped after 5 minutes");
          }, HEAT_DURATION_MS)
        };
        
        message = "Mac CPU heating started for 5 minutes";
        break;
      }
      
      case "lenovo": {
        // Start CPU stress on Lenovo via SSH
        const stressCmd = `nohup bash -c 'for i in 1 2 3 4; do yes > /dev/null & done; sleep 300; pkill -f "yes"' > /dev/null 2>&1 &`;
        await execAsync(sshCommand(stressCmd));
        
        activeHeaters[device] = {
          timeout: setTimeout(async () => {
            try {
              await execAsync(sshCommand('pkill -f "yes" 2>/dev/null || true'));
            } catch (e) {}
            delete activeHeaters[device];
            console.log("Lenovo heating stopped after 5 minutes");
          }, HEAT_DURATION_MS)
        };
        
        message = "Lenovo CPU heating started for 5 minutes";
        break;
      }
      
      case "hdd": {
        // Start disk I/O on HDD via SSH
        const hddCmd = `nohup bash -c 'for i in {1..60}; do dd if=/dev/urandom of=/mnt/data/.manual-heat bs=1M count=256 conv=fdatasync 2>/dev/null; sleep 5; done; rm -f /mnt/data/.manual-heat' > /dev/null 2>&1 &`;
        await execAsync(sshCommand(hddCmd));
        
        activeHeaters[device] = {
          timeout: setTimeout(async () => {
            try {
              await execAsync(sshCommand('pkill -f "dd if=/dev/urandom of=/mnt/data/.manual-heat" 2>/dev/null; rm -f /mnt/data/.manual-heat 2>/dev/null || true'));
            } catch (e) {}
            delete activeHeaters[device];
            console.log("HDD heating stopped after 5 minutes");
          }, HEAT_DURATION_MS)
        };
        
        message = "HDD disk I/O heating started for 5 minutes";
        break;
      }
    }

    return NextResponse.json({ success: true, message, duration: "5 minutes" });
  } catch (err: any) {
    console.error("Heat API error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function GET() {
  // Return status of active heaters
  const status = {
    mac: !!activeHeaters["mac"],
    lenovo: !!activeHeaters["lenovo"],
    hdd: !!activeHeaters["hdd"]
  };
  return NextResponse.json(status);
}

export async function DELETE(request: Request) {
  try {
    const { device } = await request.json();
    
    if (!device || !["mac", "lenovo", "hdd"].includes(device)) {
      return NextResponse.json({ error: "Invalid device" }, { status: 400 });
    }

    if (!activeHeaters[device]) {
      return NextResponse.json({ success: false, message: `${device} is not heating` });
    }

    // Clear the timeout
    if (activeHeaters[device].timeout) {
      clearTimeout(activeHeaters[device].timeout);
    }

    switch (device) {
      case "mac": {
        // Kill all yes processes on Mac
        try {
          await execAsync("pkill -f 'yes' 2>/dev/null || true");
        } catch (e) {}
        break;
      }
      
      case "lenovo": {
        // Kill yes processes on Lenovo
        try {
          await execAsync(sshCommand('pkill -f "yes" 2>/dev/null || true'));
        } catch (e) {}
        break;
      }
      
      case "hdd": {
        // Kill dd processes and clean up temp file
        try {
          await execAsync(sshCommand('pkill -f "dd if=/dev/urandom of=/mnt/data/.manual-heat" 2>/dev/null; rm -f /mnt/data/.manual-heat 2>/dev/null || true'));
        } catch (e) {}
        break;
      }
    }

    delete activeHeaters[device];
    return NextResponse.json({ success: true, message: `${device} heating stopped` });
  } catch (err: any) {
    console.error("Heat stop API error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
