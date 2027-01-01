#!/bin/sh
# Recall on Linux and macOS: the database in Docker, the API and the web app. Ctrl+C ends the API and the web app.
set -eu
cd "$(dirname "$0")"

for tool in docker dotnet npm; do
  command -v "$tool" > /dev/null || { echo "Recall needs $tool. See README.md." >&2; exit 1; }
done

if ! docker start recall-pg > /dev/null 2>&1; then
docker run -d --name recall-pg -p 127.0.0.1:25432:5432 -e POSTGRES_USER=recall -e POSTGRES_PASSWORD=recall -e POSTGRES_DB=recall postgres:16-alpine
fi
tries=0
until docker exec recall-pg pg_isready -q -h 127.0.0.1 -U recall; do
  tries=$((tries + 1))
  [ "$tries" -lt 60 ] || { echo "PostgreSQL does not answer: docker logs recall-pg" >&2; exit 1; }
  sleep 1
done

[ -d Recall.Web/node_modules ] || npm --prefix Recall.Web ci --ignore-scripts
dotnet build Recall.Api --nologo -v quiet

trap 'trap - EXIT INT TERM; kill 0' EXIT INT TERM
dotnet run --project Recall.Api --no-build &
npm --prefix Recall.Web run dev &
echo "Recall: http://localhost:25173"
wait
