#!/bin/bash
set -e

PROJECT_DIR="/home/c2coder/Codes/RoboCamp/RoboCamp-status"
BACKEND_SERVICE="robocamp-status-backend.service"
FRONTEND_SERVICE="robocamp-status-frontend.service"

echo "[*] Copying service files to /etc/systemd/system/"
cp "${PROJECT_DIR}/systemd/${BACKEND_SERVICE}" /etc/systemd/system/
cp "${PROJECT_DIR}/systemd/${FRONTEND_SERVICE}" /etc/systemd/system/

echo "[*] Reloading systemd daemon..."
systemctl daemon-reload

echo "[*] Enabling and starting backend service..."
systemctl enable --now "${BACKEND_SERVICE}"

echo "[*] Enabling and starting frontend service..."
systemctl enable --now "${FRONTEND_SERVICE}"

echo "[*] Service status:"
systemctl is-active "${BACKEND_SERVICE}" && echo "Backend: running" || echo "Backend: FAILED"
systemctl is-active "${FRONTEND_SERVICE}" && echo "Frontend: running" || echo "Frontend: FAILED"

echo "[*] Done."
