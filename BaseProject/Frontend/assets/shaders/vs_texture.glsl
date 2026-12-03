#version 300 es
// Igual que vs_color.glsl, mas las coordenadas de textura (a_texCoord)
in vec4 a_position;
in vec3 a_normal;
in vec2 a_texCoord;     // TEXTURAS: viene de las lineas 'vt' del OBJ

// Scene uniforms
uniform vec3 u_lightWorldPosition;
uniform vec3 u_viewWorldPosition;

// Model uniforms
uniform mat4 u_world;
uniform mat4 u_worldInverseTransform;
uniform mat4 u_worldViewProjection;

// Transformed normals
out vec3 v_normal;
out vec3 v_surfaceToLight;
out vec3 v_surfaceToView;
out vec2 v_texCoord;    // TEXTURAS: se pasa tal cual al fragment shader

void main() {
    // Transform the position of the vertices
    gl_Position = u_worldViewProjection * a_position;

    // Transform the normal vector along with the object
    v_normal = mat3(u_worldInverseTransform) * a_normal;

    // Get world position of the surface
    vec3 surfaceWorldPosition = (u_world * a_position).xyz;

    // Direction from the surface to the light
    v_surfaceToLight = u_lightWorldPosition - surfaceWorldPosition;

    // Direction from the surface to the view
    v_surfaceToView = u_viewWorldPosition - surfaceWorldPosition;

    // TEXTURAS
    v_texCoord = a_texCoord;
}
