# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY Directory.Packages.props ./
COPY src/AssistanceDispatch.Domain/AssistanceDispatch.Domain.csproj src/AssistanceDispatch.Domain/
COPY src/AssistanceDispatch.Application/AssistanceDispatch.Application.csproj src/AssistanceDispatch.Application/
COPY src/AssistanceDispatch.Infrastructure/AssistanceDispatch.Infrastructure.csproj src/AssistanceDispatch.Infrastructure/
COPY src/AssistanceDispatch.Api/AssistanceDispatch.Api.csproj src/AssistanceDispatch.Api/
RUN dotnet restore src/AssistanceDispatch.Api/AssistanceDispatch.Api.csproj

COPY src/ src/
RUN dotnet publish src/AssistanceDispatch.Api/AssistanceDispatch.Api.csproj \
    --configuration Release \
    --no-restore \
    --output /app/publish \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled AS runtime
WORKDIR /app
COPY --from=build /app/publish ./

EXPOSE 8080
ENV ASPNETCORE_HTTP_PORTS=8080 \
    DOTNET_EnableDiagnostics=0
ENTRYPOINT ["dotnet", "AssistanceDispatch.Api.dll"]
