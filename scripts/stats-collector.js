const si = require('systeminformation');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

process.env.PATH = (process.env.PATH || '') + ':/usr/sbin:/usr/bin:/sbin:/bin';

const STATS_FILE = path.join(__dirname, '../stats.json');
const HISTORY_FILE = path.join(__dirname, '../temp-history.json');
const ALERTS_LOG = path.join(__dirname, '../alerts.log');
const SSH_KEY = '/Users/igorx/.ssh/digor_deploy_key';
const UBUNTU_HOST = 'igorx@192.168.4.94';

const HISTORY_RETENTION_MS = 48 * 60 * 60 * 1000; // 48 hours
const HISTORY_INTERVAL_MS = 60 * 1000; // Save history every 60 seconds
let lastHistorySave = 0;

async function collectStats() {
  try {
    const [load, temp, mem, fsSize, time, diskLayout] = await Promise.all([
      si.currentLoad(),
      si.cpuTemperature(),
      si.mem(),
      si.fsSize(),
      si.time(),
      si.diskLayout()
    ]);

    const rootDisk = fsSize.find((disk) => disk.mount === "/") ?? fsSize[0];
    const layout = diskLayout[0];

    const macStats = {
      cpu: { usage: load.currentLoad, temp: temp.main || 0 },
      memory: { total: mem.total, used: mem.total - mem.available, free: mem.available },
      disk: { total: rootDisk?.size ?? null, used: rootDisk?.used ?? null, available: rootDisk ? rootDisk.size - rootDisk.used : null, health: layout?.smartStatus ?? layout?.status ?? "unknown" },
      uptime: { seconds: time.uptime }
    };

    let ubuntuStats = null;
    try {
      // Use a more robust approach: base64 encode the command to avoid any shell interpretation locally
      const cmd = `
        U_LOAD=$(cat /proc/loadavg | awk '{print $1}')
        U_TEMP=$(sensors 2>/dev/null | grep 'Package id 0' | awk '{print $4}' | sed 's/+//;s/°C//' || echo 0)
        U_MEM_U=$(free -b | awk '/Mem:/ {print $3}')
        U_MEM_T=$(free -b | awk '/Mem:/ {print $2}')
        U_DISK_U=$(df -B1 / | awk 'NR==2 {print $3}')
        U_DISK_T=$(df -B1 / | awk 'NR==2 {print $2}')

        EXT_DEV="/dev/sdc"
        EXT_PART_DEV="/dev/sdc1"
        EXT_MOUNT=$(lsblk -nr -o MOUNTPOINT "$EXT_PART_DEV" | head -n1)

        if [ -n "$EXT_MOUNT" ]; then
          U_EXT_U=$(df -B1 "$EXT_MOUNT" | awk 'NR==2 {print $3}')
          U_EXT_T=$(df -B1 "$EXT_MOUNT" | awk 'NR==2 {print $2}')
        else
          U_EXT_U=""
          U_EXT_T=""
        fi

        U_UPTIME=$(cat /proc/uptime | awk '{print $1}')
        U_HDD_TEMP=$(sudo smartctl -A "$EXT_DEV" 2>/dev/null | awk '/Temperature_Celsius/{print $10; exit}')
        echo "$U_LOAD|$U_TEMP|$U_MEM_U|$U_MEM_T|$U_DISK_U|$U_DISK_T|$U_EXT_U|$U_EXT_T|$U_UPTIME|$U_HDD_TEMP"
      `;
      const encodedCmd = Buffer.from(cmd).toString('base64');
      const output = execSync(`ssh -i ${SSH_KEY} -o ConnectTimeout=5 ${UBUNTU_HOST} "echo ${encodedCmd} | base64 -d | bash"`).toString().trim();
      
      const parts = output.split('|');
      if (parts.length >= 9) {
        const extUsed = parseInt(parts[6]);
        const extTotal = parseInt(parts[7]);
        const extTemp = parseInt(parts[9]);
        ubuntuStats = {
          cpu: { usage: parseFloat(parts[0]) * 10, temp: parseFloat(parts[1]) }, 
          memory: { used: parseInt(parts[2]), total: parseInt(parts[3]) },
          disk: { used: parseInt(parts[4]), total: parseInt(parts[5]) },
          ext_disk: { used: Number.isNaN(extUsed) ? null : extUsed, total: Number.isNaN(extTotal) ? null : extTotal, temp: Number.isNaN(extTemp) ? null : extTemp },
          uptime: { seconds: parseFloat(parts[8]) }
        };
      }
    } catch (remoteErr) {
      console.error('Remote stats collection failed:', remoteErr.message);
    }

    const finalStats = { mac: macStats, lenovo: ubuntuStats, timestamp: Date.now() };
    fs.writeFileSync(STATS_FILE, JSON.stringify(finalStats, null, 2));
    checkThresholds(finalStats);
    saveHistory(finalStats);
  } catch (err) {
    console.error('Primary collection loop failed:', err);
  }
}

let lastAlertTime = {};
const ALERT_COOLDOWN = 1000 * 60 * 60; // 1 hour cooldown per alert type

function checkThresholds(stats) {
  const alerts = [];
  const now = Date.now();
  
  // Mac temperature check (this is in the cold sunroom!)
  if (stats.mac.cpu.temp !== null && stats.mac.cpu.temp < 10 && stats.mac.cpu.temp > -50) {
    const key = 'mac_temp';
    if (!lastAlertTime[key] || (now - lastAlertTime[key] > ALERT_COOLDOWN)) {
      alerts.push(`❄️ CRITICAL: Mac Mini Temp is ${stats.mac.cpu.temp}°C (Sunroom freezing!)`);
      lastAlertTime[key] = now;
    }
  }
  
  // Lenovo temperature check
  if (stats.lenovo && stats.lenovo.cpu.temp < 10 && stats.lenovo.cpu.temp > -50) {
    const key = 'lenovo_temp';
    if (!lastAlertTime[key] || (now - lastAlertTime[key] > ALERT_COOLDOWN)) {
      alerts.push(`❄️ CRITICAL: Lenovo Temp is ${stats.lenovo.cpu.temp}°C (Sunroom freezing!)`);
      lastAlertTime[key] = now;
    }
  }
  
  // External HDD capacity check
  if (stats.lenovo && stats.lenovo.ext_disk) {
    const extDiskUsage = (stats.lenovo.ext_disk.used / stats.lenovo.ext_disk.total) * 100;
    if (extDiskUsage > 95) {
      const key = 'ext_disk';
      if (!lastAlertTime[key] || (now - lastAlertTime[key] > ALERT_COOLDOWN)) {
        alerts.push(`💽 WARNING: External HDD is ${extDiskUsage.toFixed(1)}% full`);
        lastAlertTime[key] = now;
      }
    }
    
    // External HDD temperature check (freezing is bad for HDDs!)
    if (stats.lenovo.ext_disk.temp !== null && stats.lenovo.ext_disk.temp < 10 && stats.lenovo.ext_disk.temp > -50) {
      const key = 'hdd_temp';
      if (!lastAlertTime[key] || (now - lastAlertTime[key] > ALERT_COOLDOWN)) {
        alerts.push(`❄️ CRITICAL: External HDD Temp is ${stats.lenovo.ext_disk.temp}°C (Too cold for HDD!)`);
        lastAlertTime[key] = now;
      }
    }
  }
  
  // Mac disk check
  if (stats.mac.disk.total) {
    const macDiskUsage = (stats.mac.disk.used / stats.mac.disk.total) * 100;
    if (macDiskUsage > 95) {
      const key = 'mac_disk';
      if (!lastAlertTime[key] || (now - lastAlertTime[key] > ALERT_COOLDOWN)) {
        alerts.push(`💽 WARNING: Mac SSD is ${macDiskUsage.toFixed(1)}% full`);
        lastAlertTime[key] = now;
      }
    }
  }
  
  // Write alerts if any triggered
  if (alerts.length > 0) {
    const logLine = `[${new Date().toISOString()}] ${alerts.join(' | ')}\n`;
    fs.appendFileSync(ALERTS_LOG, logLine);
    console.log('ALERT:', logLine.trim());
  }
}

function saveHistory(stats) {
  const now = Date.now();
  
  // Only save history every HISTORY_INTERVAL_MS
  if (now - lastHistorySave < HISTORY_INTERVAL_MS) return;
  lastHistorySave = now;
  
  let history = [];
  try {
    if (fs.existsSync(HISTORY_FILE)) {
      history = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    }
  } catch (err) {
    console.error('Failed to read history file:', err.message);
    history = [];
  }
  
  // Add new data point
  const dataPoint = {
    timestamp: now,
    mac_temp: stats.mac?.cpu?.temp ?? null,
    lenovo_temp: stats.lenovo?.cpu?.temp ?? null,
    hdd_temp: stats.lenovo?.ext_disk?.temp ?? null
  };
  history.push(dataPoint);
  
  // Prune old entries (older than 48 hours)
  const cutoff = now - HISTORY_RETENTION_MS;
  history = history.filter(h => h.timestamp > cutoff);
  
  // Write back
  try {
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
  } catch (err) {
    console.error('Failed to write history file:', err.message);
  }
}

console.log('Hybrid Lab Stats collector started...');
console.log(`History retention: 48 hours, interval: 60 seconds`);
setInterval(collectStats, 10000);
collectStats();
