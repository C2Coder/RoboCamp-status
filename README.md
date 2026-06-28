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

Edit `conf.yaml` to change `backend_port` and `frontend_port`.

## API Endpoints

- `/status/internet` - Check internet connectivity with ping time
- `/status/local-pages` - Check HTTP status of local pages from RoboCamp-localPages config
- `/status/metrics` - Get CPU, RAM, and network metrics
- `/status/all` - Combined status endpoint