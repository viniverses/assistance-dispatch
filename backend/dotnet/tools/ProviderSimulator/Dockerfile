FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Directory.Packages.props ./
COPY src/AssistanceDispatch.Domain/AssistanceDispatch.Domain.csproj src/AssistanceDispatch.Domain/
COPY src/AssistanceDispatch.Application/AssistanceDispatch.Application.csproj src/AssistanceDispatch.Application/
COPY tools/ProviderSimulator/ProviderSimulator.csproj tools/ProviderSimulator/
RUN dotnet restore tools/ProviderSimulator/ProviderSimulator.csproj

COPY src/AssistanceDispatch.Domain/ src/AssistanceDispatch.Domain/
COPY src/AssistanceDispatch.Application/ src/AssistanceDispatch.Application/
COPY tools/ProviderSimulator/ tools/ProviderSimulator/
RUN dotnet publish tools/ProviderSimulator/ProviderSimulator.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/runtime:10.0-noble-chiseled AS runtime
WORKDIR /app
COPY --from=build /app/publish ./
ENV DOTNET_EnableDiagnostics=0
ENTRYPOINT ["dotnet", "ProviderSimulator.dll"]
