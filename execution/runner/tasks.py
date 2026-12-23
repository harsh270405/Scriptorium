import io
import tarfile
import threading
from functools import lru_cache

import docker
from celery import shared_task

COMPILE_SECONDS = 15
RUN_SECONDS = 8
MAX_OUTPUT_BYTES = 64 * 1024
# The container stops itself even if the worker dies before removing it.
CONTAINER_SECONDS = COMPILE_SECONDS + RUN_SECONDS + 20

LANGUAGES = {
    "java": {
        "image": "eclipse-temurin:17-alpine",
        "file": "Main.java",
        "compile": "javac -d /tmp Main.java",
        "run": "java -cp /tmp Main",
    },
    "python": {
        "image": "python:3.11-alpine",
        "file": "script.py",
        "compile": None,
        "run": "python -B script.py",
    },
    "cpp": {
        "image": "gcc:12",
        "file": "main.cpp",
        "compile": "g++ -O2 main.cpp -o /tmp/a.out",
        "run": "/tmp/a.out",
    },
    "javascript": {
        "image": "node:18-alpine",
        "file": "main.js",
        "compile": None,
        "run": "node main.js",
    },
}


@lru_cache(maxsize=1)
def docker_client():
    # Created on first use: the API process imports this module to queue jobs,
    # but only the worker is given the Docker socket.
    return docker.from_env()


def build_archive(files):
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode='w') as tar:
        for name, content in files.items():
            encoded = content.encode('utf-8', errors='replace')
            info = tarfile.TarInfo(name=name)
            info.size = len(encoded)
            info.mode = 0o444
            tar.addfile(info, io.BytesIO(encoded))
    archive.seek(0)
    return archive.getvalue()


def stop(container):
    try:
        container.kill()
    except docker.errors.DockerException:
        pass  # Already stopped.


def run_step(container, command, seconds):
    """Run one command. Returns `(exit_code, output, problem)`.

    Killing the container is what enforces both limits, because that also stops
    any child processes. It makes the container unusable for further steps.
    """
    api = container.client.api
    exec_id = api.exec_create(container.id, ["sh", "-c", command], workdir='/workspace')['Id']
    timed_out = threading.Event()

    def expire():
        timed_out.set()
        stop(container)

    timer = threading.Timer(seconds, expire)
    timer.start()
    output = bytearray()
    truncated = False
    try:
        for chunk in api.exec_start(exec_id, stream=True):
            output += chunk
            if len(output) > MAX_OUTPUT_BYTES:
                truncated = True
                stop(container)
                break
    finally:
        timer.cancel()

    text = bytes(output[:MAX_OUTPUT_BYTES]).decode('utf-8', errors='replace').strip()
    if truncated:
        return None, text, f"[Stopped: output truncated at {MAX_OUTPUT_BYTES // 1024} KB]"
    if timed_out.is_set():
        return None, text, f"[Stopped: {seconds} second time limit reached]"
    return api.exec_inspect(exec_id)['ExitCode'], text, None


def error(*parts):
    return {"status": "error", "output": "\n".join(part for part in parts if part)}


@shared_task
def execute_code(language, code, stdin_data):
    # Jobs queued by older clients may still say "node".
    config = LANGUAGES.get("javascript" if language == "node" else language)
    if config is None:
        return error("Unsupported language.")

    container = None
    try:
        client = docker_client()
        try:
            client.images.get(config["image"])
        except docker.errors.ImageNotFound:
            client.images.pull(config["image"])

        container = client.containers.create(
            config["image"],
            entrypoint=["sleep", str(CONTAINER_SECONDS)],
            mem_limit='512m',
            nano_cpus=1_000_000_000,
            network_mode='none',
            pids_limit=100,
        )
        container.start()

        files = {
            f'workspace/{config["file"]}': code,
            'workspace/input.txt': stdin_data or '',
        }
        if not container.put_archive('/', build_archive(files)):
            return error("Could not prepare the execution workspace.")

        if config["compile"]:
            exit_code, output, problem = run_step(container, config["compile"], COMPILE_SECONDS)
            if problem or exit_code != 0:
                return error("Compilation failed.", output, problem)

        exit_code, output, problem = run_step(
            container, f'exec {config["run"]} < input.txt', RUN_SECONDS)
        if problem:
            return error(output, problem)
        if exit_code != 0:
            return error(output, f"[Exited with code {exit_code}]")
        return {"status": "success", "output": output}

    except docker.errors.DockerException as problem:
        return error(f"Execution environment error: {problem}")
    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except docker.errors.DockerException:
                pass
