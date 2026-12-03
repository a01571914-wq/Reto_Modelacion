#version 300 es
precision highp float;
// Igual que fs_color.glsl (Phong), pero el color del objeto sale de una
// textura (sampler2D) multiplicada por u_diffuseColor.

in vec3 v_normal;
in vec3 v_surfaceToLight;
in vec3 v_surfaceToView;
in vec2 v_texCoord;             // TEXTURAS

// Scene uniforms
uniform vec4 u_ambientLight;
uniform vec4 u_diffuseLight;
uniform vec4 u_specularLight;

// Model uniforms
uniform vec4 u_ambientColor;
uniform vec4 u_diffuseColor;    // Kd del MTL (blanco si hay textura)
uniform vec4 u_specularColor;   // Ks del MTL: que tanto brilla
uniform float u_shininess;      // Ns del MTL: que tan chico es el brillo
uniform sampler2D u_texture;    // TEXTURAS: la imagen de map_Kd

out vec4 outColor;

void main() {
    // TEXTURAS: color de la imagen en este punto
    vec4 texColor = texture(u_texture, v_texCoord);
    // Partes transparentes de la imagen (contorno de ojos, calcas): no se dibujan
    if (texColor.a < 0.1) {
        discard;
    }

    // v_normal must be normalized because the shader will interpolate
    // it for each fragment
    vec3 normal = normalize(v_normal);

    // Normalize the other incoming vectors
    vec3 surfToLigthDirection = normalize(v_surfaceToLight);
    vec3 surfToViewDirection = normalize(v_surfaceToView);

    // Finding the reflection vector
    // https://en.wikipedia.org/wiki/Phong_reflection_model
    vec3 reflectionVector = (2.0 * dot(surfToLigthDirection, normal)
        * normal - surfToLigthDirection);

    float diffuse = max(dot(normal, surfToLigthDirection), 0.0);
    float specular = 0.0;
    if (diffuse > 0.0) {
        float specular_dot = dot(surfToViewDirection, reflectionVector);
        if (specular_dot > 0.0) {
            specular = pow(specular_dot, u_shininess);
        }
    }

    // Compute the three parts of the Phong lighting model.
    // TEXTURAS: ambiente y difuso usan el color de la textura;
    // el especular (el reflejo de la luz) NO, porque el brillo es blanco.
    vec4 ambientColor = u_ambientColor * texColor * u_ambientLight;
    vec4 diffuseColor = diffuse * u_diffuseColor * texColor * u_diffuseLight;
    vec4 specularColor = specular * u_specularColor * u_specularLight;

    outColor = ambientColor + diffuseColor + specularColor;
    outColor.a = texColor.a;
}
