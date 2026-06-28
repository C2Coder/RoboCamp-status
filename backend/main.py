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

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "RoboCamp-localPages", "config.yaml")
STATUS_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "conf.yaml")
STATUS_CONFIG = yaml.safe_load(open(STATUS_CONFIG_PATH))
BACKEND_PORT = STATUS_CONFIG["backend_port"]
IGNORE_INTERFACES = set(STATUS_CONFIG.get("ignore_interfaces", []))

class InternetStatus(BaseModel):
    online: bool
    ping_ms: float | None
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
    ping_hosts = ["https://1.1.1.1", "https://google.com", "https://cloudflare.com"]
    for host in ping_hosts:
        try:
            start = asyncio.get_event_loop().time()
            async with httpx.AsyncClient(timeout=5.0) as client:
                await client.get(host)
                elapsed = (asyncio.get_event_loop().time() - start) * 1000
                return InternetStatus(online=True, ping_ms=round(elapsed, 2))
        except Exception as e:
            continue
    return InternetStatus(online=False, ping_ms=None, error="All hosts unreachable")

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
        prev = _prev_net.get(name, {"bytes_sent": 0, "bytes_recv": 0, "time": now})
        dt = now - prev["time"]
        if dt > 0:
            sent_mbps = (counters.bytes_sent - prev["bytes_sent"]) * 8 / 1024 / 1024 / dt
            recv_mbps = (counters.bytes_recv - prev["bytes_recv"]) * 8 / 1024 / 1024 / dt
        else:
            sent_mbps = 0
            recv_mbps = 0
        _prev_net[name] = {"bytes_sent": counters.bytes_sent, "bytes_recv": counters.bytes_recv, "time": now}
        network.append(NetworkInterface(name=name, sent_mbps=round(sent_mbps, 2), recv_mbps=round(recv_mbps, 2)))
    
    return SystemMetrics(
        cpu_percent=round(cpu, 1),
        ram_percent=round(ram.percent, 1),
        ram_used_gb=round(ram.used / (1024**3), 2),
        ram_total_gb=round(ram.total / (1024**3), 2),
        network=network
    )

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

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=BACKEND_PORT)