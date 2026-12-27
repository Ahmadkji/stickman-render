#!/bin/sh
# sh cloud_render.sh <project-dir> <out.mp4> [shards]
# Pushes a stickman project (anim.html, assets/, work/timeline.json, work/mix.wav) to job/,
# runs the parallel GitHub Actions render, waits, and downloads the finished MP4 + cover.
set -e
cd "$(dirname "$0")"
P=$(cd "$1" && pwd); OUT=$2; SHARDS=${3:-12}
FF=$HOME/Downloads/studycove-remotion/node_modules/ffmpeg-static/ffmpeg
T0=$(date +%s)
rm -rf job && mkdir -p job
cp "$P/anim.html" job/ && cp -R "$P/assets" job/ && cp "$P/work/timeline.json" job/
"$FF" -v error -y -i "$P/work/mix.wav" -c:a flac job/mix.flac
git add -A job && git commit -qm "job: $(basename "$P") $(date +%Y-%m-%dT%H:%M)" || echo "(job unchanged)"
git push -q origin main
SHA=$(git rev-parse HEAD)
gh workflow run render.yml -f shards="$SHARDS" -f out_name="$(basename "$OUT")"
# find the run that was just started for this commit
for i in $(seq 1 30); do
  RUN=$(gh run list --workflow render.yml --commit "$SHA" --limit 1 --json databaseId --jq '.[0].databaseId')
  [ -n "$RUN" ] && break; sleep 2
done
echo "run $RUN"
gh run watch "$RUN" --interval 10 --exit-status >/dev/null
T1=$(date +%s)
rm -rf out/dl && gh run download "$RUN" -n video -D out/dl
mkdir -p "$(dirname "$OUT")" && cp "out/dl/$(basename "$OUT")" "$OUT"
cp out/dl/cover.jpg "${OUT%.mp4}-cover.jpg"
echo "cloud render: push->done $((T1 - T0)) s, with download $(( $(date +%s) - T0 )) s -> $OUT"
