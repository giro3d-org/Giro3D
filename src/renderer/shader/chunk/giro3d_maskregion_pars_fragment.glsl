#if defined(MASK_REGION)
uniform vec2 maskregion_polygon[MASK_REGION_POLYGON_SIZE];
uniform vec2 maskregion_mode;

varying vec3 maskregion_vVisWorld;

bool maskregion_test_in_polygon(vec2 p) {
    bool inside = false;
    int n = maskregion_polygon.length();
    if (n < 4) {
        return true;
    }

    for (int i = 0, j = n - 1; i < n; j = i++) {

        vec2 a = maskregion_polygon[i];
        vec2 b = maskregion_polygon[j];

        bool intersect = ((a.y > p.y) != (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x);

        if (intersect) {
            inside = !inside;
        }
    }

    return inside;
}
#endif
