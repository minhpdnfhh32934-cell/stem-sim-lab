import * as THREE from 'three';
import { daylight, sunDirection, twilight } from '../../world/clock';

/**
 * What is seen through a room's windows (finish `outside-sky` in a dressing): the sky with slow
 * clouds and the sun, hills in the mist, and far below fields and a town — the main menu's world.
 * Worked out in the shader from the direction looked in alone, so a flat pane reads as a hole in
 * the wall and what is outside stays where it is as the player walks. One unlit material for every
 * pane, no texture, no light; it follows the time of day (world/clock.ts).
 */

/** How far below the rooms' floor the ground lies (m), and a cell of the town: a house and its street. */
const DROP_M = 120;
const CELL_M = 30;
/** The tallest house (m). */
const TALL_M = 34;
/** Cells a look down is followed through before it is lost in the haze. */
const STEPS = 9;
/** How fast the clouds move over (rad/s, overhead). */
const DRIFT = 0.004;

/** The sky's colours by day, at dawn and dusk, and by night: low down, overhead, and the mist. */
const HORIZON = { day: '#d3e7f9', dusk: '#f3b07c', night: '#26365f' };
const ZENITH = { day: '#4b92df', dusk: '#7d86b8', night: '#0f1c3e' };
const HAZE = { day: '#c3d8e6', dusk: '#d9b7a6', night: '#1a2647' };

/** A colour as the shader's (linear) numbers. */
const glsl = (hex: string) => {
  const { r, g, b } = new THREE.Color(hex);
  return `vec3( ${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)} )`;
};

const PARS = /* glsl */ `
varying vec3 vSkyAt;
uniform vec3 uSkyLow;
uniform vec3 uSkyHigh;
uniform vec3 uSkyHaze;
uniform vec3 uSkySun;
uniform vec3 uSkyHour; // daylight, dawn or dusk, the clouds' way

float skyHash( vec2 p ) { // no sine: the same on every card
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float skyNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( skyHash( i ), skyHash( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( skyHash( i + vec2( 0.0, 1.0 ) ), skyHash( i + 1.0 ), f.x ), f.y );
}

/** The sky in direction d (d.y up). */
vec3 skyAbove( vec3 d ) {
  float day = uSkyHour.x;
  vec3 color = mix( uSkyLow, uSkyHigh, 1.0 - exp( - 2.6 * d.y ) );
  float sun = dot( d, uSkySun );
  // Dawn and dusk are warm on the sun's side.
  color += uSkyHour.y * ${glsl('#ff8a4a')} * 0.35 * exp( - 5.0 * d.y ) * max( 0.0, sun );
  // Clouds on a flat layer: larger overhead, thinning out to the horizon.
  vec2 at = d.xz / ( d.y + 0.16 );
  at = vec2( at.x + uSkyHour.z, at.y ) * vec2( 1.1, 1.7 );
  float n = 0.54 * skyNoise( at ) + 0.27 * skyNoise( at * 2.3 + 7.1 ) + 0.13 * skyNoise( at * 5.1 + 3.4 ) + 0.06 * skyNoise( at * 11.0 );
  float cloud = smoothstep( 0.53, 0.72, n ) * smoothstep( 0.03, 0.3, d.y );
  vec3 white = mix( ${glsl('#33416b')}, ${glsl('#ffffff')}, day );
  white = mix( white, ${glsl('#ffc79a')}, 0.6 * uSkyHour.y );
  vec3 cloudy = white * mix( 1.06, 0.8, smoothstep( 0.62, 0.86, n ) ); // thick ones shade themselves
  float up = smoothstep( - 0.03, 0.05, uSkySun.y );
  color += up * ( 0.22 * pow( max( sun, 0.0 ), 18.0 ) + 0.5 * pow( max( sun, 0.0 ), 260.0 ) )
    * mix( ${glsl('#ffd9a8')}, ${glsl('#fff6e2')}, day );
  color = mix( color, cloudy, 0.88 * cloud );
  color += up * ( 1.0 - 0.7 * cloud ) * smoothstep( 0.99945, 0.99975, sun ) * ${glsl('#fff4d8')};
  float stars = ( 1.0 - smoothstep( 0.0, 0.25, day ) ) * ( 1.0 - smoothstep( 0.2, 0.6, uSkyHour.y ) ); // once the glow is gone
  if ( stars > 0.0 ) {
    vec2 field = d.xz / ( d.y + 0.4 ) * 70.0;
    vec2 cell = floor( field );
    float r = skyHash( cell );
    vec2 off = fract( field ) - 0.5 - 0.6 * ( vec2( fract( r * 71.0 ), fract( r * 191.0 ) ) - 0.5 );
    color += stars * ( 1.0 - cloud ) * step( 0.965, r ) * ( 0.25 + 0.75 * fract( r * 37.0 ) )
      * ( 1.0 - smoothstep( 0.05, 0.16, length( off ) ) ) * smoothstep( 0.08, 0.35, d.y );
  }
  return color;
}

/** Two lines of hills standing in the mist, over what is behind them. */
vec3 skyHills( vec3 behind, vec3 d, float light, float soft ) {
  float a = atan( d.z, d.x );
  float far = 0.052 + 0.016 * sin( 3.0 * a + 1.0 ) + 0.012 * sin( 7.0 * a + 2.6 ) + 0.005 * sin( 17.0 * a ) + 0.002 * sin( 41.0 * a );
  float near = 0.026 + 0.010 * sin( 4.0 * a + 4.2 ) + 0.007 * sin( 11.0 * a + 0.7 ) + 0.003 * sin( 23.0 * a + 2.0 ) + 0.0012 * sin( 67.0 * a );
  vec3 color = mix( behind, mix( uSkyHaze, ${glsl('#7e97a8')} * light, 0.5 + 0.5 * smoothstep( 0.0, 0.07, d.y ) ),
    1.0 - smoothstep( far - soft, far + soft, d.y ) );
  return mix( color, mix( uSkyHaze, ${glsl('#5f8068')} * light, 0.45 + 0.55 * smoothstep( - 0.004, 0.034, d.y ) ),
    1.0 - smoothstep( near - soft, near + soft, d.y ) );
}

/** The ground's own colour at p (m): meadows in patches, woods, no houses. */
vec3 skyFields( vec2 p ) {
  float patchy = skyHash( floor( p / vec2( 90.0, 60.0 ) ) );
  vec3 field = mix( ${glsl('#6f9a52')}, ${glsl('#a3b866')}, patchy * patchy );
  float wood = skyNoise( p / 130.0 ) + 0.35 * skyNoise( p / 31.0 );
  return mix( field, ${glsl('#47733f')} * ( 0.8 + 0.4 * skyHash( floor( p / 7.0 ) ) ), smoothstep( 0.74, 0.8, wood ) );
}

/** The land below, looked down on in direction d. */
vec3 skyLand( vec3 d, float light ) {
  float high = cameraPosition.y + ${DROP_M.toFixed(1)};
  float down = max( - d.y, 1e-3 );
  float end = high / down; // where the look meets the ground (along it, m)
  float away = end * length( d.xz );
  float haze = 1.0 - exp( - pow( away / 1800.0, 2.0 ) );
  if ( haze > 0.985 ) return uSkyHaze;
  vec2 at = cameraPosition.xz / ${CELL_M.toFixed(1)};
  vec2 way = d.xz / ${CELL_M.toFixed(1)};
  way += vec2( way.x < 0.0 ? - 1e-6 : 1e-6, way.y < 0.0 ? - 1e-6 : 1e-6 );
  vec2 ground = cameraPosition.xz + d.xz * end;
  vec3 color = skyFields( ground );
  vec3 glow = vec3( 0.0 );
  float bare = 1.0; // no house stands in the look's way to the ground
  float dark = 1.0 - uSkyHour.x;
  // Through the cells from the height of the tallest roof down: the first house met is seen.
  float t = ( high - ${TALL_M.toFixed(1)} ) / down;
  vec2 cell = floor( at + way * t );
  vec2 one = sign( way );
  vec2 every = abs( 1.0 / way );
  vec2 next = ( cell + max( one, 0.0 ) - at ) / way;
  for ( int i = 0; i < ${STEPS}; i ++ ) {
    float r = skyHash( cell );
    float town = skyNoise( cell / 9.0 ) - smoothstep( 25.0, 55.0, length( cell ) ) * 0.6;
    float leave = min( next.x, next.y );
    if ( town > 0.42 ) {
      if ( leave >= end ) color = ${glsl('#8d949b')}; // its street
      if ( r > 0.25 ) {
        float tall = 9.0 + ${(TALL_M - 9).toFixed(1)} * pow( fract( r * 57.0 ), 2.0 );
        float gap = 0.13 + 0.09 * fract( r * 131.0 );
        vec2 a = ( cell + gap - at ) / way;
        vec2 b = ( cell + 1.0 - gap - at ) / way;
        vec2 enter = min( a, b );
        vec2 exit = max( a, b );
        float side = max( enter.x, enter.y );
        float roof = ( high - tall ) / down;
        float hit = max( side, roof );
        if ( hit < min( min( exit.x, exit.y ), end ) ) {
          bare = 0.0;
          float tone = fract( r * 23.0 );
          vec3 wall = tone < 0.45 ? ${glsl('#b48b78')} : tone < 0.8 ? ${glsl('#e3ded4')} : ${glsl('#a9b8c4')};
          if ( roof >= side ) color = mix( ${glsl('#6d7781')}, ${glsl('#aab4bd')}, fract( r * 311.0 ) );
          else {
            vec3 on = cameraPosition + d * hit;
            float along = side == enter.x ? on.z : on.x;
            vec3 face = side == enter.x ? vec3( - one.x, 0.0, 0.0 ) : vec3( 0.0, 0.0, - one.y );
            vec2 pane = vec2( along / 3.2, ( on.y + ${DROP_M.toFixed(1)} ) / 3.4 );
            vec2 inPane = abs( fract( pane ) - 0.5 );
            float window = step( inPane.x, 0.26 ) * step( inPane.y, 0.3 ) * ( 1.0 - smoothstep( 350.0, 900.0, hit ) );
            color = wall * ( 0.72 + 0.45 * max( 0.0, dot( face, uSkySun ) ) );
            color = mix( color, ${glsl('#4c5f70')}, 0.75 * window );
            glow = step( 0.62, skyHash( floor( pane ) + cell ) ) * window * ${glsl('#ffd9a0')};
          }
          haze = 1.0 - exp( - pow( hit * length( d.xz ) / 1800.0, 2.0 ) );
          break;
        }
      } else if ( leave >= end ) color = ${glsl('#5f8f4a')} * ( 0.8 + 0.4 * skyHash( floor( ground / 6.0 ) ) );
    }
    if ( leave >= end ) break;
    if ( next.x < next.y ) { cell.x += one.x; next.x += every.x; }
    else { cell.y += one.y; next.y += every.y; }
  }
  // By night a lamp on the ground in one cell of five; the far ones wider, or they would shimmer.
  float lamp = length( fract( ground / 44.0 ) - 0.5 ) - away / 20000.0;
  glow += bare * step( 0.8, skyHash( floor( ground / 44.0 ) + 5.0 ) ) * ( 1.0 - smoothstep( 0.01, 0.05, lamp ) ) * ${glsl('#ffcf8a')};
  return mix( color * light, uSkyHaze, haze ) + glow * dark * ( 1.0 - 0.8 * haze );
}

vec3 outside() {
  vec3 d = normalize( vSkyAt - cameraPosition );
  float light = mix( 0.13, 1.0, uSkyHour.x );
  float soft = 0.7 * fwidth( d.y ) + 1e-4;
  vec3 color = d.y > - 0.03 ? skyHills( skyAbove( vec3( d.x, max( d.y, 0.0 ), d.z ) ), d, light, soft ) : uSkyHaze;
  if ( d.y < 0.0 ) color = mix( color, skyLand( d, light ), ( 1.0 - smoothstep( - 0.03, 0.0, d.y ) ) );
  return min( color, vec3( 1.7 ) ); // below High's bloom (postLook.ts)
}
`;

/**
 * A grain of one step of the screen's 255, so the slow gradient shows no bands: on the colour as
 * the screen has it, or (High, toned later by post.ts) on the light in proportion to it, which
 * comes to about as much from the night sky to the day's.
 */
const GRAIN = /* glsl */ `
{
  float grain = ( skyHash( gl_FragCoord.xy ) - 0.5 ) / 255.0;
  #ifdef TONE_MAPPING
    gl_FragColor.rgb += grain;
  #else
    gl_FragColor.rgb *= 1.0 + 8.0 * grain;
  #endif
}`;

export class SkyGlass {
  readonly material = new THREE.MeshBasicMaterial({ name: 'sky glass' });
  private readonly uniforms = {
    uSkyLow: { value: new THREE.Color() },
    uSkyHigh: { value: new THREE.Color() },
    uSkyHaze: { value: new THREE.Color() },
    uSkySun: { value: new THREE.Vector3() },
    uSkyHour: { value: new THREE.Vector3(1, 0, 0) },
  };
  private readonly sun: [number, number, number] = [0, 1, 0];

  /** `still`: less motion asked for, the clouds stand. */
  constructor(private readonly still: boolean) {
    const { material, uniforms } = this;
    material.customProgramCacheKey = () => 'sky-glass';
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying vec3 vSkyAt;\nvoid main() {')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvSkyAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${PARS}\nvoid main() {`)
        .replace('#include <color_fragment>', 'diffuseColor.rgb = outside();')
        .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>${GRAIN}`);
    };
    this.update(NOON_S, 0);
  }

  /** The sky's colour over the horizon now (for what mirrors a window). */
  get low(): { readonly value: THREE.Color } {
    return this.uniforms.uSkyLow;
  }

  /** The hour outside, and the clouds `dt` seconds on (nothing is allocated). */
  update(clockS: number, dt: number): void {
    const { uSkyLow, uSkyHigh, uSkyHaze, uSkySun, uSkyHour } = this.uniforms;
    const day = daylight(clockS);
    const dusk = twilight(clockS);
    tint(uSkyLow.value, HORIZON_AT, day, 0.75 * dusk);
    tint(uSkyHigh.value, ZENITH_AT, day, 0.6 * dusk);
    tint(uSkyHaze.value, HAZE_AT, day, 0.7 * dusk);
    sunDirection(clockS, this.sun);
    uSkySun.value.fromArray(this.sun);
    uSkyHour.value.x = day;
    uSkyHour.value.y = dusk;
    if (!this.still) uSkyHour.value.z = (uSkyHour.value.z + DRIFT * dt) % DRIFT_WRAP;
  }

  dispose(): void {
    this.material.dispose();
  }
}

const NOON_S = 450;
/** The clouds' way starts again after this (the noise is far past the eye by then). */
const DRIFT_WRAP = 4096;

type Hours = Record<'day' | 'dusk' | 'night', THREE.Color>;
const hours = (c: Record<keyof Hours, string>): Hours => ({
  day: new THREE.Color(c.day),
  dusk: new THREE.Color(c.dusk),
  night: new THREE.Color(c.night),
});
const HORIZON_AT = hours(HORIZON);
const ZENITH_AT = hours(ZENITH);
const HAZE_AT = hours(HAZE);

function tint(out: THREE.Color, { day, dusk, night }: Hours, light: number, warm: number): void {
  out.lerpColors(night, day, light).lerp(dusk, warm);
}
