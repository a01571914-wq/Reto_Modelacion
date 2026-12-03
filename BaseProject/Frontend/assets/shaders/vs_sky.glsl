#version 300 es
// Sky: one big triangle that covers the whole screen.
in vec2 a_position;
out vec2 v_ndc;

void main() {
    v_ndc = a_position;
    gl_Position = vec4(a_position, 1.0, 1.0);
}