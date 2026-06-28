let API_BASE = "http://localhost:8001";
let cpuChart, ramChart;
let networkCharts = {};
let statsCache = {};
const MAX_HISTORY = 900;

async function loadConfig() {
  try {
    const res = await fetch('/conf.yaml');
    const text = await res.text();
    const match = text.match(/backend_port:\s*(\d+)/);
    if (match) {
      API_BASE = `http://localhost:${match[1]}`;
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
  chartWrapper.className = 'mb-4';
  chartWrapper.innerHTML = `
    <div class="text-lg font-semibold text-gray-100 mb-1">${ifaceName}</div>
    <div class="chart-container">
      <canvas id="netChart-${ifaceName}"></canvas>
    </div>
  `;
  container.appendChild(chartWrapper);
  
  const ctx = document.getElementById(`netChart-${ifaceName}`).getContext('2d');
  networkCharts[ifaceName] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'TX', data: [], borderColor: '#6366f1', tension: 0.2, fill: false },
        { label: 'RX', data: [], borderColor: '#22c55e', tension: 0.2, fill: false }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { color: '#9ca3af', callback: v => v + ' Mbps' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: true, labels: { color: '#9ca3af' } } } }
  });
}

function updateStats(stats) {
  const container = document.getElementById('statsContainer');
  const order = ['5m', '15m', '30m', '1h', '2h'];
  container.innerHTML = `
    <div class="grid grid-cols-5 gap-2 text-xs">
      ${order.map(label => {
        const data = stats[label];
        if (!data) return '';
        return `
        <div class="bg-gray-700/50 rounded p-2">
          <div class="font-bold text-white mb-1 text-sm">${label.toUpperCase()}</div>
          <div class="space-y-0.5">
            <div><span class="text-gray-400">CPU:</span> <span class="text-blue-400">${data.cpu.min}%</span> / <span class="text-red-400">${data.cpu.max}%</span> / <span class="text-indigo-400">${data.cpu.avg}%</span></div>
            <div><span class="text-gray-400">RAM:</span> <span class="text-blue-400">${data.ram.min}%</span> / <span class="text-red-400">${data.ram.max}%</span> / <span class="text-indigo-400">${data.ram.avg}%</span></div>
          </div>
          <div class="mt-1 space-y-0.5 border-t border-gray-600 pt-1">
            ${Object.entries(data.network).map(([iface, net]) => `
              <div class="leading-tight">
                <span class="text-white text-xs">${iface}:</span>
                <div class="text-gray-400">TX: <span class="text-blue-400">${net.sent.min}</span> / <span class="text-red-400">${net.sent.max}</span> / <span class="text-indigo-400">${net.sent.avg}</span></div>
                <div class="text-gray-400">RX: <span class="text-blue-400">${net.recv.min}</span> / <span class="text-red-400">${net.recv.max}</span> / <span class="text-indigo-400">${net.recv.avg}</span></div>
              </div>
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
    
    cpuChart.data.labels = data.cpu.map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    cpuChart.data.datasets[0].data = data.cpu.map(d => d.val);
    
    ramChart.data.labels = data.ram.map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    ramChart.data.datasets[0].data = data.ram.map(d => d.val);
    
    document.getElementById('networkChartsContainer').innerHTML = '';
    for (const [iface, values] of Object.entries(data.network)) {
      createNetworkChart(iface);
      networkCharts[iface].data.labels = values.map(d => new Date(d.ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      networkCharts[iface].data.datasets[0].data = values.map(d => d.sent);
      networkCharts[iface].data.datasets[1].data = values.map(d => d.recv);
    }
    
    cpuChart.update();
    ramChart.update();
    Object.values(networkCharts).forEach(c => c.update());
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
  const txt = document.getElementById('internetText');
  if (data.online && data.pings.length > 0) {
    el.textContent = data.pings[0] + ' ms';
    el.className = 'text-6xl font-bold mb-2 text-green-400 status-online';
    if (data.pings.length > 1) {
      listEl.innerHTML = data.pings.slice(1).map(p => `<div class="text-2xl font-bold">${p} ms</div>`).join('');
    } else {
      listEl.innerHTML = '';
    }
    txt.textContent = 'Online';
    txt.className = 'text-lg text-green-400';
  } else {
    el.textContent = '--';
    el.className = 'text-6xl font-bold mb-2 text-red-400 status-offline';
    listEl.innerHTML = '';
    txt.textContent = data.error || 'Offline';
    txt.className = 'text-lg text-red-400';
  }
}

function updateLocalPages(pages) {
  const container = document.getElementById('localPagesStatus');
  container.innerHTML = pages.map(p => `
    <div class="flex justify-between items-center p-3 bg-gray-700/50 rounded-lg">
      <div>
        <div class="font-bold text-white">${p.domain}</div>
        <div class="text-sm text-gray-400">Port: ${p.http_port}</div>
      </div>
      <div class="text-right">
        <div class="${p.online ? 'text-green-400' : 'text-red-400'} font-bold">${p.online ? `HTTP ${p.status}` : 'Offline'}</div>
        ${p.error ? `<div class="text-xs text-red-400">${p.error}</div>` : ''}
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
    updateNetworkInterfaces(data.metrics.network);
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