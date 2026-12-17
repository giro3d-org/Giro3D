vec4 maskregion_worldPos = modelMatrix * vec4(transformed, 1.0);
maskregion_vVisWorld = maskregion_worldPos.xyz;
