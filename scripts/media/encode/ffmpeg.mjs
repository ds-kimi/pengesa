// Video and GIF from the frame list, with ffmpeg from the machine. Every
// output is written without metadata: no container tags, bit-exact flags,
// and the x264 settings block (an SEI unit in the stream) dropped, so no
// encoder string, date or path travels with the files.
import { execFileSync } from 'node:child_process';

const CLEAN = ['-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact'];

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
}

/** H.264 at 30 fps, playable everywhere, from a concat list. */
export function encodeMp4(list, out) {
  ffmpeg([
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-vf',
    'fps=30,format=yuv420p',
    '-c:v',
    'libx264',
    '-crf',
    '20',
    '-preset',
    'slow',
    '-bsf:v',
    'filter_units=remove_types=6',
    '-movflags',
    '+faststart',
    '-metadata:s:v:0',
    'encoder=',
    '-metadata:s:v:0',
    'handler_name=',
    ...CLEAN,
    out,
  ]);
}

/**
 * A looping GIF `width` px wide at 12 fps. One palette for the whole clip,
 * built from the pixels that change, and only changed rectangles stored.
 */
export function encodeGif(mp4, out, width) {
  const filter = `fps=12,scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  ffmpeg(['-i', mp4, '-vf', filter, '-loop', '0', ...CLEAN, out]);
}
