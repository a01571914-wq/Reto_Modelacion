#version 300 es
// Procedural sky for a day / night cycle: gradient, sunrise and sunset glow,
// sun, moon and stars. No image files needed.
precision highp float;

in vec2 v_ndc;
out vec4 outColor;

uniform mat4 u_invViewProj;   // inverse of the view-projection matrix
uniform vec3 u_cameraPos;
uniform vec3 u_sunDir;        // unit vector that points to the sun
uniform float u_time;         // seconds, for the twinkle of the stars

float hash(vec3 p) {
    return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

void main() {
    // Direction of the pixel in the world
    vec4 farPoint = u_invViewProj * vec4(v_ndc, 1.0, 1.0);
    vec3 d = normalize(farPoint.xyz / farPoint.w - u_cameraPos);

    float e = u_sunDir.y;                          // 1 = noon, 0 = horizon, < 0 = night
    float day = smoothstep(-0.18, 0.22, e);        // 0 = night, 1 = day
    float twilight = exp(-pow(e / 0.22, 2.0));     // strongest at sunrise / sunset

    // Gradient from the horizon to the top of the sky
    vec3 dayHorizon   = vec3(0.65, 0.82, 0.96);
    vec3 dayZenith    = vec3(0.18, 0.42, 0.85);
    vec3 nightHorizon = vec3(0.05, 0.07, 0.16);
    vec3 nightZenith  = vec3(0.005, 0.01, 0.04);

    float h = clamp(d.y, 0.0, 1.0);
    float t = pow(h, 0.45);
    vec3 col = mix(mix(nightHorizon, nightZenith, t),
                   mix(dayHorizon, dayZenith, t), day);

    // Orange glow around the sun when it rises or sets
    float sd = dot(d, u_sunDir);
    float glow = twilight * (pow(max(sd, 0.0), 3.0) * 0.9 + pow(1.0 - h, 2.0) * 0.5);
    col = mix(col, vec3(1.0, 0.5, 0.22), clamp(glow, 0.0, 1.0));

    // Sun
    float sunVis = smoothstep(-0.07, 0.02, e);
    float sunDisc = smoothstep(0.9988, 0.9993, sd);
    float sunHalo = pow(max(sd, 0.0), 120.0) * 0.6;
    col += (sunDisc * vec3(1.0, 0.96, 0.8) + sunHalo * vec3(1.0, 0.8, 0.5)) * sunVis;

    // Moon: always on the opposite side of the sun
    float md = dot(d, -u_sunDir);
    float moonVis = smoothstep(-0.07, 0.02, -e);
    float moonDisc = smoothstep(0.9990, 0.9994, md);
    float moonHalo = pow(max(md, 0.0), 200.0) * 0.35;
    col += (moonDisc * vec3(0.92, 0.94, 1.0) + moonHalo * vec3(0.5, 0.6, 1.0)) * moonVis;

    // Stars: round dots in a 3D grid of cells, only at night and above the horizon
    vec3 cell = floor(d * 160.0);
    float r = hash(cell);
    float dist = length(fract(d * 160.0) - 0.5);
    float star = step(0.9965, r) * smoothstep(0.35, 0.0, dist)
               * (0.65 + 0.35 * sin(u_time * 2.0 + r * 100.0));
    col += vec3(star) * (1.0 - day) * smoothstep(0.0, 0.2, d.y);

    // Below the horizon: darker, like the ground in the distance
    col = mix(col, col * 0.75, smoothstep(0.0, -0.2, d.y));

    outColor = vec4(col, 1.0);
}