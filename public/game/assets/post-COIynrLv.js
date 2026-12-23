import{a as e,c as t,i as n,l as r,n as i,o as a,r as o,s,t as c}from"./UnrealBloomPass-CFBy2EvK.js";import{$ as l,$t as u,Br as d,Jt as f,N as p,On as m,Q as h,Sr as g,Ur as _,V as v,Vr as y,X as b,Xr as x,Yr as S,an as C,dr as w,ei as T,gt as E,lt as D,pt as O,qt as k,xr as A}from"./BodyModel-CgmpxyhO.js";import{a as j,i as M,n as N,r as P}from"./WorldRenderer-BnjO1ecz.js";var F={name:`GTAOShader`,defines:{PERSPECTIVE_CAMERA:1,SAMPLES:16,NORMAL_VECTOR_TYPE:1,DEPTH_SWIZZLING:`x`,SCREEN_SPACE_RADIUS:0,SCREEN_SPACE_RADIUS_SCALE:100,SCENE_CLIP_BOX:0},uniforms:{tNormal:{value:null},tDepth:{value:null},tNoise:{value:null},resolution:{value:new S},cameraNear:{value:null},cameraFar:{value:null},cameraProjectionMatrix:{value:new k},cameraProjectionMatrixInverse:{value:new k},cameraWorldMatrix:{value:new k},radius:{value:.25},distanceExponent:{value:1},thickness:{value:1},distanceFallOff:{value:1},scale:{value:1},sceneBoxMin:{value:new x(-1,-1,-1)},sceneBoxMax:{value:new x(1,1,1)}},vertexShader:`

		varying vec2 vUv;

		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,fragmentShader:`
		varying vec2 vUv;
		uniform highp sampler2D tNormal;
		uniform highp sampler2D tDepth;
		uniform sampler2D tNoise;
		uniform vec2 resolution;
		uniform float cameraNear;
		uniform float cameraFar;
		uniform mat4 cameraProjectionMatrix;
		uniform mat4 cameraProjectionMatrixInverse;
		uniform mat4 cameraWorldMatrix;
		uniform float radius;
		uniform float distanceExponent;
		uniform float thickness;
		uniform float distanceFallOff;
		uniform float scale;
		#if SCENE_CLIP_BOX == 1
			uniform vec3 sceneBoxMin;
			uniform vec3 sceneBoxMax;
		#endif

		#include <common>
		#include <packing>

		#ifndef FRAGMENT_OUTPUT
		#define FRAGMENT_OUTPUT vec4(vec3(ao), 1.)
		#endif

		vec3 getViewPosition( const in vec2 screenPosition, const in float depth ) {
			#ifdef USE_REVERSED_DEPTH_BUFFER
				vec4 clipSpacePosition = vec4( vec2( screenPosition ) * 2.0 - 1.0, depth, 1.0 );
			#else
				vec4 clipSpacePosition = vec4( vec3( screenPosition, depth ) * 2.0 - 1.0, 1.0 );
			#endif
			vec4 viewSpacePosition = cameraProjectionMatrixInverse * clipSpacePosition;
			return viewSpacePosition.xyz / viewSpacePosition.w;
		}

		float getDepth(const vec2 uv) {
			return textureLod(tDepth, uv.xy, 0.0).DEPTH_SWIZZLING;
		}

		float fetchDepth(const ivec2 uv) {
			return texelFetch(tDepth, uv.xy, 0).DEPTH_SWIZZLING;
		}

		float getViewZ(const in float depth) {
			#if PERSPECTIVE_CAMERA == 1
				return perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
			#else
				return orthographicDepthToViewZ(depth, cameraNear, cameraFar);
			#endif
		}

		vec3 computeNormalFromDepth(const vec2 uv) {
			vec2 size = vec2(textureSize(tDepth, 0));
			ivec2 p = ivec2(uv * size);
			float c0 = fetchDepth(p);
			float l2 = fetchDepth(p - ivec2(2, 0));
			float l1 = fetchDepth(p - ivec2(1, 0));
			float r1 = fetchDepth(p + ivec2(1, 0));
			float r2 = fetchDepth(p + ivec2(2, 0));
			float b2 = fetchDepth(p - ivec2(0, 2));
			float b1 = fetchDepth(p - ivec2(0, 1));
			float t1 = fetchDepth(p + ivec2(0, 1));
			float t2 = fetchDepth(p + ivec2(0, 2));
			float dl = abs((2.0 * l1 - l2) - c0);
			float dr = abs((2.0 * r1 - r2) - c0);
			float db = abs((2.0 * b1 - b2) - c0);
			float dt = abs((2.0 * t1 - t2) - c0);
			vec3 ce = getViewPosition(uv, c0).xyz;
			vec3 dpdx = (dl < dr) ? ce - getViewPosition((uv - vec2(1.0 / size.x, 0.0)), l1).xyz : -ce + getViewPosition((uv + vec2(1.0 / size.x, 0.0)), r1).xyz;
			vec3 dpdy = (db < dt) ? ce - getViewPosition((uv - vec2(0.0, 1.0 / size.y)), b1).xyz : -ce + getViewPosition((uv + vec2(0.0, 1.0 / size.y)), t1).xyz;
			return normalize(cross(dpdx, dpdy));
		}

		vec3 getViewNormal(const vec2 uv) {
			#if NORMAL_VECTOR_TYPE == 2
				return normalize(textureLod(tNormal, uv, 0.).rgb);
			#elif NORMAL_VECTOR_TYPE == 1
				return unpackRGBToNormal(textureLod(tNormal, uv, 0.).rgb);
			#else
				return computeNormalFromDepth(uv);
			#endif
		}

		vec3 getSceneUvAndDepth(vec3 sampleViewPos) {
			vec4 sampleClipPos = cameraProjectionMatrix * vec4(sampleViewPos, 1.);
			vec2 sampleUv = sampleClipPos.xy / sampleClipPos.w * 0.5 + 0.5;
			float sampleSceneDepth = getDepth(sampleUv);
			return vec3(sampleUv, sampleSceneDepth);
		}

		void main() {
			float depth = getDepth(vUv.xy);

			#ifdef USE_REVERSED_DEPTH_BUFFER
				if (depth <= 0.0) {
					discard;
					return;
				}
			#else
				if (depth >= 1.0) {
					discard;
					return;
				}
			#endif
			
			vec3 viewPos = getViewPosition(vUv, depth);
			vec3 viewNormal = getViewNormal(vUv);

			float radiusToUse = radius;
			float distanceFalloffToUse = thickness;
			#if SCREEN_SPACE_RADIUS == 1
				float radiusScale = getViewPosition(vec2(0.5 + float(SCREEN_SPACE_RADIUS_SCALE) / resolution.x, 0.0), depth).x;
				radiusToUse *= radiusScale;
				distanceFalloffToUse *= radiusScale;
			#endif

			#if SCENE_CLIP_BOX == 1
				vec3 worldPos = (cameraWorldMatrix * vec4(viewPos, 1.0)).xyz;
				float boxDistance = length(max(vec3(0.0), max(sceneBoxMin - worldPos, worldPos - sceneBoxMax)));
				if (boxDistance > radiusToUse) {
					discard;
					return;
				}
			#endif

			vec2 noiseResolution = vec2(textureSize(tNoise, 0));
			vec2 noiseUv = vUv * resolution / noiseResolution;
			vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);
			vec3 randomVec = noiseTexel.xyz * 2.0 - 1.0;
			vec3 tangent = normalize(vec3(randomVec.xy, 0.));
			vec3 bitangent = vec3(-tangent.y, tangent.x, 0.);
			mat3 kernelMatrix = mat3(tangent, bitangent, vec3(0., 0., 1.));

			const int DIRECTIONS = SAMPLES < 30 ? 3 : 5;
			const int STEPS = (SAMPLES + DIRECTIONS - 1) / DIRECTIONS;
			float ao = 0.0;
			for (int i = 0; i < DIRECTIONS; ++i) {

				float angle = float(i) / float(DIRECTIONS) * PI;
				vec4 sampleDir = vec4(cos(angle), sin(angle), 0., 0.5 + 0.5 * noiseTexel.w);
				sampleDir.xyz = normalize(kernelMatrix * sampleDir.xyz);

				vec3 viewDir = normalize(-viewPos.xyz);
				vec3 sliceBitangent = normalize(cross(sampleDir.xyz, viewDir));
				vec3 sliceTangent = cross(sliceBitangent, viewDir);
				vec3 normalInSlice = normalize(viewNormal - sliceBitangent * dot(viewNormal, sliceBitangent));

				vec3 tangentToNormalInSlice = cross(normalInSlice, sliceBitangent);
				vec2 cosHorizons = vec2(dot(viewDir, tangentToNormalInSlice), dot(viewDir, -tangentToNormalInSlice));

				for (int j = 0; j < STEPS; ++j) {
					vec3 sampleViewOffset = sampleDir.xyz * radiusToUse * sampleDir.w * pow(float(j + 1) / float(STEPS), distanceExponent);

					vec3 sampleSceneUvDepth = getSceneUvAndDepth(viewPos + sampleViewOffset);
					vec3 sampleSceneViewPos = getViewPosition(sampleSceneUvDepth.xy, sampleSceneUvDepth.z);
					vec3 viewDelta = sampleSceneViewPos - viewPos;
					if (abs(viewDelta.z) < thickness) {
						float sampleCosHorizon = dot(viewDir, normalize(viewDelta));
						cosHorizons.x += max(0., (sampleCosHorizon - cosHorizons.x) * mix(1., 2. / float(j + 2), distanceFallOff));
					}

					sampleSceneUvDepth = getSceneUvAndDepth(viewPos - sampleViewOffset);
					sampleSceneViewPos = getViewPosition(sampleSceneUvDepth.xy, sampleSceneUvDepth.z);
					viewDelta = sampleSceneViewPos - viewPos;
					if (abs(viewDelta.z) < thickness) {
						float sampleCosHorizon = dot(viewDir, normalize(viewDelta));
						cosHorizons.y += max(0., (sampleCosHorizon - cosHorizons.y) * mix(1., 2. / float(j + 2), distanceFallOff));
					}
				}

				vec2 sinHorizons = sqrt(1. - cosHorizons * cosHorizons);
				float nx = dot(normalInSlice, sliceTangent);
				float ny = dot(normalInSlice, viewDir);
				float nxb = 1. / 2. * (acos(cosHorizons.y) - acos(cosHorizons.x) + sinHorizons.x * cosHorizons.x - sinHorizons.y * cosHorizons.y);
				float nyb = 1. / 2. * (2. - cosHorizons.x * cosHorizons.x - cosHorizons.y * cosHorizons.y);
				float occlusion = nx * nxb + ny * nyb;
				ao += occlusion;
			}

			ao = clamp(ao / float(DIRECTIONS), 0., 1.);
		#if SCENE_CLIP_BOX == 1
			ao = mix(ao, 1., smoothstep(0., radiusToUse, boxDistance));
		#endif
			ao = pow(ao, scale);

			gl_FragColor = FRAGMENT_OUTPUT;
		}`},I={name:`GTAODepthShader`,defines:{PERSPECTIVE_CAMERA:1},uniforms:{tDepth:{value:null},cameraNear:{value:null},cameraFar:{value:null}},vertexShader:`
		varying vec2 vUv;

		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,fragmentShader:`
		uniform sampler2D tDepth;
		uniform float cameraNear;
		uniform float cameraFar;
		varying vec2 vUv;

		#include <packing>

		float getLinearDepth( const in vec2 screenPosition ) {
			#if PERSPECTIVE_CAMERA == 1
				float fragCoordZ = texture2D( tDepth, screenPosition ).x;
				float viewZ = perspectiveDepthToViewZ( fragCoordZ, cameraNear, cameraFar );
				return viewZToOrthographicDepth( viewZ, cameraNear, cameraFar );
			#else
				return texture2D( tDepth, screenPosition ).x;
			#endif
		}

		void main() {
			float depth = getLinearDepth( vUv );
			gl_FragColor = vec4( vec3( 1.0 - depth ), 1.0 );

		}`},L={name:`GTAOBlendShader`,uniforms:{tDiffuse:{value:null},intensity:{value:1}},vertexShader:`
		varying vec2 vUv;

		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,fragmentShader:`
		uniform float intensity;
		uniform sampler2D tDiffuse;
		varying vec2 vUv;

		void main() {
			vec4 texel = texture2D( tDiffuse, vUv );
			gl_FragColor = vec4(mix(vec3(1.), texel.rgb, intensity), texel.a);
		}`};function ee(e=5){let t=Math.floor(e)%2==0?Math.floor(e)+1:Math.floor(e),n=te(t),r=n.length,i=new Uint8Array(r*4);for(let e=0;e<r;++e){let t=n[e],a=2*Math.PI*t/r,o=new x(Math.cos(a),Math.sin(a),0).normalize();i[e*4]=(o.x*.5+.5)*255,i[e*4+1]=(o.y*.5+.5)*255,i[e*4+2]=127,i[e*4+3]=255}let a=new b(i,t,t);return a.wrapS=w,a.wrapT=w,a.needsUpdate=!0,a}function te(e){let t=Math.floor(e)%2==0?Math.floor(e)+1:Math.floor(e),n=t*t,r=Array(n).fill(0),i=Math.floor(t/2),a=t-1;for(let e=1;e<=n;)i===-1&&a===t?(a=t-2,i=0):(a===t&&(a=0),i<0&&(i=t-1)),r[i*t+a]===0?(r[i*t+a]=e++,a++,i--):(a-=2,i++);return r}var R={name:`PoissonDenoiseShader`,defines:{SAMPLES:16,SAMPLE_VECTORS:z(16,2,1),NORMAL_VECTOR_TYPE:1,DEPTH_VALUE_SOURCE:0},uniforms:{tDiffuse:{value:null},tNormal:{value:null},tDepth:{value:null},tNoise:{value:null},resolution:{value:new S},cameraProjectionMatrixInverse:{value:new k},lumaPhi:{value:5},depthPhi:{value:5},normalPhi:{value:5},radius:{value:4},index:{value:0}},vertexShader:`

		varying vec2 vUv;

		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,fragmentShader:`

		varying vec2 vUv;

		uniform sampler2D tDiffuse;
		uniform sampler2D tNormal;
		uniform sampler2D tDepth;
		uniform sampler2D tNoise;
		uniform vec2 resolution;
		uniform mat4 cameraProjectionMatrixInverse;
		uniform float lumaPhi;
		uniform float depthPhi;
		uniform float normalPhi;
		uniform float radius;
		uniform int index;

		#include <common>
		#include <packing>

		#ifndef SAMPLE_LUMINANCE
		#define SAMPLE_LUMINANCE dot(vec3(0.2125, 0.7154, 0.0721), a)
		#endif

		#ifndef FRAGMENT_OUTPUT
		#define FRAGMENT_OUTPUT vec4(denoised, 1.)
		#endif

		float getLuminance(const in vec3 a) {
			return SAMPLE_LUMINANCE;
		}

		const vec3 poissonDisk[SAMPLES] = SAMPLE_VECTORS;

		vec3 getViewPosition( const in vec2 screenPosition, const in float depth ) {
			#ifdef USE_REVERSED_DEPTH_BUFFER
				vec4 clipSpacePosition = vec4( vec2( screenPosition ) * 2.0 - 1.0, depth, 1.0 );
			#else
				vec4 clipSpacePosition = vec4( vec3( screenPosition, depth ) * 2.0 - 1.0, 1.0 );
			#endif
			vec4 viewSpacePosition = cameraProjectionMatrixInverse * clipSpacePosition;
			return viewSpacePosition.xyz / viewSpacePosition.w;
		}

		float getDepth(const vec2 uv) {
		#if DEPTH_VALUE_SOURCE == 1
			return textureLod(tDepth, uv.xy, 0.0).a;
		#else
			return textureLod(tDepth, uv.xy, 0.0).r;
		#endif
		}

		float fetchDepth(const ivec2 uv) {
			#if DEPTH_VALUE_SOURCE == 1
				return texelFetch(tDepth, uv.xy, 0).a;
			#else
				return texelFetch(tDepth, uv.xy, 0).r;
			#endif
		}

		vec3 computeNormalFromDepth(const vec2 uv) {
			vec2 size = vec2(textureSize(tDepth, 0));
			ivec2 p = ivec2(uv * size);
			float c0 = fetchDepth(p);
			float l2 = fetchDepth(p - ivec2(2, 0));
			float l1 = fetchDepth(p - ivec2(1, 0));
			float r1 = fetchDepth(p + ivec2(1, 0));
			float r2 = fetchDepth(p + ivec2(2, 0));
			float b2 = fetchDepth(p - ivec2(0, 2));
			float b1 = fetchDepth(p - ivec2(0, 1));
			float t1 = fetchDepth(p + ivec2(0, 1));
			float t2 = fetchDepth(p + ivec2(0, 2));
			float dl = abs((2.0 * l1 - l2) - c0);
			float dr = abs((2.0 * r1 - r2) - c0);
			float db = abs((2.0 * b1 - b2) - c0);
			float dt = abs((2.0 * t1 - t2) - c0);
			vec3 ce = getViewPosition(uv, c0).xyz;
			vec3 dpdx = (dl < dr) ?  ce - getViewPosition((uv - vec2(1.0 / size.x, 0.0)), l1).xyz
									: -ce + getViewPosition((uv + vec2(1.0 / size.x, 0.0)), r1).xyz;
			vec3 dpdy = (db < dt) ?  ce - getViewPosition((uv - vec2(0.0, 1.0 / size.y)), b1).xyz
									: -ce + getViewPosition((uv + vec2(0.0, 1.0 / size.y)), t1).xyz;
			return normalize(cross(dpdx, dpdy));
		}

		vec3 getViewNormal(const vec2 uv) {
		#if NORMAL_VECTOR_TYPE == 2
			return normalize(textureLod(tNormal, uv, 0.).rgb);
		#elif NORMAL_VECTOR_TYPE == 1
			return unpackRGBToNormal(textureLod(tNormal, uv, 0.).rgb);
		#else
			return computeNormalFromDepth(uv);
		#endif
		}

		void denoiseSample(in vec3 center, in vec3 viewNormal, in vec3 viewPos, in vec2 sampleUv, inout vec3 denoised, inout float totalWeight) {
			vec4 sampleTexel = textureLod(tDiffuse, sampleUv, 0.0);
			float sampleDepth = getDepth(sampleUv);
			vec3 sampleNormal = getViewNormal(sampleUv);
			vec3 neighborColor = sampleTexel.rgb;
			vec3 viewPosSample = getViewPosition(sampleUv, sampleDepth);

			float normalDiff = dot(viewNormal, sampleNormal);
			float normalSimilarity = pow(max(normalDiff, 0.), normalPhi);
			float lumaDiff = abs(getLuminance(neighborColor) - getLuminance(center));
			float lumaSimilarity = max(1.0 - lumaDiff / lumaPhi, 0.0);
			float depthDiff = abs(dot(viewPos - viewPosSample, viewNormal));
			float depthSimilarity = max(1. - depthDiff / depthPhi, 0.);
			float w = lumaSimilarity * depthSimilarity * normalSimilarity;

			denoised += w * neighborColor;
			totalWeight += w;
		}

		void main() {
			float depth = getDepth(vUv.xy);
			vec3 viewNormal = getViewNormal(vUv);
			if (depth == 1. || dot(viewNormal, viewNormal) == 0.) {
				discard;
				return;
			}
			vec4 texel = textureLod(tDiffuse, vUv, 0.0);
			vec3 center = texel.rgb;
			vec3 viewPos = getViewPosition(vUv, depth);

			vec2 noiseResolution = vec2(textureSize(tNoise, 0));
			vec2 noiseUv = vUv * resolution / noiseResolution;
			vec4 noiseTexel = textureLod(tNoise, noiseUv, 0.0);
      		vec2 noiseVec = vec2(sin(noiseTexel[index % 4] * 2. * PI), cos(noiseTexel[index % 4] * 2. * PI));
    		mat2 rotationMatrix = mat2(noiseVec.x, -noiseVec.y, noiseVec.x, noiseVec.y);

			float totalWeight = 1.0;
			vec3 denoised = texel.rgb;
			for (int i = 0; i < SAMPLES; i++) {
				vec3 sampleDir = poissonDisk[i];
				vec2 offset = rotationMatrix * (sampleDir.xy * (1. + sampleDir.z * (radius - 1.)) / resolution);
				vec2 sampleUv = vUv + offset;
				denoiseSample(center, viewNormal, viewPos, sampleUv, denoised, totalWeight);
			}

			if (totalWeight > 0.) {
				denoised /= totalWeight;
			}
			gl_FragColor = FRAGMENT_OUTPUT;
		}`};function z(e,t,n){let r=B(e,t,n),i=`vec3[SAMPLES](`;for(let t=0;t<e;t++){let n=r[t];i+=`vec3(${n.x}, ${n.y}, ${n.z})${t<e-1?`,`:`)`}`}return i}function B(e,t,n){let r=[];for(let i=0;i<e;i++){let a=2*Math.PI*t*i/e,o=(i/(e-1))**n;r.push(new x(Math.cos(a),Math.sin(a),o))}return r}var V=class{constructor(e=Math){this.grad3=[[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]],this.grad4=[[0,1,1,1],[0,1,1,-1],[0,1,-1,1],[0,1,-1,-1],[0,-1,1,1],[0,-1,1,-1],[0,-1,-1,1],[0,-1,-1,-1],[1,0,1,1],[1,0,1,-1],[1,0,-1,1],[1,0,-1,-1],[-1,0,1,1],[-1,0,1,-1],[-1,0,-1,1],[-1,0,-1,-1],[1,1,0,1],[1,1,0,-1],[1,-1,0,1],[1,-1,0,-1],[-1,1,0,1],[-1,1,0,-1],[-1,-1,0,1],[-1,-1,0,-1],[1,1,1,0],[1,1,-1,0],[1,-1,1,0],[1,-1,-1,0],[-1,1,1,0],[-1,1,-1,0],[-1,-1,1,0],[-1,-1,-1,0]],this.p=[];for(let t=0;t<256;t++)this.p[t]=Math.floor(e.random()*256);this.perm=[];for(let e=0;e<512;e++)this.perm[e]=this.p[e&255];this.simplex=[[0,1,2,3],[0,1,3,2],[0,0,0,0],[0,2,3,1],[0,0,0,0],[0,0,0,0],[0,0,0,0],[1,2,3,0],[0,2,1,3],[0,0,0,0],[0,3,1,2],[0,3,2,1],[0,0,0,0],[0,0,0,0],[0,0,0,0],[1,3,2,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[1,2,0,3],[0,0,0,0],[1,3,0,2],[0,0,0,0],[0,0,0,0],[0,0,0,0],[2,3,0,1],[2,3,1,0],[1,0,2,3],[1,0,3,2],[0,0,0,0],[0,0,0,0],[0,0,0,0],[2,0,3,1],[0,0,0,0],[2,1,3,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0],[2,0,1,3],[0,0,0,0],[0,0,0,0],[0,0,0,0],[3,0,1,2],[3,0,2,1],[0,0,0,0],[3,1,2,0],[2,1,0,3],[0,0,0,0],[0,0,0,0],[0,0,0,0],[3,1,0,2],[0,0,0,0],[3,2,0,1],[3,2,1,0]]}noise(e,t){let n,r,i,a=.5*(Math.sqrt(3)-1),o=(e+t)*a,s=Math.floor(e+o),c=Math.floor(t+o),l=(3-Math.sqrt(3))/6,u=(s+c)*l,d=s-u,f=c-u,p=e-d,m=t-f,h,g;p>m?(h=1,g=0):(h=0,g=1);let _=p-h+l,v=m-g+l,y=p-1+2*l,b=m-1+2*l,x=s&255,S=c&255,C=this.perm[x+this.perm[S]]%12,w=this.perm[x+h+this.perm[S+g]]%12,T=this.perm[x+1+this.perm[S+1]]%12,E=.5-p*p-m*m;E<0?n=0:(E*=E,n=E*E*this._dot(this.grad3[C],p,m));let D=.5-_*_-v*v;D<0?r=0:(D*=D,r=D*D*this._dot(this.grad3[w],_,v));let O=.5-y*y-b*b;return O<0?i=0:(O*=O,i=O*O*this._dot(this.grad3[T],y,b)),70*(n+r+i)}noise3d(e,t,n){let r,i,a,o,s=(e+t+n)*(1/3),c=Math.floor(e+s),l=Math.floor(t+s),u=Math.floor(n+s),d=1/6,f=(c+l+u)*d,p=c-f,m=l-f,h=u-f,g=e-p,_=t-m,v=n-h,y,b,x,S,C,w;g>=_?_>=v?(y=1,x=b=0,C=S=1,w=0):g>=v?(y=1,x=b=0,S=1,C=0,w=1):(b=y=0,S=x=1,C=0,w=1):_<v?(b=y=0,x=1,S=0,w=C=1):g<v?(y=0,b=1,S=x=0,w=C=1):(y=0,b=1,x=0,C=S=1,w=0);let T=g-y+d,E=_-b+d,D=v-x+d,O=g-S+2*d,k=_-C+2*d,A=v-w+2*d,j=g-1+3*d,M=_-1+3*d,N=v-1+3*d,P=c&255,F=l&255,I=u&255,L=this.perm[P+this.perm[F+this.perm[I]]]%12,ee=this.perm[P+y+this.perm[F+b+this.perm[I+x]]]%12,te=this.perm[P+S+this.perm[F+C+this.perm[I+w]]]%12,R=this.perm[P+1+this.perm[F+1+this.perm[I+1]]]%12,z=.6-g*g-_*_-v*v;z<0?r=0:(z*=z,r=z*z*this._dot3(this.grad3[L],g,_,v));let B=.6-T*T-E*E-D*D;B<0?i=0:(B*=B,i=B*B*this._dot3(this.grad3[ee],T,E,D));let V=.6-O*O-k*k-A*A;V<0?a=0:(V*=V,a=V*V*this._dot3(this.grad3[te],O,k,A));let H=.6-j*j-M*M-N*N;return H<0?o=0:(H*=H,o=H*H*this._dot3(this.grad3[R],j,M,N)),32*(r+i+a+o)}noise4d(e,t,n,r){let i=this.grad4,a=this.simplex,o=this.perm,s=(Math.sqrt(5)-1)/4,c=(5-Math.sqrt(5))/20,l,u,d,f,p,m=(e+t+n+r)*s,h=Math.floor(e+m),g=Math.floor(t+m),_=Math.floor(n+m),v=Math.floor(r+m),y=(h+g+_+v)*c,b=h-y,x=g-y,S=_-y,C=v-y,w=e-b,T=t-x,E=n-S,D=r-C,O=w>T?32:0,k=w>E?16:0,A=T>E?8:0,j=w>D?4:0,M=T>D?2:0,N=+(E>D),P=O+k+A+j+M+N,F=+(a[P][0]>=3),I=+(a[P][1]>=3),L=+(a[P][2]>=3),ee=+(a[P][3]>=3),te=+(a[P][0]>=2),R=+(a[P][1]>=2),z=+(a[P][2]>=2),B=+(a[P][3]>=2),V=+(a[P][0]>=1),H=+(a[P][1]>=1),ne=+(a[P][2]>=1),re=+(a[P][3]>=1),ie=w-F+c,ae=T-I+c,oe=E-L+c,U=D-ee+c,W=w-te+2*c,G=T-R+2*c,K=E-z+2*c,q=D-B+2*c,se=w-V+3*c,J=T-H+3*c,ce=E-ne+3*c,Y=D-re+3*c,le=w-1+4*c,ue=T-1+4*c,de=E-1+4*c,et=D-1+4*c,X=h&255,Z=g&255,Q=_&255,tt=v&255,nt=o[X+o[Z+o[Q+o[tt]]]]%32,rt=o[X+F+o[Z+I+o[Q+L+o[tt+ee]]]]%32,it=o[X+te+o[Z+R+o[Q+z+o[tt+B]]]]%32,at=o[X+V+o[Z+H+o[Q+ne+o[tt+re]]]]%32,ot=o[X+1+o[Z+1+o[Q+1+o[tt+1]]]]%32,$=.6-w*w-T*T-E*E-D*D;$<0?l=0:($*=$,l=$*$*this._dot4(i[nt],w,T,E,D));let st=.6-ie*ie-ae*ae-oe*oe-U*U;st<0?u=0:(st*=st,u=st*st*this._dot4(i[rt],ie,ae,oe,U));let ct=.6-W*W-G*G-K*K-q*q;ct<0?d=0:(ct*=ct,d=ct*ct*this._dot4(i[it],W,G,K,q));let lt=.6-se*se-J*J-ce*ce-Y*Y;lt<0?f=0:(lt*=lt,f=lt*lt*this._dot4(i[at],se,J,ce,Y));let ut=.6-le*le-ue*ue-de*de-et*et;return ut<0?p=0:(ut*=ut,p=ut*ut*this._dot4(i[ot],le,ue,de,et)),27*(l+u+d+f+p)}_dot(e,t,n){return e[0]*t+e[1]*n}_dot3(e,t,n,r){return e[0]*t+e[1]*n+e[2]*r}_dot4(e,t,n,r,i){return e[0]*t+e[1]*n+e[2]*r+e[3]*i}},H=class e extends t{constructor(e,t,n=512,i=512,a,o,c){super(),this.width=n,this.height=i,this.clear=!0,this.camera=t,this.scene=e,this.output=0,this._renderGBuffer=!0,this._visibilityCache=[],this.blendIntensity=1,this.pdRings=2,this.pdRadiusExponent=2,this.pdSamples=16,this.gtaoNoiseTexture=ee(),this.pdNoiseTexture=this._generateNoise(),this.gtaoRenderTarget=new T(this.width,this.height,{type:E,depthBuffer:!1}),this.pdRenderTarget=this.gtaoRenderTarget.clone(),this.gtaoMaterial=new g({defines:Object.assign({},F.defines),uniforms:d.clone(F.uniforms),vertexShader:F.vertexShader,fragmentShader:F.fragmentShader,blending:0,depthTest:!1,depthWrite:!1}),this.gtaoMaterial.defines.PERSPECTIVE_CAMERA=+!!this.camera.isPerspectiveCamera,this.gtaoMaterial.uniforms.tNoise.value=this.gtaoNoiseTexture,this.gtaoMaterial.uniforms.resolution.value.set(this.width,this.height),this.gtaoMaterial.uniforms.cameraNear.value=this.camera.near,this.gtaoMaterial.uniforms.cameraFar.value=this.camera.far,this.normalMaterial=new u,this.normalMaterial.blending=0,this.pdMaterial=new g({defines:Object.assign({},R.defines),uniforms:d.clone(R.uniforms),vertexShader:R.vertexShader,fragmentShader:R.fragmentShader,depthTest:!1,depthWrite:!1}),this.pdMaterial.uniforms.tDiffuse.value=this.gtaoRenderTarget.texture,this.pdMaterial.uniforms.tNoise.value=this.pdNoiseTexture,this.pdMaterial.uniforms.resolution.value.set(this.width,this.height),this.pdMaterial.uniforms.lumaPhi.value=10,this.pdMaterial.uniforms.depthPhi.value=2,this.pdMaterial.uniforms.normalPhi.value=3,this.pdMaterial.uniforms.radius.value=8,this.depthRenderMaterial=new g({defines:Object.assign({},I.defines),uniforms:d.clone(I.uniforms),vertexShader:I.vertexShader,fragmentShader:I.fragmentShader,blending:0}),this.depthRenderMaterial.uniforms.cameraNear.value=this.camera.near,this.depthRenderMaterial.uniforms.cameraFar.value=this.camera.far,this.copyMaterial=new g({uniforms:d.clone(r.uniforms),vertexShader:r.vertexShader,fragmentShader:r.fragmentShader,transparent:!0,depthTest:!1,depthWrite:!1,blendSrc:208,blendDst:200,blendEquation:100,blendSrcAlpha:206,blendDstAlpha:200,blendEquationAlpha:100}),this.blendMaterial=new g({uniforms:d.clone(L.uniforms),vertexShader:L.vertexShader,fragmentShader:L.fragmentShader,transparent:!0,depthTest:!1,depthWrite:!1,blending:5,blendSrc:208,blendDst:200,blendEquation:100,blendSrcAlpha:206,blendDstAlpha:200,blendEquationAlpha:100}),this._fsQuad=new s(null),this._originalClearColor=new v,this.setGBuffer(a?a.depthTexture:void 0,a?a.normalTexture:void 0),o!==void 0&&this.updateGtaoMaterial(o),c!==void 0&&this.updatePdMaterial(c)}setSize(e,t){this.width=e,this.height=t,this.gtaoRenderTarget.setSize(e,t),this.normalRenderTarget.setSize(e,t),this.pdRenderTarget.setSize(e,t),this.gtaoMaterial.uniforms.resolution.value.set(e,t),this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix),this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse),this.pdMaterial.uniforms.resolution.value.set(e,t),this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse)}dispose(){this.gtaoNoiseTexture.dispose(),this.pdNoiseTexture.dispose(),this.normalRenderTarget.dispose(),this.gtaoRenderTarget.dispose(),this.pdRenderTarget.dispose(),this.normalMaterial.dispose(),this.pdMaterial.dispose(),this.copyMaterial.dispose(),this.depthRenderMaterial.dispose(),this._fsQuad.dispose()}get gtaoMap(){return this.pdRenderTarget.texture}setGBuffer(e,t){e===void 0?(this.depthTexture=new l,this.depthTexture.format=h,this.depthTexture.type=_,this.normalRenderTarget=new T(this.width,this.height,{minFilter:C,magFilter:C,type:E,depthTexture:this.depthTexture}),this.normalTexture=this.normalRenderTarget.texture,this._renderGBuffer=!0):(this.depthTexture=e,this.normalTexture=t,this._renderGBuffer=!1);let n=+!!this.normalTexture,r=this.depthTexture===this.normalTexture?`w`:`x`;this.gtaoMaterial.defines.NORMAL_VECTOR_TYPE=n,this.gtaoMaterial.defines.DEPTH_SWIZZLING=r,this.gtaoMaterial.uniforms.tNormal.value=this.normalTexture,this.gtaoMaterial.uniforms.tDepth.value=this.depthTexture,this.pdMaterial.defines.NORMAL_VECTOR_TYPE=n,this.pdMaterial.defines.DEPTH_SWIZZLING=r,this.pdMaterial.uniforms.tNormal.value=this.normalTexture,this.pdMaterial.uniforms.tDepth.value=this.depthTexture,this.depthRenderMaterial.uniforms.tDepth.value=this.normalRenderTarget.depthTexture}setSceneClipBox(e){e?(this.gtaoMaterial.needsUpdate=this.gtaoMaterial.defines.SCENE_CLIP_BOX!==1,this.gtaoMaterial.defines.SCENE_CLIP_BOX=1,this.gtaoMaterial.uniforms.sceneBoxMin.value.copy(e.min),this.gtaoMaterial.uniforms.sceneBoxMax.value.copy(e.max)):(this.gtaoMaterial.needsUpdate=this.gtaoMaterial.defines.SCENE_CLIP_BOX===0,this.gtaoMaterial.defines.SCENE_CLIP_BOX=0)}updateGtaoMaterial(e){e.radius!==void 0&&(this.gtaoMaterial.uniforms.radius.value=e.radius),e.distanceExponent!==void 0&&(this.gtaoMaterial.uniforms.distanceExponent.value=e.distanceExponent),e.thickness!==void 0&&(this.gtaoMaterial.uniforms.thickness.value=e.thickness),e.distanceFallOff!==void 0&&(this.gtaoMaterial.uniforms.distanceFallOff.value=e.distanceFallOff,this.gtaoMaterial.needsUpdate=!0),e.scale!==void 0&&(this.gtaoMaterial.uniforms.scale.value=e.scale),e.samples!==void 0&&e.samples!==this.gtaoMaterial.defines.SAMPLES&&(this.gtaoMaterial.defines.SAMPLES=e.samples,this.gtaoMaterial.needsUpdate=!0),e.screenSpaceRadius!==void 0&&+!!e.screenSpaceRadius!==this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS&&(this.gtaoMaterial.defines.SCREEN_SPACE_RADIUS=+!!e.screenSpaceRadius,this.gtaoMaterial.needsUpdate=!0)}updatePdMaterial(e){let t=!1;e.lumaPhi!==void 0&&(this.pdMaterial.uniforms.lumaPhi.value=e.lumaPhi),e.depthPhi!==void 0&&(this.pdMaterial.uniforms.depthPhi.value=e.depthPhi),e.normalPhi!==void 0&&(this.pdMaterial.uniforms.normalPhi.value=e.normalPhi),e.radius!==void 0&&e.radius!==this.radius&&(this.pdMaterial.uniforms.radius.value=e.radius),e.radiusExponent!==void 0&&e.radiusExponent!==this.pdRadiusExponent&&(this.pdRadiusExponent=e.radiusExponent,t=!0),e.rings!==void 0&&e.rings!==this.pdRings&&(this.pdRings=e.rings,t=!0),e.samples!==void 0&&e.samples!==this.pdSamples&&(this.pdSamples=e.samples,t=!0),t&&(this.pdMaterial.defines.SAMPLES=this.pdSamples,this.pdMaterial.defines.SAMPLE_VECTORS=z(this.pdSamples,this.pdRings,this.pdRadiusExponent),this.pdMaterial.needsUpdate=!0)}render(t,n,r){switch(this._renderGBuffer&&(this._overrideVisibility(),this._renderOverride(t,this.normalMaterial,this.normalRenderTarget,7829503,1),this._restoreVisibility()),this.gtaoMaterial.uniforms.cameraNear.value=this.camera.near,this.gtaoMaterial.uniforms.cameraFar.value=this.camera.far,this.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix),this.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse),this.gtaoMaterial.uniforms.cameraWorldMatrix.value.copy(this.camera.matrixWorld),this._renderPass(t,this.gtaoMaterial,this.gtaoRenderTarget,0xffffff,1),this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse),this._renderPass(t,this.pdMaterial,this.pdRenderTarget,0xffffff,1),this.output){case e.OUTPUT.Off:break;case e.OUTPUT.Diffuse:this.copyMaterial.uniforms.tDiffuse.value=r.texture,this.copyMaterial.blending=0,this._renderPass(t,this.copyMaterial,this.renderToScreen?null:n);break;case e.OUTPUT.AO:this.copyMaterial.uniforms.tDiffuse.value=this.gtaoRenderTarget.texture,this.copyMaterial.blending=0,this._renderPass(t,this.copyMaterial,this.renderToScreen?null:n);break;case e.OUTPUT.Denoise:this.copyMaterial.uniforms.tDiffuse.value=this.pdRenderTarget.texture,this.copyMaterial.blending=0,this._renderPass(t,this.copyMaterial,this.renderToScreen?null:n);break;case e.OUTPUT.Depth:this.depthRenderMaterial.uniforms.cameraNear.value=this.camera.near,this.depthRenderMaterial.uniforms.cameraFar.value=this.camera.far,this._renderPass(t,this.depthRenderMaterial,this.renderToScreen?null:n);break;case e.OUTPUT.Normal:this.copyMaterial.uniforms.tDiffuse.value=this.normalRenderTarget.texture,this.copyMaterial.blending=0,this._renderPass(t,this.copyMaterial,this.renderToScreen?null:n);break;case e.OUTPUT.Default:this.copyMaterial.uniforms.tDiffuse.value=r.texture,this.copyMaterial.blending=0,this._renderPass(t,this.copyMaterial,this.renderToScreen?null:n),this.blendMaterial.uniforms.intensity.value=this.blendIntensity,this.blendMaterial.uniforms.tDiffuse.value=this.pdRenderTarget.texture,this._renderPass(t,this.blendMaterial,this.renderToScreen?null:n);break;default:console.warn(`THREE.GTAOPass: Unknown output type.`)}}_renderPass(e,t,n,r,i){e.getClearColor(this._originalClearColor);let a=e.getClearAlpha(),o=e.autoClear;e.setRenderTarget(n),e.autoClear=!1,r!=null&&(e.setClearColor(r),e.setClearAlpha(i||0),e.clear()),this._fsQuad.material=t,this._fsQuad.render(e),e.autoClear=o,e.setClearColor(this._originalClearColor),e.setClearAlpha(a)}_renderOverride(e,t,n,r,i){e.getClearColor(this._originalClearColor);let a=e.getClearAlpha(),o=e.autoClear;e.setRenderTarget(n),e.autoClear=!1,r=t.clearColor||r,i=t.clearAlpha||i,r!=null&&(e.setClearColor(r),e.setClearAlpha(i||0),e.clear()),this.scene.overrideMaterial=t,e.render(this.scene,this.camera),this.scene.overrideMaterial=null,e.autoClear=o,e.setClearColor(this._originalClearColor),e.setClearAlpha(a)}_overrideVisibility(){let e=this.scene,t=this._visibilityCache;e.traverse(function(e){(e.isPoints||e.isLine||e.isLine2)&&e.visible&&(e.visible=!1,t.push(e))})}_restoreVisibility(){let e=this._visibilityCache;for(let t=0;t<e.length;t++)e[t].visible=!0;e.length=0}_generateNoise(e=64){let t=new V,n=e*e*4,r=new Uint8Array(n);for(let n=0;n<e;n++)for(let i=0;i<e;i++){let a=n,o=i;r[(n*e+i)*4]=(t.noise(a,o)*.5+.5)*255,r[(n*e+i)*4+1]=(t.noise(a+e,o)*.5+.5)*255,r[(n*e+i)*4+2]=(t.noise(a,o+e)*.5+.5)*255,r[(n*e+i)*4+3]=(t.noise(a+e,o+e)*.5+.5)*255}let i=new b(r,e,e,m,y);return i.wrapS=w,i.wrapT=w,i.needsUpdate=!0,i}};H.OUTPUT={Off:-1,Default:0,Diffuse:1,Depth:2,Normal:3,AO:4,Denoise:5};var ne=`
varying vec2 vSurface;
varying vec3 vAcross;
varying vec3 vAlong;
void main() {
  vSurface = position.xz; // the disc's own unit circle
  vAcross = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );
  vAlong = normalize( normalMatrix * vec3( 0.0, 0.0, 1.0 ) );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`,re=`
uniform sampler2D tBehind;
uniform sampler2D tDepth;
uniform vec2 uInvSize;
uniform float uTime;
uniform float uRipple;
uniform vec2 uImpact;
uniform float uShift;
uniform float uLens;
varying vec2 vSurface;
varying vec3 vAcross;
varying vec3 vAlong;
${j}
void main() {
  vec2 uv = gl_FragCoord.xy * uInvSize;
  if ( texture2D( tDepth, uv ).x < gl_FragCoord.z ) discard; // behind something solid
  vec3 wave = ripple( vSurface, uImpact, uTime, uRipple );
  vec3 tilt = wave.x * vAcross + wave.y * vAlong;
  vec2 at = uv - tilt.xy * uShift;
  if ( texture2D( tDepth, at ).x < gl_FragCoord.z ) at = uv; // never what stands in front
  float lens = 1.0 + uLens * wave.z;
  gl_FragColor = vec4( texture2D( tBehind, at ).rgb * lens, 1.0 );
}
`,ie=new v(`#e9f3f5`),ae=`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`,oe={tDepth:{value:null}},U=new g({uniforms:oe,vertexShader:ae,fragmentShader:`
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragDepth = texture2D( tDepth, vUv ).x;
  gl_FragColor = vec4( 0.0 ); // masked (colorWrite false); WebGL wants an output for the buffer
}`,depthTest:!0,depthFunc:1,depthWrite:!0,colorWrite:!1}),W={tParticles:{value:null}},G=new g({uniforms:W,vertexShader:ae,fragmentShader:`
uniform sampler2D tParticles;
varying vec2 vUv;
void main() { gl_FragColor = texture2D( tParticles, vUv ); }`,depthTest:!1,depthWrite:!1,blending:5,blendSrc:201,blendDst:205,blendSrcAlpha:200,blendDstAlpha:201}),K=[],q=new p;q.setAttribute(`position`,new D([],3)),q.setAttribute(`uv`,new D([],2));function se(){let e=new A;return e.matrixWorldAutoUpdate=!1,e}function J(e){for(let t=e;t;t=t.parent)if(!t.visible)return!1;return!0}var ce=class extends t{camera;depth;through;glassIn={tBehind:{value:null},tDepth:{value:null},uInvSize:{value:new S},uTint:{value:ie},uBend:{value:.014},uNear:{value:.1},uFar:{value:100}};glassMaterial=new g({uniforms:this.glassIn,vertexShader:`
#include <common>
varying vec3 vN;
varying vec3 vView;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vN = normalize( transformedNormal );
  vView = -mvPosition.xyz;
}
`,fragmentShader:`
#include <packing>
uniform sampler2D tBehind;
uniform sampler2D tDepth;
uniform vec2 uInvSize;
uniform vec3 uTint;
uniform float uBend;
uniform float uNear;
uniform float uFar;
varying vec3 vN;
varying vec3 vView;
void main() {
  vec2 uv = gl_FragCoord.xy * uInvSize;
  vec3 n = normalize( vN );
  float facing = abs( dot( n, normalize( vView ) ) );
  float edge = pow( 1.0 - facing, 3.0 );
  // Bent where it leans away; never into what stands in front of the glass (its colour would leak),
  // nor across an edge behind it: a thin thing in the glass (a thermometer's column) stays where it
  // is instead of the room far behind it showing in its place.
  vec2 bent = uv + n.xy * uBend * ( 1.0 - facing * facing );
  float there = texture2D( tDepth, bent ).x;
  float here = -perspectiveDepthToViewZ( texture2D( tDepth, uv ).x, uNear, uFar );
  float gap = abs( -perspectiveDepthToViewZ( there, uNear, uFar ) - here );
  vec2 at = there < gl_FragCoord.z || gap > 0.03 + 0.15 * here ? uv : bent;
  vec3 behind = texture2D( tBehind, at ).rgb;
  // The filter (finishes.ts): near-clear with a faint cast, darker towards the edge.
  vec3 through = mix( vec3( 1.0 ), uTint, 0.7 + 0.3 * edge ) * ( 1.0 - 0.45 * edge );
  gl_FragColor = vec4( behind * through, 1.0 );
}
`});rippleIn={tBehind:{value:null},tDepth:{value:null},uInvSize:{value:new S},uTime:{value:0},uRipple:{value:0},uImpact:{value:new S},uShift:{value:.012},uLens:{value:.35}};rippleMaterial=new g({uniforms:this.rippleIn,vertexShader:ne,fragmentShader:re,side:2,depthTest:!1,depthWrite:!1});copyIn={tBehind:{value:null},tDepth:{value:null},uInvSize:{value:new S}};copyMaterial=new g({uniforms:this.copyIn,vertexShader:ne,fragmentShader:`
uniform sampler2D tBehind;
uniform sampler2D tDepth;
uniform vec2 uInvSize;
void main() {
  vec2 uv = gl_FragCoord.xy * uInvSize;
  if ( texture2D( tDepth, uv ).x < gl_FragCoord.z ) discard;
  gl_FragColor = vec4( texture2D( tBehind, uv ).rgb, 1.0 );
}
`,side:2,depthTest:!1,depthWrite:!1});glassSides=new Map;quad=new s;particles;clearColor=new v;frustum=new O;viewProjection=new k;glassScene=se();glassInView=[];glassOwn=[];constructor(e,t,n,r,i){super(),this.camera=e,this.depth=t,this.through=n,this.needsSwap=!1,this.particles=new T(Math.max(1,r>>1),Math.max(1,i>>1),{type:E,depthBuffer:!1});let a=this.particles;M(t,e.near,e.far,1/a.width,1/a.height,.5)}standIns(e){let t=this.through.glass(),n=[];for(let r of e){let e=r;if(!t.has(e))continue;let i=e.material,a=e.clone(!1);a.material=this.glassFor(Array.isArray(i)?0:i.side),n.push(a),e.traverse(t=>{t!==e&&t.material&&n.push(t.clone(!1))})}if(n.length===0)return n;n.push(new f(q,U),new f(q,G));for(let e of N())n.push(e.clone(!1));return n}glassFor(e){let t=this.glassSides.get(e);return t||(t=this.glassMaterial.clone(),t.uniforms=this.glassIn,t.side=e,this.glassSides.set(e,t)),t}hide(){this.through.showGlass(!1),P(!1)}setSize(e,t){this.particles.setSize(Math.max(1,e>>1),Math.max(1,t>>1))}render(e,t,n){this.through.showGlass(!0),P(!0);let r=this.depth,i=this.camera,a=e.autoClear;e.autoClear=!1,e.getClearColor(this.clearColor);let o=e.getClearAlpha();try{this.viewProjection.multiplyMatrices(i.projectionMatrix,i.matrixWorldInverse),this.frustum.setFromProjectionMatrix(this.viewProjection),this.ripples(e,t,n),e.setRenderTarget(n);let a=this.through.glass(),o=!0,s=this.glassInView,c=this.glassOwn;for(let l of a){if(!l.layers.test(i.layers)||!J(l)||l.frustumCulled&&!this.frustum.intersectsObject(l))continue;if(o){o=!1,oe.tDepth.value=r,this.quad.material=U,this.quad.render(e);let a=this.glassIn;a.tBehind.value=t.texture,a.tDepth.value=r,a.uInvSize.value.set(1/n.width,1/n.height),a.uNear.value=i.near,a.uFar.value=i.far}let a=l.material;c.push(a),l.material=this.glassFor(Array.isArray(a)?0:a.side),l.updateMatrixWorld(),s.push(l)}if(s.length>0){let t=e.sortObjects;e.sortObjects=!1,this.glassScene.children=s;try{e.render(this.glassScene,i)}finally{this.glassScene.children=K,e.sortObjects=t;for(let e=0;e<s.length;e++){let t=c[e],n=s[e];n&&t&&(n.material=t)}s.length=0,c.length=0}}let l=this.particles,u=!1;for(let t of N())J(t)&&t.layers.test(i.layers)&&(u||(u=!0,M(r,i.near,i.far,1/l.width,1/l.height,.5),e.setRenderTarget(l),e.setClearColor(0,0),e.clear(!0,!1,!1)),e.render(t,i));u&&(e.setRenderTarget(n),W.tParticles.value=l.texture,this.quad.material=G,this.quad.render(e))}finally{e.setClearColor(this.clearColor,o),e.autoClear=a}}ripples(e,t,n){let r=this.camera,i=this.rippleIn,a=!1;for(let{cap:o,surface:s}of this.through.stirred())o&&J(o)&&o.layers.test(r.layers)&&this.frustum.intersectsObject(o)&&(a||(a=!0,e.setRenderTarget(t),i.tBehind.value=n.texture,i.tDepth.value=this.depth,i.uInvSize.value.set(1/n.width,1/n.height)),i.uTime.value=s.uTime.value,i.uRipple.value=s.uRipple.value,i.uImpact.value.copy(s.uImpact.value),this.drawWith(e,o,this.rippleMaterial));if(!a)return;e.setRenderTarget(n);let o=this.copyIn;o.tBehind.value=t.texture,o.tDepth.value=this.depth,o.uInvSize.value.copy(i.uInvSize.value);for(let{cap:t}of this.through.stirred())t&&J(t)&&t.layers.test(r.layers)&&this.frustum.intersectsObject(t)&&this.drawWith(e,t,this.copyMaterial)}drawWith(e,t,n){let r=t.material,i=t.children;t.material=n,t.children=K;try{e.render(t,this.camera)}finally{t.material=r,t.children=i}}dispose(){M(null,0,0,0,0,1),P(!0),this.through.showGlass(!0),this.particles.dispose(),this.glassMaterial.dispose();for(let e of this.glassSides.values())e.dispose();this.rippleMaterial.dispose(),this.copyMaterial.dispose(),this.quad.dispose()}},Y={ao:{radius:.35,distanceExponent:1.5,thickness:1,scale:1,blend:1},bloom:{strength:.35,radius:.45,threshold:2},gi:{slices:2,steps:8,radius:1.5,thickness:.5,intensity:8,ao:.7},grade:{neutral:{warmth:0,saturation:1,contrast:1},hall:{warmth:.5,saturation:1.08,contrast:1.04},hallNight:{warmth:-.6,saturation:.9,contrast:1.06}},gradeEase:.8,air:{strength:.06,resolution:.25,blur:2}};function le(e,t,n){let{neutral:r,hall:i,hallNight:a}=Y.grade;if(e===`neutral`)return Object.assign(n,r);let o=Math.min(1,Math.max(0,t));return n.warmth=a.warmth*(1-o)+i.warmth*o,n.saturation=a.saturation*(1-o)+i.saturation*o,n.contrast=a.contrast*(1-o)+i.contrast*o,n}var ue=class extends H{seeThrough=[];normalFor=new Map;swapped=[];own=[];drawnLayers=0;_overrideVisibility(){this.drawnLayers=this.camera.layers.mask,this.visit(this.scene)}visit(e){if(!e.visible)return;let t=e,n=Array.isArray(t.material)?t.material[0]:t.material;if(e.isPoints===!0||e.isLine===!0||n?.transparent===!0){e.visible=!1,this.seeThrough.push(e);return}let r=t.material;if(t.isMesh===!0&&r&&!Array.isArray(r)&&r.visible&&r.allowOverride&&(e.layers.mask&this.drawnLayers)!==0){let t=de(e),n=this.normalFor.get(t);n||(n=new u({blending:0}),n.allowOverride=!1,this.normalFor.set(t,n)),this.swapped.push(e),this.own.push(r),e.material=n}let i=e.children;for(let e=0;e<i.length;e++)this.visit(i[e])}_restoreVisibility(){for(let e of this.seeThrough)e.visible=!0;this.seeThrough.length=0;for(let e=0;e<this.swapped.length;e++){let t=this.swapped[e],n=this.own[e];t&&n&&(t.material=n)}this.swapped.length=0,this.own.length=0}dispose(){super.dispose();for(let e of this.normalFor.values())e.dispose();this.normalFor.clear()}_renderOverride(e,...t){let n=e.shadowMap.autoUpdate,r=this.scene.matrixWorldAutoUpdate;e.shadowMap.autoUpdate=!1,this.scene.matrixWorldAutoUpdate=!1;try{et.call(this,e,...t)}finally{e.shadowMap.autoUpdate=n,this.scene.matrixWorldAutoUpdate=r}}};function de(e){let t=e,n=e,r=e.geometry.morphAttributes,i=r.position??r.normal??r.color;return+(t.isInstancedMesh===!0)|(t.isInstancedMesh===!0&&t.instanceColor?2:0)|(t.isInstancedMesh===!0&&t.morphTexture?4:0)|(e.isSkinnedMesh===!0?8:0)|(n.isBatchedMesh===!0?16:0)|(n.isBatchedMesh===!0&&n._colorsTexture?32:0)|(r.position?64:0)|(r.normal?128:0)|(r.color?256:0)|(i?.length??0)<<9}var et=H.prototype._renderOverride,X={uniforms:{tDiffuse:{value:null},warmth:{value:0},saturation:{value:1},contrast:{value:1}},vertexShader:`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,fragmentShader:`
uniform sampler2D tDiffuse;
uniform float warmth;
uniform float saturation;
uniform float contrast;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 balanced = c.rgb * vec3(1.0 + 0.06 * warmth, 1.0, 1.0 - 0.06 * warmth);
  vec3 saturated = mix(vec3(dot(balanced, vec3(0.2126, 0.7152, 0.0722))), balanced, saturation);
  gl_FragColor = vec4(clamp((saturated - 0.5) * contrast + 0.5, 0.0, 1.0), c.a);
}`},Z=.002;function Q(t,r,s,l,u,d={grade:!1,aoSamples:16,seeThrough:null}){let f=new T(l,u,{type:E,stencilBuffer:!0}),p=new e(t,f);p.setPixelRatio(1),p.setSize(l,u);let m=new o(new A,s);m.enabled=!1,p.addPass(m);let h=new o(r,s);p.addPass(h);let g=new ue(r,s,l,u);g.updateGtaoMaterial({radius:Y.ao.radius,distanceExponent:Y.ao.distanceExponent,thickness:Y.ao.thickness,scale:Y.ao.scale,samples:d.aoSamples}),d.aoSamples!==16&&g.updatePdMaterial({samples:d.aoSamples}),g.blendIntensity=Y.ao.blend,p.addPass(g);let _=d.seeThrough?new ce(s,g.depthTexture,d.seeThrough,l,u):null;_&&p.addPass(_);let v=new c(new S(l,u),Y.bloom.strength,Y.bloom.radius,Y.bloom.threshold);p.addPass(v),p.addPass(new n);let y=new a(X);y.enabled=!1,d.grade&&p.addPass(y),p.addPass(new i);let b={warmth:0,saturation:1,contrast:1},x=y.uniforms;return{get target(){return p.readBuffer},render:(e,t=`neutral`,n=1)=>{if(d.grade){le(t,n,b);let r=e>0?1-Math.exp(-e/Y.gradeEase):1;x.warmth.value+=(b.warmth-x.warmth.value)*r,x.saturation.value+=(b.saturation-x.saturation.value)*r,x.contrast.value+=(b.contrast-x.contrast.value)*r,y.enabled=Math.abs(x.warmth.value)>Z||Math.abs(x.saturation.value-1)>Z||Math.abs(x.contrast.value-1)>Z}_?.hide(),p.render(e)},setUnder:(e,t)=>{m.enabled=e!==null&&t!==null,e&&t&&([m.scene,m.camera]=[e,t]),h.clear=!m.enabled,h.clearDepth=m.enabled},standIns:e=>_?.standIns(e)??[],setSize:(e,t)=>p.setSize(e,t),dispose:()=>{for(let e of p.passes)e.dispose();p.dispose()}}}export{Y as POST,ue as SolidAoPass,Q as createPost};