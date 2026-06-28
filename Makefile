# Makefile for RoboCamp-status
.PHONY: start stop

BACKEND_PORT := $(shell python3 -c "import yaml; print(yaml.safe_load(open('conf.yaml'))['backend_port'])")
FRONTEND_PORT := $(shell python3 -c "import yaml; print(yaml.safe_load(open('conf.yaml'))['frontend_port'])")

start-backend:
	@echo "Starting backend on port $(BACKEND_PORT)..."
	screen -dmS status-backend bash -c "cd backend && uvicorn main:app --host 0.0.0.0 --port $(BACKEND_PORT); exec bash"

start-frontend:
	@echo "Starting frontend on port $(FRONTEND_PORT)..."
	screen -dmS status-frontend bash -c "cd frontend && python3 server.py; exec bash"

start: start-backend start-frontend

stop:
	@screen -X -S status-backend quit 2>/dev/null || true
	@screen -X -S status-frontend quit 2>/dev/null || true

status:
	@screen -ls 2>/dev/null || true