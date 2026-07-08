let API_BASE = "http://localhost:8001";
let cpuChart, ramChart;
let networkCharts = {};
let statsCache = {};
const MAX_HISTORY = 300;

async function loadConfig() {
  try {
    const res = await fetch('/conf.yaml');
    const text = await res.text();
    const match = text.match(/backend_port:\s*(\d+)/);
    if (match) {
      API_BASE = `${window.location.protocol}//${window.location.hostname}:${match[1]}`;
    }
  } catch (err) {
    console.log('Failed to load config:', err);
  }
}

function initCharts() {
  const cpuCtx = document.getElementById('cpuChart').getContext('2d');
  cpuChart = new Chart(cpuCtx, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'CPU %', data: [], borderColor: '#6366f1', tension: 0.2, fill: true, backgroundColor: 'rgba(99, 102, 241, 0.2)' }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100, ticks: { color: '#9ca3af' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
  const ramCtx = document.getElementById('ramChart').getContext('2d');
  ramChart = new Chart(ramCtx, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'RAM %', data: [], borderColor: '#22c55e', tension: 0.2, fill: true, backgroundColor: 'rgba(34, 197, 94, 0.2)' }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100, ticks: { color: '#9ca3af' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
}

function createNetworkChart(ifaceName) {
  const container = document.getElementById('networkChartsContainer');
  const chartWrapper = document.createElement('div');
  chartWrapper.className = ' rounded p-1';
  chartWrapper.innerHTML = `
    <div class="text-xs text-gray-300 mb-1 truncate">${ifaceName}</div>
    <div class="chart-container">
      <canvas id="netChart-${ifaceName}"></canvas>
    </div>
    <div class="text-center text-xs font-bold" id="netPercent-${ifaceName}">-- Mbps</div>
  `;
  container.appendChild(chartWrapper);
  
  const ctx = document.getElementById(`netChart-${ifaceName}`).getContext('2d');
  networkCharts[ifaceName] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'TX', data: [], borderColor: '#6366f1', tension: 0.2, fill: true, backgroundColor: 'rgba(99, 102, 241, 0.2)' },
        { label: 'RX', data: [], borderColor: '#22c55e', tension: 0.2, fill: true, backgroundColor: 'rgba(34, 197, 94, 0.2)' }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { color: '#9ca3af' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
}

function updateStats(stats) {
  const container = document.getElementById('statsContainer');
  const order = ['5m', '15m', '30m', '1h', '2h'];
  container.innerHTML = `
    <div class="grid grid-cols-5 gap-2">
      ${order.map(label => {
        const data = stats[label];
        if (!data) return '';
        return `
        <div class="bg-gray-900/50 rounded p-2">
          <div class="font-bold text-white text-sm mb-1">${label.toUpperCase()}</div>
          <div class="text-sm">
            <div class="text-gray-400">CPU: <span class="text-blue-400">${data.cpu.min}</span> / <span class="text-red-400">${data.cpu.max}</span> / <span class="text-indigo-400">${data.cpu.avg}</span></div>
            <div class="text-gray-400">RAM: <span class="text-blue-400">${data.ram.min}</span> / <span class="text-red-400">${data.ram.max}</span> / <span class="text-indigo-400">${data.ram.avg}</span></div>
          </div>
          <div class="mt-1 text-sm border-t border-gray-600 pt-1">
            ${Object.entries(data.network).map(([iface, net]) => `
              <div class="truncate"><span class="text-gray-400">${iface} TX:</span> <span class="text-blue-400">${net.sent.min}</span> / <span class="text-red-400">${net.sent.max}</span> / <span class="text-indigo-400">${net.sent.avg}</span></div>
              <div class="truncate"><span class="text-gray-400">${iface} RX:</span> <span class="text-blue-400">${net.recv.min}</span> / <span class="text-red-400">${net.recv.max}</span> / <span class="text-indigo-400">${net.recv.avg}</span></div>
            `).join('')}
          </div>
        </div>
        `;
      }).join('')}
    </div>
  `;
}

async function loadHistory() {
  try {
    const resp = await fetch(`${API_BASE}/status/history`);
    const data = await resp.json();
    const now = Date.now() / 1000;
    const cutoff = now - 600;
    
    cpuChart.data.labels = data.cpu.filter(d => d.ts >= cutoff).map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    cpuChart.data.datasets[0].data = data.cpu.filter(d => d.ts >= cutoff).map(d => d.val);
    cpuChart.update();
    
    ramChart.data.labels = data.ram.filter(d => d.ts >= cutoff).map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    ramChart.data.datasets[0].data = data.ram.filter(d => d.ts >= cutoff).map(d => d.val);
    ramChart.update();
    
    document.getElementById('networkChartsContainer').innerHTML = '';
    for (const [iface, values] of Object.entries(data.network)) {
      createNetworkChart(iface);
      const filtered = values.filter(d => d.ts >= cutoff);
      networkCharts[iface].data.labels = filtered.map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      networkCharts[iface].data.datasets[0].data = filtered.map(d => d.sent);
      networkCharts[iface].data.datasets[1].data = filtered.map(d => d.recv);
      networkCharts[iface].update();
    }
  } catch (e) {
    console.error('Failed to load history:', e);
  }
}

async function loadStats() {
  try {
    const resp = await fetch(`${API_BASE}/status/stats`);
    statsCache = await resp.json();
    updateStats(statsCache);
  } catch (e) {
    console.error('Failed to load stats:', e);
  }
}

function updateInternetStatus(data) {
  const el = document.getElementById('internetPing');
  const listEl = document.getElementById('internetPingList');
  if (data.online && data.pings.length > 0) {
    el.textContent = data.pings[0] + ' ms';
    el.className = 'text-2xl font-bold text-green-400';
    if (data.pings.length > 1) {
      listEl.innerHTML = data.pings.slice(1).map(p => `<span class="mr-2">${p} ms</span>`).join('');
    } else {
      listEl.innerHTML = '';
    }
  } else {
    el.textContent = '--';
    el.className = 'text-2xl font-bold text-red-400';
    listEl.innerHTML = '';
  }
}

function updateNetworkInterfaces(interfaces) {
  const container = document.getElementById('networkChartsContainer');
  container.innerHTML = '';
}

function updateLocalPages(pages) {
  const container = document.getElementById('localPagesStatus');
  container.innerHTML = pages.map(p => `
    <div class="flex justify-between items-center p-3 bg-gray-700/50 rounded-lg">
      <div>
        <div class="font-bold text-white text-sm">${p.domain}</div>
        <div class="text-gray-400 text-sm">Port: ${p.http_port}</div>
      </div>
      <div class="text-right">
        <div class="${p.online ? 'text-green-400' : 'text-red-400'} font-bold text-sm">${p.online ? `HTTP ${p.status}` : 'Offline'}</div>
        ${p.error ? `<div class="text-red-400 text-sm">${p.error}</div>` : ''}
      </div>
    </div>
  `).join('');
}

function updateCharts(data) {
  const now = new Date();
  const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  
  if (cpuChart.data.labels.length >= MAX_HISTORY) {
    cpuChart.data.labels.shift();
    cpuChart.data.datasets[0].data.shift();
  }
  cpuChart.data.labels.push(timeLabel);
  cpuChart.data.datasets[0].data.push(data.metrics.cpu_percent);
  
  if (ramChart.data.labels.length >= MAX_HISTORY) {
    ramChart.data.labels.shift();
    ramChart.data.datasets[0].data.shift();
  }
  ramChart.data.labels.push(timeLabel);
  ramChart.data.datasets[0].data.push(data.metrics.ram_percent);
  
  for (const iface of data.metrics.network) {
    if (!networkCharts[iface.name]) {
      createNetworkChart(iface.name);
    }
    const chart = networkCharts[iface.name];
    if (chart.data.labels.length >= MAX_HISTORY) {
      chart.data.labels.shift();
      chart.data.datasets[0].data.shift();
      chart.data.datasets[1].data.shift();
    }
    chart.data.labels.push(timeLabel);
    chart.data.datasets[0].data.push(iface.sent_mbps);
    chart.data.datasets[1].data.push(iface.recv_mbps);
    document.getElementById(`netPercent-${iface.name}`).textContent = `${iface.sent_mbps} / ${iface.recv_mbps} Mbps`;
    chart.update();
  }
  
  cpuChart.update();
  ramChart.update();
}

async function fetchStatus() {
  try {
    const resp = await fetch(`${API_BASE}/status/all`);
    const data = await resp.json();
    updateInternetStatus(data.internet);
    updateLocalPages(data.local_pages);
    document.getElementById('cpuPercent').textContent = `${data.metrics.cpu_percent}%`;
    document.getElementById('ramPercent').textContent = `${data.metrics.ram_percent}%`;
    document.getElementById('ramText').textContent = `${data.metrics.ram_used_gb} / ${data.metrics.ram_total_gb} GB`;
    updateCharts(data);
    document.getElementById('lastUpdate').textContent = `Last update: ${new Date().toLocaleTimeString()}`;
  } catch (e) {
    console.error(e);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadConfig();
  initCharts();
  await loadHistory();
  await loadStats();
  fetchStatus();
  setInterval(fetchStatus, 2000);
  setInterval(loadStats, 10000);
});