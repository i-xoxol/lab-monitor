#!/usr/bin/env node
/**
 * HDD Warmer - Keeps External HDD warm in cold environments
 * Starts disk I/O when temp drops below LOW_THRESHOLD
 * Stops when temp rises above HIGH_THRESHOLD
 */

const { execSync, spawn } = require('child_process');
const path = require('path');

const LOW_THRESHOLD = 15;   // Start warming below this (°C)
const HIGH_THRESHOLD = 18;  // Stop warming above this (°C)
const CHECK_INTERVAL = 30000; // Check every 30 seconds
const TEMP_FILE = '/mnt/data/.hdd-warmer-temp';
const BLOCK_SIZE = '1M';
const BLOCK_COUNT = 50; // 50MB writes

const SSH_KEY = '/Users/igorx/.ssh/digor_deploy_key';
const UBUNTU_HOST = 'igorx@192.168.4.94';

let warmingProcess = null;
let isWarming = false;

function sshExec(cmd) {
  try {
    return execSync(`ssh -i ${SSH_KEY} -o ConnectTimeout=5 ${UBUNTU_HOST} "${cmd}"`, { encoding: 'utf8' }).trim();
  } catch (err) {
    console.error('SSH command failed:', err.message);
    return null;
  }
}

function getHddTemp() {
  const output = sshExec("sudo smartctl -A /dev/sdc 2>/dev/null | awk '/Temperature_Celsius/{print $10; exit}'");
  if (output) {
    const temp = parseInt(output, 10);
    return isNaN(temp) ? null : temp;
  }
  return null;
}

function startWarming() {
  if (isWarming) return;
  
  console.log(`🔥 [${new Date().toISOString()}] HDD COLD - Starting disk I/O warmer`);
  
  // Clean up any orphaned loops first
  sshExec(`pkill -f "dd if=/dev/zero of=${TEMP_FILE}" 2>/dev/null || true`);
  
  isWarming = true;
  
  // Start continuous write loop on remote server (Lighter: 50MB every 30s)
  const warmCmd = `while true; do dd if=/dev/zero of=${TEMP_FILE} bs=${BLOCK_SIZE} count=${BLOCK_COUNT} conv=fdatasync 2>/dev/null; sleep 30; done`;
  
  warmingProcess = spawn('ssh', [
    '-i', SSH_KEY,
    '-o', 'ConnectTimeout=5',
    UBUNTU_HOST,
    warmCmd
  ], { stdio: 'ignore', detached: true });
  
  warmingProcess.unref();
  console.log(`   Writing ${BLOCK_COUNT}MB blocks to ${TEMP_FILE} every 30s`);
}

function stopWarming() {
  if (!isWarming) return;
  
  console.log(`❄️ [${new Date().toISOString()}] HDD WARM - Stopping disk I/O warmer`);
  isWarming = false;
  
  // Kill remote dd processes and clean up
  sshExec(`pkill -f "dd if=/dev/zero of=${TEMP_FILE}" 2>/dev/null; rm -f ${TEMP_FILE} 2>/dev/null`);
  
  if (warmingProcess) {
    warmingProcess.kill('SIGTERM');
    warmingProcess = null;
  }
}

function checkTemp() {
  const currentTemp = getHddTemp();
  
  if (currentTemp === null) {
    console.log(`[${new Date().toISOString()}] HDD Temp: UNKNOWN (SSH/smartctl failed)`);
    return;
  }
  
  const status = isWarming ? '🔥 WARMING' : '❄️ IDLE';
  console.log(`[${new Date().toISOString()}] HDD Temp: ${currentTemp}°C | ${status}`);
  
  if (currentTemp < LOW_THRESHOLD && !isWarming) {
    startWarming();
  } else if (currentTemp >= HIGH_THRESHOLD && isWarming) {
    stopWarming();
  }
}

// Cleanup on exit
process.on('SIGINT', () => {
  console.log('\nShutting down HDD warmer...');
  stopWarming();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopWarming();
  process.exit(0);
});

console.log(`💽 HDD Warmer started`);
console.log(`   Target: ${UBUNTU_HOST}:${TEMP_FILE}`);
console.log(`   Low threshold: ${LOW_THRESHOLD}°C (start warming)`);
console.log(`   High threshold: ${HIGH_THRESHOLD}°C (stop warming)`);
console.log(`   Write size: ${BLOCK_COUNT}MB blocks`);
console.log('');

// Initial check
checkTemp();

// Periodic check
setInterval(checkTemp, CHECK_INTERVAL);
