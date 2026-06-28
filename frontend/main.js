let API_BASE = "http://localhost:8001";
let cpuChart, ramChart, networkChart;
let netData = {};

async function loadConfig() {
  try {
    const res = await fetch('/conf.yaml');
    const text = await res.text();
    const match = text.match(/backend_port:\s*(\d+)/);
    if (match) {
      API_BASE = `http://localhost:${match[1]}`;
      console.log('Config loaded, backend port:', match[1]);
    } else {
      console.log('No port match in config');
    }
  } catch (err) {
    console.log('Failed to load config:', err);
  }
}

function initCharts() {
  const cpuCtx = document.getElementById('cpuChart').getContext('2d');
  cpuChart = new Chart(cpuCtx, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'CPU %', data: [], borderColor: '#6366f1', tension: 0.3, fill: true, backgroundColor: 'rgba(99, 102, 241, 0.2)' }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100, ticks: { color: '#9ca3af' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
  const ramCtx = document.getElementById('ramChart').getContext('2d');
  ramChart = new Chart(ramCtx, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'RAM %', data: [], borderColor: '#22c55e', tension: 0.3, fill: true, backgroundColor: 'rgba(34, 197, 94, 0.2)' }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100, ticks: { color: '#9ca3af' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
  const netCtx = document.getElementById('networkChart').getContext('2d');
  networkChart = new Chart(netCtx, {
    type: 'line',
    data: { labels: [], datasets: [{ label: 'Total Mbps', data: [], borderColor: '#3b82f6', tension: 0.3, fill: false }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { color: '#9ca3af', callback: v => v + ' Mbps' } }, x: { ticks: { display: false } } }, plugins: { legend: { display: false } } }
  });
}

function updateNetworkInterfaces(interfaces) {
  const container = document.getElementById('networkInterfaces');
  container.innerHTML = interfaces.map(iface => `
    <div class="flex justify-between items-center p-3 bg-gray-700/50 rounded-lg">
      <div class="font-bold text-white">${iface.name}</div>
      <div class="text-right">
        <span class="text-blue-400 mr-4">↑ ${iface.sent_mbps} Mbps</span>
        <span class="text-green-400">↓ ${iface.recv_mbps} Mbps</span>
      </div>
    </div>
  `).join('');
}

function updateInternetStatus(data) {
  const el = document.getElementById('internetPing');
  const txt = document.getElementById('internetText');
  if (data.online) {
    el.textContent = `${data.ping_ms} ms`;
    el.className = 'text-6xl font-bold mb-2 text-green-400 status-online';
    txt.textContent = 'Online';
    txt.className = 'text-lg text-green-400';
  } else {
    el.textContent = '--';
    el.className = 'text-6xl font-bold mb-2 text-red-400 status-offline';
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
    const now = new Date();
    const timeLabel = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    [cpuChart, ramChart, networkChart].forEach(c => {
      if (c.data.labels.length > 20) {
        c.data.labels.shift();
        c.data.datasets.forEach(d => d.data.shift());
      }
    });
    cpuChart.data.labels.push(timeLabel);
    cpuChart.data.datasets[0].data.push(data.metrics.cpu_percent);
    ramChart.data.labels.push(timeLabel);
    ramChart.data.datasets[0].data.push(data.metrics.ram_percent);
    const totalMbps = data.metrics.network.reduce((sum, iface) => sum + iface.sent_mbps + iface.recv_mbps, 0);
    networkChart.data.labels.push(timeLabel);
    networkChart.data.datasets[0].data.push(totalMbps);
    cpuChart.update();
    ramChart.update();
    networkChart.update();
    document.getElementById('lastUpdate').textContent = `Last update: ${new Date().toLocaleTimeString()}`;
  } catch (e) {
    console.error(e);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadConfig();
  initCharts();
  fetchStatus();
  setInterval(fetchStatus, 2000);
});