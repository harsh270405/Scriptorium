"""The languages that can be run, and the sandbox image each one uses.

`image` is downloaded from a registry. `build` instead names a folder in
`execution/sandbox/` whose Dockerfile is built on this machine.
"""
from pathlib import Path

import docker

SANDBOX_DIR = Path(__file__).resolve().parent.parent / 'sandbox'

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
        "run": "python -B script.py",
    },
    "cpp": {
        "image": "gcc:12",
        "file": "main.cpp",
        "compile": "g++ -O2 main.cpp -o /tmp/a.out",
        "run": "/tmp/a.out",
    },
    "c": {
        "image": "gcc:12",
        "file": "main.c",
        "compile": "gcc -O2 main.c -o /tmp/a.out -lm",
        "run": "/tmp/a.out",
    },
    "javascript": {
        "image": "node:24-alpine",
        "file": "main.js",
        "run": "node main.js",
    },
    "typescript": {
        "build": "typescript",
        "file": "main.ts",
        "compile": (
            "tsc --target es2024 --module commonjs --strict --noImplicitAny false --skipLibCheck"
            " --typeRoots /usr/local/lib/node_modules/@types --types node"
            " --noEmitOnError --outDir /tmp main.ts"
        ),
        "run": "node /tmp/main.js",
    },
    "go": {
        "build": "go",
        "file": "main.go",
        "compile": "go build -o /tmp/a.out main.go",
        "run": "/tmp/a.out",
    },
    "rust": {
        "image": "rust:1-slim",
        "file": "main.rs",
        "compile": "rustc --edition 2021 -C opt-level=2 -o /tmp/a.out main.rs",
        "run": "/tmp/a.out",
    },
    "csharp": {
        "build": "csharp",
        "file": "main.cs",
        "compile": "compile-csharp main.cs /tmp/main.dll",
        "run": "dotnet /tmp/main.dll",
    },
}


def prepare_image(client, language):
    """Return the image name for a language, downloading or building it if missing."""
    config = LANGUAGES[language]
    folder = config.get("build")
    name = f"scriptorium-sandbox-{folder}" if folder else config["image"]
    try:
        client.images.get(name)
    except docker.errors.ImageNotFound:
        if folder:
            client.images.build(path=str(SANDBOX_DIR / folder), tag=name, rm=True)
        else:
            client.images.pull(name)
    return name
