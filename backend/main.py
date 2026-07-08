import os
import yaml
from datetime import datetime
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import asyncio
import httpx
import psutil
import time
import subprocess
from collections import deque

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "RoboCamp-localPages", "config.yaml")
STATUS_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "conf.yaml")
STATUS_CONFIG = yaml.safe_load(open(STATUS_CONFIG_PATH))
BACKEND_PORT = STATUS_CONFIG["backend_port"]
IGNORE_INTERFACES = set(STATUS_CONFIG.get("ignore_interfaces", []))
INTERFACE_ALIASES = STATUS_CONFIG.get("interface_aliases", {})
HISTORY_RETENTION_SECONDS = 1800 # 30 minutes of history

metrics_history = {
    "cpu": deque(maxlen=1800),
    "ram": deque(maxlen=1800),
    "network": {}
}

def record_metrics(metrics: SystemMetrics):
    ts = time.time()
    metrics_history["cpu"].append((ts, metrics.cpu_percent))
    metrics_history["ram"].append((ts, metrics.ram_percent))
    for iface in metrics.network:
        if iface.name not in metrics_history["network"]:
            metrics_history["network"][iface.name] = deque(maxlen=1800)
        metrics_history["network"][iface.name].append((ts, iface.sent_mbps, iface.recv_mbps))

class InternetStatus(BaseModel):
    online: bool
    pings: list[float] = []
    error: str | None = None

class LocalPageStatus(BaseModel):
    domain: str
    http_port: int
    status: int | None
    online: bool
    error: str | None = None

class NetworkInterface(BaseModel):
    name: str
    sent_mbps: float
    recv_mbps: float

class SystemMetrics(BaseModel):
    cpu_percent: float
    ram_percent: float
    ram_used_gb: float
    ram_total_gb: float
    network: list[NetworkInterface]

_prev_net = {}

def load_local_pages_config():
    with open(CONFIG_PATH, "r") as f:
        config = yaml.safe_load(f)
    return config.get("repositories", [])

async def check_internet() -> InternetStatus:
    ping_hosts = ["1.1.1.1", "8.8.8.8", "9.9.9.9"]
    pings = []
    for host in ping_hosts:
        try:
            result = subprocess.run(["ping", "-c", "1", "-W", "3", host], capture_output=True, text=True, timeout=5)
            if result.returncode == 0:
                for line in result.stdout.split('\n'):
                    if 'time=' in line:
                        match = line.split('time=')[1].split()[0]
                        pings.append(float(match))
                        break
        except Exception:
            continue
    if pings:
        return InternetStatus(online=True, pings=pings)
    return InternetStatus(online=False, pings=[], error="All hosts unreachable")

async def check_local_pages() -> list[LocalPageStatus]:
    repos = load_local_pages_config()
    results = []
    async with httpx.AsyncClient(timeout=5.0) as client:
        for repo in repos:
            domain = repo.get("domain")
            port = repo.get("http_port", 80)
            url = f"http://localhost:{port}"
            try:
                resp = await client.get(url)
                results.append(LocalPageStatus(domain=domain, http_port=port, status=resp.status_code, online=True))
            except Exception as e:
                results.append(LocalPageStatus(domain=domain, http_port=port, status=None, online=False, error=str(e)))
    return results

def get_system_metrics() -> SystemMetrics:
    global _prev_net
    cpu = psutil.cpu_percent(interval=0.1)
    ram = psutil.virtual_memory()
    
    net_per_iface = psutil.net_io_counters(pernic=True)
    network = []
    now = time.time()
    
    for name, counters in net_per_iface.items():
        if name in IGNORE_INTERFACES:
            continue
        if name not in INTERFACE_ALIASES:
            continue
        display_name = INTERFACE_ALIASES.get(name, name)
        prev = _prev_net.get(name, {"bytes_sent": 0, "bytes_recv": 0, "time": now})
        dt = now - prev["time"]
        if dt > 0:
            sent_mbps = (counters.bytes_sent - prev["bytes_sent"]) * 8 / 1024 / 1024 / dt
            recv_mbps = (counters.bytes_recv - prev["bytes_recv"]) * 8 / 1024 / 1024 / dt
        else:
            sent_mbps = 0
            recv_mbps = 0
        _prev_net[name] = {"bytes_sent": counters.bytes_sent, "bytes_recv": counters.bytes_recv, "time": now}
        network.append(NetworkInterface(name=display_name, sent_mbps=round(sent_mbps, 2), recv_mbps=round(recv_mbps, 2)))

    metrics = SystemMetrics(
        cpu_percent=round(cpu, 1),
        ram_percent=round(ram.percent, 1),
        ram_used_gb=round(ram.used / (1024**3), 2),
        ram_total_gb=round(ram.total / (1024**3), 2),
        network=network
    )
    record_metrics(metrics)
    return metrics

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/status/internet")
async def get_internet_status():
    return await check_internet()

@app.get("/status/local-pages")
async def get_local_pages_status():
    return await check_local_pages()

@app.get("/status/metrics")
def get_metrics():
    return get_system_metrics()

@app.get("/status/all")
async def get_all_status():
    return {
        "timestamp": datetime.utcnow().isoformat(),
        "internet": await check_internet(),
        "local_pages": await check_local_pages(),
        "metrics": get_system_metrics()
    }

TIMEFRAMES = {"5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200}

@app.get("/status/history")
def get_history():
    now = time.time()
    cutoff = now - 600
    history = {
        "cpu": [{"ts": ts, "val": val} for ts, val in metrics_history["cpu"] if ts >= cutoff],
        "ram": [{"ts": ts, "val": val} for ts, val in metrics_history["ram"] if ts >= cutoff],
        "network": {}
    }
    for iface, data in metrics_history["network"].items():
        history["network"][iface] = [{"ts": ts, "sent": sent, "recv": recv} for ts, sent, recv in data if ts >= cutoff]
    return history

@app.get("/status/stats")
def get_stats():
    now = time.time()
    stats = {}
    for label, seconds in TIMEFRAMES.items():
        cutoff = now - seconds
        cpu_vals = [v for ts, v in metrics_history["cpu"] if ts >= cutoff]
        ram_vals = [v for ts, v in metrics_history["ram"] if ts >= cutoff]
        
        stats[label] = {
            "cpu": {"min": min(cpu_vals) if cpu_vals else 0, "max": max(cpu_vals) if cpu_vals else 0, "avg": round(sum(cpu_vals)/len(cpu_vals), 1) if cpu_vals else 0},
            "ram": {"min": min(ram_vals) if ram_vals else 0, "max": max(ram_vals) if ram_vals else 0, "avg": round(sum(ram_vals)/len(ram_vals), 1) if ram_vals else 0},
            "network": {}
        }
        
        for iface, data in metrics_history["network"].items():
            iface_vals = [(s, r) for ts, s, r in data if ts >= cutoff]
            if iface_vals:
                sent_vals = [s for s, r in iface_vals]
                recv_vals = [r for s, r in iface_vals]
                stats[label]["network"][iface] = {
                    "sent": {"min": min(sent_vals), "max": max(sent_vals), "avg": round(sum(sent_vals)/len(sent_vals), 2)},
                    "recv": {"min": min(recv_vals), "max": max(recv_vals), "avg": round(sum(recv_vals)/len(recv_vals), 2)}
                }
    return stats

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=BACKEND_PORT)