#!/usr/bin/env python3
"""External Living Papers Python preprocessor backed by a Jupyter kernel."""
import json
import re
import sys
from jupyter_client import KernelManager

FENCE = re.compile(r"```\s*python\s*\{\s*exec=true\s*\}\s*\n(.*?)```", re.DOTALL)

def execute(client, code):
    msg_id = client.execute(code, store_history=False, allow_stdin=False)
    text, image = [], None
    while True:
        msg = client.get_iopub_msg(timeout=30)
        if msg["parent_header"].get("msg_id") != msg_id:
            continue
        kind, data = msg["msg_type"], msg["content"]
        if kind == "stream": text.append(data["text"])
        elif kind in ("execute_result", "display_data"):
            payload = data.get("data", {})
            if "text/plain" in payload: text.append(payload["text/plain"])
            if "image/png" in payload: image = payload["image/png"]
        elif kind == "error": raise RuntimeError("\n".join(data["traceback"]))
        elif kind == "status" and data["execution_state"] == "idle":
            return "\n".join(text).strip(), image

def main(markdown):
    km = KernelManager(kernel_name="python3")
    km.start_kernel()
    client = km.client(); client.start_channels(); client.wait_for_ready(timeout=30)
    count = 0
    try:
        def replace(match):
            nonlocal count
            count += 1
            text, image = execute(client, match.group(1))
            if image:
                # Images are intentionally represented as data URLs here. The
                # external bundle later gives them stable manifest ownership.
                return f"![Python kernel output](data:image/png;base64,{image})"
            return f"::: .python-kernel-output\n``` text\n{text or 'Python cell completed.'}\n```\n:::"
        return FENCE.sub(replace, markdown)
    finally:
        client.stop_channels(); km.shutdown_kernel(now=True)

if __name__ == "__main__":
    try:
        print(main(sys.stdin.read()), end="")
    except Exception as error:
        print(f"Python kernel preprocessing failed: {error}", file=sys.stderr)
        sys.exit(1)
