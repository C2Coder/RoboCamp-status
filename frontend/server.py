import os
import yaml
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import PlainTextResponse
import uvicorn

STATUS_CONFIG_PATH = os.path.join(os.path.dirname(__file__), "..", "conf.yaml")
FRONTEND_PORT = yaml.safe_load(open(STATUS_CONFIG_PATH))["frontend_port"]

app = FastAPI()

@app.get("/conf.yaml")
async def get_conf():
    with open(STATUS_CONFIG_PATH) as f:
        return PlainTextResponse(f.read(), media_type="text/yaml")

app.mount("/", StaticFiles(directory=".", html=True), name="frontend")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=FRONTEND_PORT)