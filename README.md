# stickman-render

Parallel cloud render for StudyCove stickman videos. `job/` holds one project
(anim.html, assets/, timeline.json, mix.flac). The `render` workflow splits the
frames across N runners, joins the slices without re-encoding, adds the audio
at -14 LUFS and uploads the MP4 as the `video` artifact.

Local: `sh cloud_render.sh ~/Downloads/stickman-<slug> ~/Downloads/StudyCove-<slug>.mp4 [shards]`
