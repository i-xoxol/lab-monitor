#!/usr/bin/env node
/**
 * CPU Warmer - Keeps Mac Mini warm in cold environments
 * Starts CPU load when temp drops below LOW_THRESHOLD
 * Stops when temp rises above HIGH_THRESHOLD
 */

const si = require('systeminformation');
const { spawn } = require('child_process');

const LOW_THRESHOLD = 15;   // Start warming below this (°C)
const HIGH_THRESHOLD = 20;  // Stop warming above this (°C)
const CHECK_INTERVAL = 10000; // Check every 10 seconds
const NUM_CORES = 4; // Number of CPU stress processes to spawn

let warmingProcesses = [];
let isWarming = false;

function startWarming() {
  if (isWarming) return;
  
  console.log(`🔥 [${new Date().toISOString()}] COLD DETECTED - Starting CPU warmer (${NUM_CORES} cores)`);
  isWarming = true;
  
  for (let i = 0; i < NUM_CORES; i++) {
    // Use 'yes' piped to /dev/null for simple CPU burn
    const proc = spawn('yes', [], { stdio: ['ignore', 'pipe', 'ignore'] });
    proc.stdout.on('data', () => {}); // Consume output
    proc.stdout.pipe(process.stdout, { end: false });
    proc.stdout.unpipe(process.stdout);
    proc.stdout.resume(); // Just drain it
    warmingProcesses.push(proc);
  }
}

function stopWarming() {
  if (!isWarming) return;
  
  console.log(`❄️ [${new Date().toISOString()}] WARM ENOUGH - Stopping CPU warmer`);
  isWarming = false;
  
  warmingProcesses.forEach(proc => {
    proc.kill('SIGTERM');
  });
  warmingProcesses = [];
}

async function checkTemp() {
  try {
    const temp = await si.cpuTemperature();
    const currentTemp = temp.main || 0;
    
    const status = isWarming ? '🔥 WARMING' : '❄️ IDLE';
    console.log(`[${new Date().toISOString()}] Temp: ${currentTemp}°C | ${status}`);
    
    if (currentTemp < LOW_THRESHOLD && !isWarming) {
      startWarming();
    } else if (currentTemp >= HIGH_THRESHOLD && isWarming) {
      stopWarming();
    }
  } catch (err) {
    console.error('Temp check failed:', err.message);
  }
}

// Cleanup on exit
process.on('SIGINT', () => {
  console.log('\nShutting down CPU warmer...');
  stopWarming();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopWarming();
  process.exit(0);
});

console.log(`🌡️ CPU Warmer started`);
console.log(`   Low threshold: ${LOW_THRESHOLD}°C (start warming)`);
console.log(`   High threshold: ${HIGH_THRESHOLD}°C (stop warming)`);
console.log(`   Cores to use: ${NUM_CORES}`);
console.log('');

// Initial check
checkTemp();

// Periodic check
setInterval(checkTemp, CHECK_INTERVAL);
