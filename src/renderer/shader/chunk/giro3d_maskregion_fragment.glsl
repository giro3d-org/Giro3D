#if defined(MASK_REGION)
bool maskregion_is_inside = maskregion_test_in_polygon(maskregion_vVisWorld.xy);
// NOTE: maskregion_mode.x is either 0 (= clipmode inside) or 1 (=clipmode outside)
if ((maskregion_mode.x < 0.5 && !maskregion_is_inside) || (maskregion_mode.x > 0.5 && maskregion_is_inside)) {
    discard;
}
#endif
