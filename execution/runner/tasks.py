import io
import tarfile
import docker
from celery import shared_task

# The worker talks to Docker through its daemon socket. Files are uploaded via
# the Docker API instead of bind-mounting a worker-container path (which is not
# visible to the Docker host on Docker Desktop).
client = docker.from_env()

def build_archive(files):
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode='w') as tar:
        for name, content in files.items():
            encoded = content.encode('utf-8')
            info = tarfile.TarInfo(name=name)
            info.size = len(encoded)
            info.mode = 0o444
            tar.addfile(info, io.BytesIO(encoded))
    archive.seek(0)
    return archive.getvalue()

@shared_task
def execute_code(language, code, stdin_data):
    # --- Language Configuration ---
    if language == "java":
        code_filename = "Main.java"
        image = "eclipse-temurin:17-alpine"
        command = "javac -d /tmp Main.java && java -cp /tmp Main"
        
    elif language == "python":
        code_filename = "script.py"
        image = "python:3.11-alpine"
        command = "env PYTHONDONTWRITEBYTECODE=1 python script.py"
        
    elif language == "cpp":
        code_filename = "main.cpp"
        image = "gcc:12"
        # Compiles with standard optimizations and outputs to /tmp
        command = "g++ -O2 main.cpp -o /tmp/a.out && /tmp/a.out"
        
    elif language in ["javascript", "node"]:
        code_filename = "main.js"
        image = "node:18-alpine"
        command = "node main.js"
                
    else:
        return {"status": "error", "output": "Unsupported language."}

    # --- Workspace Setup ---
    files = {f'workspace/{code_filename}': code}
    if stdin_data:
        files['workspace/input.txt'] = stdin_data
        command += " < input.txt"

    container = None
    try:
        # 1. Prevent the 404 error by ensuring the image is pulled
        try:
            client.images.get(image)
        except docker.errors.ImageNotFound:
            client.images.pull(image)

        # 2. Spawn the sleeping container with security constraints
        container = client.containers.create(
            image,
            command=["sh", "-c", "sleep 20"],
            mem_limit='512m',
            nano_cpus=1_000_000_000,
            network_mode='none',
            pids_limit=100,
        )
        container.start()
        
        # 3. Stream files into the container
        if not container.put_archive('/', build_archive(files)):
            return {"status": "error", "output": "Could not prepare the execution workspace."}

        # 4. Fix the timeout loophole by wrapping the chained command in a single shell execution
        safe_command = f"timeout 8s sh -c '{command}'"

        # 5. Execute the code
        result = container.exec_run(
            ["sh", "-c", safe_command],
            stdout=True,
            stderr=True,
            workdir='/workspace',
        )
        
        output = result.output.decode('utf-8', errors='replace').strip()
        
        if result.exit_code != 0:
            if result.exit_code in (124, 137, 143):
                output = output or "Execution stopped after the time limit."
            return {"status": "error", "output": output or "Program exited without output."}
            
        return {"status": "success", "output": output}
        
    except docker.errors.DockerException as error:
        return {"status": "error", "output": f"Execution environment error: {error}"}
    finally:
        # 6. Always clean up the container
        if container is not None:
            try:
                container.remove(force=True)
            except docker.errors.DockerException:
                pass
