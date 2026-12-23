FROM mcr.microsoft.com/dotnet/sdk:10.0-alpine
ENV DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_TieredPGO=0
COPY compile.sh /usr/local/bin/compile-csharp
# Building a sample also creates the reference list, and fails early if the
# compiler moves in a later SDK.
RUN sed -i 's/\r$//' /usr/local/bin/compile-csharp \
    && chmod +x /usr/local/bin/compile-csharp \
    && ls /usr/share/dotnet/packs/Microsoft.NETCore.App.Ref/*/ref/*/*.dll | sed 's/^/-r:/' > /usr/local/share/csharp.rsp \
    && echo 'Console.WriteLine("ok");' > /tmp/check.cs \
    && compile-csharp /tmp/check.cs /tmp/check.dll \
    && dotnet /tmp/check.dll \
    && rm /tmp/check*
