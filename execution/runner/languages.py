"""The languages that can be run, and the sandbox image each one uses.

`image` is downloaded from a registry. `build` instead names a folder in
`execution/sandbox/` whose Dockerfile is built on this machine.
"""
import hashlib
import re
from pathlib import Path

import docker

SANDBOX_DIR = Path(__file__).resolve().parent.parent / 'sandbox'

# By default Node uses half of the memory and allows about 11,000 nested calls.
NODE = "node --max-old-space-size=400 --stack-size=200000"

LANGUAGES = {
    "java": {
        "image": "eclipse-temurin:17-alpine",
        # java_names() fills in {file} and {main}, so classes can have any name.
        "file": "{file}.java",
        "compile": "javac -d /tmp {file}.java",
        "run": "java -Xmx400m -Xss64m -cp /tmp {main}",
    },
    "python": {
        "image": "python:3.11-alpine",
        "file": "script.py",
        "run": "python -B script.py",
    },
    "cpp": {
        "build": "cpp",
        "file": "main.cpp",
        # The Dockerfile prepares a header with these same -std and -O flags.
        "compile": "g++ -std=gnu++23 -O2 main.cpp -o /tmp/a.out -lstdc++exp",
        "run": "/tmp/a.out",
    },
    "c": {
        "build": "cpp",
        "file": "main.c",
        "compile": "gcc -std=gnu17 -O2 main.c -o /tmp/a.out -lm",
        "run": "/tmp/a.out",
    },
    "javascript": {
        "image": "node:24-alpine",
        "file": "main.js",
        "run": f"{NODE} main.js",
    },
    "typescript": {
        "build": "typescript",
        "file": "main.ts",
        "compile": (
            "tsc --target es2024 --module commonjs --strict --noImplicitAny false --skipLibCheck"
            " --typeRoots /usr/local/lib/node_modules/@types --types node"
            " --noEmitOnError --outDir /tmp main.ts"
        ),
        "run": f"{NODE} /tmp/main.js",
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

JAVA_COMMENTS_AND_TEXT = re.compile(
    r'//[^\n]*|/\*.*?\*/|"""(?:\\.|.)*?"""|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'', re.DOTALL)
JAVA_TOKENS = re.compile(
    r'[{}]|\bvoid\s+main\s*\('
    r'|(?P<public>\bpublic\s+)?(?:(?:final|abstract|sealed|strictfp)\s+)*'
    r'\b(?:class|interface|enum|record)\s+(?P<name>\w+)')
JAVA_PACKAGE = re.compile(r'^\s*package\s+([\w.]+)\s*;', re.MULTILINE)


def java_names(code):
    """Find the class to run, and the public one that Java names the file after."""
    code = JAVA_COMMENTS_AND_TEXT.sub(' ', code)
    depth = 0
    current = public = None
    with_main = []
    for token in JAVA_TOKENS.finditer(code):
        if token[0] == '{':
            depth += 1
        elif token[0] == '}':
            depth -= 1
        elif not token['name']:
            with_main.append(current)
        elif depth == 0:
            current = token['name']
            if token['public']:
                public = current
    main = public if public in with_main else next(filter(None, with_main), public or current or 'Main')
    package = JAVA_PACKAGE.search(code)
    return {'file': public or main, 'main': f'{package[1]}.{main}' if package else main}


def commands(language, code):
    """Return `(file name, compile command or None, run command)` for a program."""
    config = LANGUAGES[language]
    parts = config["file"], config.get("compile"), config["run"]
    if language == "java":
        names = java_names(code)
        parts = [part.format(**names) for part in parts]
    return parts


def image_name(language):
    config = LANGUAGES[language]
    if "image" in config:
        return config["image"]
    # Named after the contents of the folder, so changing a file makes a new image.
    contents = hashlib.sha256()
    for file in sorted((SANDBOX_DIR / config["build"]).iterdir()):
        contents.update(file.read_bytes())
    return f'scriptorium-sandbox-{config["build"]}:{contents.hexdigest()[:12]}'


def prepare_image(client, language):
    """Return the image name for a language, downloading or building it if missing."""
    name = image_name(language)
    try:
        client.images.get(name)
    except docker.errors.ImageNotFound:
        folder = LANGUAGES[language].get("build")
        if folder:
            client.images.build(path=str(SANDBOX_DIR / folder), tag=name, rm=True)
        else:
            client.images.pull(name)
    return name
