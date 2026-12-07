from pathlib import Path
import re


def test_demo_api_proxy_keeps_browser_origin_and_unmodified_paths():
    config = (Path(__file__).resolve().parents[1] / "vite.config.ts").read_text(encoding="utf-8")
    path_block = re.search(r"const demoApiPaths = \[(.*?)\];", config, re.DOTALL)
    assert path_block is not None
    paths = re.findall(r'"(/[^"]+)"', path_block.group(1))
    assert paths == ["/auth", "/admin", "/dashboard", "/products", "/feedback", "/readiness", "/health"]
    assert 'target: "http://127.0.0.1:8000", changeOrigin: false' in config
    assert "server: { proxy: demoProxy }" in config
    assert "rewrite:" not in config

