# RoboCamp-status

System monitoring dashboard for checking internet connectivity, local pages status, and server resources (CPU, RAM, network).

## Setup

```bash
pip install -r requirements.txt
```

## Run

```bash
make start        # Start backend and frontend (ports from conf.yaml)
make stop         # Stop services
```

## Configuration

Edit `conf.yaml` to change `backend_port`, `frontend_port`, and network interface aliases.

### Network Interfaces

The `interface_aliases` section maps your system's network interface names to display labels (e.g. `WAN`, `LAN`). Interface names vary by system, so update them to match your hardware.

Find your interfaces with:
```bash
ip -br link
```

Then update `conf.yaml`, for example:
```yaml
interface_aliases:
  eno1: "WAN"
  enx00e04c47bfbd: "LAN"
```

Only interfaces listed here will be shown in the dashboard.

## Deployment

### Systemd (recommended for production)

```bash
sudo ./systemd/install-services.sh
sudo systemctl enable --now robocamp-status-backend robocamp-status-frontend
```

Logs: `journalctl -u robocamp-status-backend -u robocamp-status-frontend -f`

## API Endpoints

- `/status/internet` - Check internet connectivity with ping time
- `/status/local-pages` - Check HTTP status of local pages from RoboCamp-localPages config
- `/status/metrics` - Get CPU, RAM, and network metrics
- `/status/all` - Combined status endpoint