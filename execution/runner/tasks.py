"""Runs a program in a throwaway container, once for each input."""
import io
import re
import secrets
import tarfile
import threading
from functools import lru_cache

import docker
from celery import shared_task
from docker.types import Mount, Ulimit

from .languages import commands, prepare_image

COMPILE_SECONDS = 15
RUN_SECONDS = 8  # For each input.
QUEUE_SECONDS = 60  # A run that waits longer than this is dropped.
MAX_OUTPUT_BYTES = 64 * 1024  # For each input.

SANDBOX = {
    'network_mode': 'none',
    'mem_limit': '512m',
    'memswap_limit': '512m',  # The total including swap, so there is no swap.
    'nano_cpus': 1_000_000_000,
    'pids_limit': 100,
    'ulimits': [Ulimit(name='stack', soft=256 * 1024 ** 2, hard=256 * 1024 ** 2)],
    # Programs have no rights, and can only write to /tmp. That is in memory and
    # counts towards the limit, so they can't fill the disk.
    'user': '65534:65534',
    'cap_drop': ['ALL'],
    'security_opt': ['no-new-privileges'],
    'read_only': True,
    'tmpfs': {'/tmp': 'exec,mode=1777,size=256m'},
    # The worker copies the code here. Copying needs a volume, because the rest
    # is read-only.
    'mounts': [Mount('/workspace', None, type='volume')],
    'auto_remove': True,
}

# The shell reports a program stopped by signal N as exit code 128 + N.
CRASHES = {
    132: 'Illegal instruction',
    134: 'Aborted',
    135: 'Bus error',
    136: 'Division by zero',
    137: 'Memory limit (512 MB)',
    139: 'Segmentation fault',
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
    return archive.getvalue()


def stop(container):
    try:
        container.kill()
    except docker.errors.DockerException:
        pass  # Already stopped.


def discard(container):
    try:
        container.remove(force=True, v=True)  # v: also its volume.
    except docker.errors.DockerException:
        pass  # Already removing itself.


def run_step(container, command, seconds):
    """Run one command. Returns `(exit_code, output, errors, problem)`.

    Killing the container is what enforces both limits, because that also stops
    any child processes. It makes the container unusable for further steps, and
    the exit code is then None.
    """
    api = container.client.api
    exec_id = api.exec_create(container.id, ["sh", "-c", command], workdir='/workspace')['Id']
    timed_out = threading.Event()

    def expire():
        timed_out.set()
        stop(container)

    timer = threading.Timer(seconds, expire)
    timer.start()
    streams = bytearray(), bytearray()
    is_full = False
    try:
        for chunks in api.exec_start(exec_id, stream=True, demux=True):
            for stream, chunk in zip(streams, chunks):
                stream.extend(chunk or b'')
            if sum(map(len, streams)) > MAX_OUTPUT_BYTES:
                is_full = True
                stop(container)
                break
    finally:
        timer.cancel()

    output, errors = (
        bytes(stream[:MAX_OUTPUT_BYTES]).decode('utf-8', errors='replace') for stream in streams)
    if is_full:
        return None, output, errors, f'Too much output ({MAX_OUTPUT_BYTES // 1024} KB limit)'
    if timed_out.is_set():
        return None, output, errors, f'Time limit ({seconds} s)'
    return api.exec_inspect(exec_id)['ExitCode'], output, errors, None


def run_program(container, command, input_file):
    """Run the program on one input. Returns `(result, can_continue)`."""
    marker = secrets.token_hex(8)
    exit_code, output, errors, problem = run_step(
        container,
        # Afterwards the shell prints how long the program ran. Its own errors,
        # such as "Segmentation fault", are hidden, because CRASHES covers them.
        f"exec 3>&2 2>/dev/null; (exec {command} < {input_file} 2>&3 3>&-); code=$?; "
        f"printf '\\n{marker}\\n'; times; exit $code",
        RUN_SECONDS,
    )
    output, _, times = output.partition(f'\n{marker}\n')
    # Processor time as minutes and seconds. The first two are the shell's own.
    spent = re.findall(r'(\d+)m([\d.]+)s', times)[2:]
    if exit_code:
        problem = CRASHES.get(exit_code, f'Exit code {exit_code}')
    return {
        'output': output.rstrip(),
        'errors': errors.rstrip(),
        'problem': problem,
        'seconds': round(sum(int(m) * 60 + float(s) for m, s in spent), 2) if spent else None,
    }, exit_code is not None


def not_run(problem, output):
    return {'problem': problem, 'output': output, 'runs': []}


@shared_task(expires=QUEUE_SECONDS, resultrepr_maxsize=0)
def execute_code(language, code, inputs):
    """Compile once, then run each input in turn until one is stopped by a limit.

    `runs` has one result for each input that was reached. `problem` and
    `output` are for whatever kept the program from running at all.
    """
    file_name, compile_command, run_command = commands(language, code)
    container = None
    try:
        client = docker_client()
        container = client.containers.create(
            prepare_image(client, language),
            # The container ends by itself even if the worker dies first.
            entrypoint=["sleep", str(COMPILE_SECONDS + RUN_SECONDS * len(inputs) + 20)],
            **SANDBOX,
        )
        container.start()
        container.put_archive('/workspace', build_archive(
            {file_name: code, **{f'{number}.txt': text for number, text in enumerate(inputs)}}))

        if compile_command:
            exit_code, output, errors, problem = run_step(container, compile_command, COMPILE_SECONDS)
            if exit_code != 0:
                messages = output.strip(), errors.strip(), problem
                return not_run('Compilation failed', '\n'.join(filter(None, messages)))

        runs = []
        for number in range(len(inputs)):
            run, can_continue = run_program(container, run_command, f'{number}.txt')
            runs.append(run)
            if not can_continue:
                break
        return {'problem': None, 'output': '', 'runs': runs}

    except docker.errors.DockerException as error:
        return not_run('Could not run', f'Execution environment error: {error}')
    finally:
        if container is not None:
            # In the background, so that nobody waits for it to see their output.
            threading.Thread(target=discard, args=[container]).start()
