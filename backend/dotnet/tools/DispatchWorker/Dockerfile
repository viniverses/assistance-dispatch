FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Directory.Packages.props ./
COPY src/AssistanceDispatch.Domain/AssistanceDispatch.Domain.csproj src/AssistanceDispatch.Domain/
COPY src/AssistanceDispatch.Application/AssistanceDispatch.Application.csproj src/AssistanceDispatch.Application/
COPY src/AssistanceDispatch.Infrastructure/AssistanceDispatch.Infrastructure.csproj src/AssistanceDispatch.Infrastructure/
COPY tools/DispatchWorker/DispatchWorker.csproj tools/DispatchWorker/
RUN dotnet restore tools/DispatchWorker/DispatchWorker.csproj

COPY src/AssistanceDispatch.Domain/ src/AssistanceDispatch.Domain/
COPY src/AssistanceDispatch.Application/ src/AssistanceDispatch.Application/
COPY src/AssistanceDispatch.Infrastructure/ src/AssistanceDispatch.Infrastructure/
COPY tools/DispatchWorker/ tools/DispatchWorker/
RUN dotnet publish tools/DispatchWorker/DispatchWorker.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/runtime:10.0-noble-chiseled AS runtime
WORKDIR /app
COPY --from=build /app/publish ./
ENV DOTNET_EnableDiagnostics=0
ENTRYPOINT ["dotnet", "DispatchWorker.dll"]
