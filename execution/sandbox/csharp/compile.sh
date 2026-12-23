#!/bin/sh
# Usage: compile-csharp <source.cs> <output.dll>
# Calls the compiler directly. "dotnet build" adds many seconds of project setup.
set -e
usings=$(mktemp -d)/usings.cs
cat > "$usings" <<'CS'
global using System;
global using System.Collections.Generic;
global using System.IO;
global using System.Linq;
global using System.Text;
CS
dotnet /usr/share/dotnet/sdk/*/Roslyn/bincore/csc.dll -nologo -noconfig -optimize+ -unsafe+ \
    -nullable:disable -langversion:latest @/usr/local/share/csharp.rsp "-out:$2" "$1" "$usings"
version=$(ls /usr/share/dotnet/shared/Microsoft.NETCore.App)
cat > "${2%.dll}.runtimeconfig.json" <<JSON
{"runtimeOptions":{"framework":{"name":"Microsoft.NETCore.App","version":"$version"},"configProperties":{"System.Globalization.Invariant":true}}}
JSON
